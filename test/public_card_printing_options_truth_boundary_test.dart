import 'dart:io';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/public/public_card_printing_options_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

String _methodBlock(String source, String start, String end) {
  final startIndex = source.lastIndexOf(start);
  final endIndex = source.indexOf(end, startIndex + start.length);
  expect(startIndex, greaterThanOrEqualTo(0), reason: start);
  expect(endIndex, greaterThan(startIndex), reason: end);
  return source.substring(startIndex, endIndex);
}

void main() {
  test('governed printing service sends bounded RPC parameters', () async {
    late http.Request captured;
    final client = SupabaseClient(
      'https://example.supabase.co',
      'public-anon-key',
      httpClient: MockClient((request) async {
        captured = request;
        return http.Response(
          jsonEncode(<Map<String, dynamic>>[
            <String, dynamic>{
              'id': '20000000-0000-4000-8000-000000000001',
              'card_print_id': '10000000-0000-4000-8000-000000000001',
              'printing_gv_id': 'GV-TEST-HOLO',
              'finish_key': 'holo',
              'finish_label': 'Holo',
              'finish_sort_order': 2,
              'finish_is_active': true,
            },
          ]),
          200,
          request: request,
          headers: const <String, String>{'content-type': 'application/json'},
        );
      }),
    );
    addTearDown(client.dispose);

    final rows = await PublicCardPrintingOptionsService.fetch(
      client: client,
      cardPrintIds: const <String>[
        '10000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
      ],
    );

    expect(rows.single['printing_gv_id'], 'GV-TEST-HOLO');
    expect(
      captured.url.path,
      '/rest/v1/rpc/get_public_card_printing_options_v1',
    );
    final params = jsonDecode(captured.body) as Map<String, dynamic>;
    expect(params['p_card_print_ids'], <String>[
      '10000000-0000-4000-8000-000000000001',
    ]);
    expect(params['p_limit'], 1000);
    expect(params['p_offset'], 0);
  });

  test('governed printing service is bounded, paged, and RPC-only', () {
    final service = File(
      'lib/services/public/public_card_printing_options_service.dart',
    ).readAsStringSync();

    expect(service, contains('get_public_card_printing_options_v1'));
    expect(service, contains('_maxIdsPerRequest = 250'));
    expect(service, contains('_pageSize = 1000'));
    expect(service, contains("'p_card_print_ids': chunk"));
    expect(service, contains("'p_offset': offset"));
    expect(service, isNot(contains("from('card_printings')")));
  });

  test('all public selectable-finish consumers use the governed service', () {
    final detail = File('lib/card_detail_screen.dart').readAsStringSync();
    final dex = File(
      'lib/services/grookai_dex/grookai_dex_service.dart',
    ).readAsStringSync();
    final sets = File(
      'lib/services/public/public_sets_service.dart',
    ).readAsStringSync();
    final binders = File(
      'lib/services/binders/binder_repository.dart',
    ).readAsStringSync();

    final blocks = <String>[
      _methodBlock(
        detail,
        'Future<List<_CardDetailPrintingOption>> _fetchPrintingOptions',
        'String? _resolveInitialPrintingSelection',
      ),
      _methodBlock(
        dex,
        'static Future<_CardPrintingReadResult> _fetchCardPrintingData',
        'static bool _isKnownWrongLegendaryTreasuresRc5ChildImage',
      ),
      _methodBlock(
        sets,
        '_fetchPrintingOptions({',
        'static Map<String, dynamic>?',
      ),
      _methodBlock(
        binders,
        'Future<List<BinderFinishOption>> loadCardFinishOptions',
        'Future<String> createBinder',
      ),
    ];

    for (final block in blocks) {
      expect(block, contains('PublicCardPrintingOptionsService.fetch'));
      expect(block, isNot(contains("from('card_printings')")));
    }
  });

  test(
    'card detail refreshes governed printings before a vault write and displays a sole finish',
    () {
      final detail = File('lib/card_detail_screen.dart').readAsStringSync();
      final addBlock = _methodBlock(
        detail,
        'Future<void> _addToVault() async',
        'Map<String, dynamic>? _extractRecord',
      );
      final resolverBlock = _methodBlock(
        detail,
        '_resolvePrintingOptionForVaultAdd() async',
        'String? _resolveInitialPrintingSelection',
      );

      expect(
        resolverBlock,
        contains('_fetchPrintingOptions(cardPrintId, swallowErrors: false)'),
      );
      expect(resolverBlock, contains('if (_hasExplicitPrintingContext)'));
      expect(resolverBlock, contains('The selected variant is unavailable.'));
      expect(resolverBlock, contains('return null;'));
      expect(
        resolverBlock,
        contains('Choose the exact variant before adding this card.'),
      );
      final priceScope = _methodBlock(
        detail,
        'void _setPriceScope(String? id)',
        'Future<Map<String, dynamic>?> _fetchPricingUi() async',
      );
      expect(resolverBlock, contains('_setPriceScope(resolved.id);'));
      expect(priceScope, contains('_selectedCardPrintingId = id;'));
      expect(priceScope, contains('_pricingRequestVersion++;'));
      expect(priceScope, contains('_priceData = null;'));
      expect(priceScope, contains('_priceError = null;'));
      expect(
        resolverBlock,
        contains('if (changed) unawaited(_loadPricing());'),
      );
      expect(
        addBlock,
        contains('late final _CardDetailPrintingOption? printingOption'),
      );
      expect(
        addBlock,
        contains('printingOption = await _resolvePrintingOptionForVaultAdd()'),
      );
      expect(
        addBlock.indexOf(
          'printingOption = await _resolvePrintingOptionForVaultAdd()',
        ),
        lessThan(addBlock.indexOf('final userId = supabase.auth.currentUser')),
      );
      expect(addBlock, contains('pendingPrinting: printingOption'));
      expect(addBlock, contains('printingId: printingOption?.id'));
      expect(detail, contains('_printingOptions.length == 1'));
    },
  );

  test('mobile search preserves exact printing identity on vault adds', () {
    final main = File('lib/main.dart').readAsStringSync();
    final addBlock = _methodBlock(
      main,
      'Future<String?> _addToVaultFromSearch',
      'Future<void> _quickAddSearchResultToVault',
    );
    final quickAddBlock = _methodBlock(
      main,
      'Future<void> _quickAddSearchResultToVault',
      '// VIEW_YOUR_COPY_RESOLUTION_V1',
    );

    expect(main, contains('PublicCardPrintingOptionsService.fetch'));
    expect(main, contains('_ensureCatalogPrintingOptions'));
    expect(main, contains(r"return '${options.length} variants';"));
    expect(main, contains("'Choose the exact variant'"));
    expect(main, contains('ChoiceChip('));
    expect(main, contains("'Review printing'"));
    expect(
      main,
      contains(
        'Review the printing before adding. You can confirm an unassigned copy if no verified finishes are available.',
      ),
    );
    expect(addBlock, contains('printingId: cardPrintingId'));
    expect(addBlock, contains('showVaultAddReview('));
    expect(quickAddBlock, contains('printingOptions.length != 1'));
    expect(quickAddBlock, contains('_openSearchCardActionHub(card)'));
  });

  test(
    'scanner and reviewed add routes retain governed choices and edition guards',
    () {
      final review = File(
        'lib/widgets/vault/vault_add_review_sheet.dart',
      ).readAsStringSync();
      expect(review, contains('await chooseVaultPrinting('));
      expect(
        review,
        contains('assertSelection(cardPrintId, printing.printingId)'),
      );
      expect(review, contains('await resolveVaultAddPrinting('));
      expect(review, contains('assertActorUnchanged: assertActorUnchanged'));
      expect(review, contains('preferredPrintingId: printingId'));
      expect(review, contains('expectedUserId: actor'));
      for (final path in <String>[
        'lib/screens/scanner_v5/scan_capture_v5_screen.dart',
        'lib/screens/identity_scan/identity_scan_screen.dart',
        'lib/screens/scanner/scan_identify_screen.dart',
      ]) {
        final source = File(path).readAsStringSync();
        expect(source, contains('await showVaultAddReview('), reason: path);
      }
    },
  );
}

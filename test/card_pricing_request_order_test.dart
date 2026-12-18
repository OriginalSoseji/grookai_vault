import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/card_detail_screen.dart';
import 'package:grookai_vault/main.dart' show buildGrookaiTheme;
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

import 'support/collector_refinement/main.dart';

const _parent = 'a36f8d8a-353f-4cca-ba89-912eb7f10c3a';
const _reverse = '33333333-3333-4333-8333-333333333333';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  var singleFinish = false;
  Completer<void>? delayOptions;
  List<Map<String, Object>> parentRows = [];
  var evidenceRequests = 0;
  List<Map<String, Object>> secondary = [];
  final pending = <String, List<Completer<http.Response>>>{};

  http.Response response(Object body, {int status = 200}) => http.Response(
    jsonEncode(body),
    status,
    headers: {'content-type': 'application/json'},
    request: http.Request(
      'POST',
      Uri.parse('http://127.0.0.1:54321/rest/v1/rpc/fixture'),
    ),
  );

  setUpAll(() async {
    SharedPreferences.setMockInitialValues({});
    await Supabase.initialize(
      url: 'http://127.0.0.1:54321',
      publishableKey: 'request-order-fixture',
      authOptions: const FlutterAuthClientOptions(
        detectSessionInUri: false,
        autoRefreshToken: false,
      ),
      httpClient: MockClient((request) async {
        if (request.url.path == '/auth/v1/token') {
          final payload = base64Url
              .encode(
                utf8.encode(
                  jsonEncode({'exp': 4000000000, 'sub': 'fixture-owner'}),
                ),
              )
              .replaceAll('=', '');
          return response({
            'access_token': 'e30.$payload.fixture',
            'refresh_token': 'fixture',
            'expires_in': 3600,
            'token_type': 'bearer',
            'user': {
              'id': 'fixture-owner',
              'aud': 'authenticated',
              'email': 'fixture@example.test',
              'created_at': '2026-11-25T00:00:00Z',
            },
          });
        }
        if (request.url.path.endsWith('get_public_card_printing_options_v1')) {
          if (delayOptions != null) await delayOptions!.future;
          return response([
            {
              'id': previewPrintingId,
              'card_print_id': _parent,
              'finish_key': 'holo',
              'finish_sort_order': 1,
            },
            if (!singleFinish)
              {
                'id': _reverse,
                'card_print_id': _parent,
                'finish_key': 'reverse',
                'finish_sort_order': 2,
              },
          ]);
        }
        if (request.url.path.endsWith('get_market_pricing_read_model_v1')) {
          final ids = jsonDecode(request.body)['p_card_printing_ids'] as List?;
          if (ids == null) return response(parentRows);
          if (ids.length != 1) return response([]);
          final next = Completer<http.Response>();
          pending.putIfAbsent(ids.single as String, () => []).add(next);
          return next.future;
        }
        if (request.url.path.endsWith(
          'get_market_evidence_pricing_read_model_v1',
        )) {
          evidenceRequests++;
          return response(secondary);
        }
        final result = await previewRequest(request);
        if (request.url.path == '/rest/v1/card_prints') {
          final rows = jsonDecode(result.body);
          if (rows is List) {
            for (final row in rows.whereType<Map>()) {
              row['gv_id'] = null;
              row['image_url'] = null;
            }
          }
          return response(rows, status: result.statusCode);
        }
        return result;
      }),
    );
    await Supabase.instance.client.auth.signInWithPassword(
      email: 'fixture@example.test',
      password: 'fixture',
    );
  });
  tearDownAll(() => Supabase.instance.dispose());
  setUp(() {
    singleFinish = false;
    delayOptions = null;
    parentRows = [];
    evidenceRequests = 0;
    secondary = [];
    pending.clear();
  });

  Future<void> flush(WidgetTester tester) async {
    for (var i = 0; i < 5; i++) {
      await tester.pump(const Duration(milliseconds: 50));
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 20)),
      );
    }
  }

  List<Map<String, Object>> price(String printing, double amount) => [
    {
      'card_print_id': _parent,
      'card_printing_id': printing,
      'pricing_scope': 'card_printing',
      'market_close': amount,
      'source_name': 'tcgplayer',
      'source_label': 'TCGPlayer Market',
      'currency': 'USD',
      'status': 'available',
      'freshness': 'fresh',
      'observed_at': '2026-12-17T01:00:00Z',
      'published_at': '2026-12-17T01:05:00Z',
      'provenance_id': 'pricing-test',
    },
  ];

  Future<void> openAndChooseReverse(WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildGrookaiTheme(Brightness.dark),
        home: const CardDetailScreen(
          cardPrintId: _parent,
          name: 'Eevee',
          selectedPrintingGvId: previewPrintingId,
        ),
      ),
    );
    await flush(tester);
    expect(pending[previewPrintingId], isNotEmpty);
    await tester.tap(find.text('Collection'));
    await flush(tester);
    final choice = find.byKey(const ValueKey('printing-choice-$_reverse'));
    await tester.ensureVisible(choice);
    await tester.tap(choice);
    await flush(tester);
    expect(pending[_reverse], isNotEmpty);
  }

  for (final kind in [
    'parent',
    'sibling',
    'duplicate',
    'wrong parent',
    'exact secondary',
    'exact primary',
  ]) {
    testWidgets('selected finish price isolates $kind', (tester) async {
      await openAndChooseReverse(tester);
      final from = {
        ...price(previewPrintingId, 11.11).single,
        'pricing_scope': 'parent',
        'is_from_price': true,
      };
      // A fabricated TCGPlayer-shaped reply from the eBay parent endpoint
      // must never qualify as an exact market quote.
      secondary = kind == 'exact secondary' ? price(_reverse, 22.22) : [from];
      final rows = switch (kind) {
        'duplicate' => [...price(_reverse, 11.11), ...price(_reverse, 12.12)],
        'exact primary' => price(_reverse, 22.22),
        'sibling' => price(previewPrintingId, 11.11),
        'wrong parent' => [
          {...price(_reverse, 11.11).single, 'card_print_id': 'other'},
        ],
        _ => [from],
      };
      for (final requests in pending.values) {
        for (final request in requests) {
          request.complete(response(rows));
        }
      }
      await flush(tester);
      expect(find.text(r'$11.11'), findsNothing);
      expect(find.text(r'$12.12'), findsNothing);
      expect(evidenceRequests, 0);
      expect(
        find.text(
          kind == 'exact primary' ? r'$22.22' : 'No pricing data available',
        ),
        findsOneWidget,
      );
    });
  }

  testWidgets(
    'unavailable linked printing cannot silently select the sole sibling',
    (tester) async {
      singleFinish = true;
      await tester.pumpWidget(
        MaterialApp(
          theme: buildGrookaiTheme(Brightness.dark),
          home: const CardDetailScreen(
            cardPrintId: _parent,
            name: 'Eevee',
            selectedPrintingGvId: _reverse,
            selectedFinishLabel: 'Holofoil',
          ),
        ),
      );
      await flush(tester);
      expect(pending.containsKey(previewPrintingId), isFalse);
      await tester.tap(find.text('Collection'));
      await flush(tester);
      final choice = find.byKey(
        const ValueKey('printing-choice-$previewPrintingId'),
      );
      await tester.ensureVisible(choice);
      await tester.tap(choice);
      await flush(tester);
      expect(pending[previewPrintingId], isNotEmpty);
      for (final request in pending[previewPrintingId]!) {
        request.complete(response(price(previewPrintingId, 11.11)));
      }
      await flush(tester);
      expect(find.text(r'$11.11'), findsOneWidget);
    },
  );

  for (final scenario in [
    'primary conflict with a valid secondary',
    'duplicate with whitespace',
    'unavailable amount',
    'malformed neighbor',
    'missing provenance',
    'foreign currency',
    'active listing',
    'retained exact',
  ]) {
    testWidgets('pricing detail isolates $scenario', (tester) async {
      await openAndChooseReverse(tester);
      final good = price(_reverse, 22.22).single;
      if (scenario == 'primary conflict with a valid secondary') {
        secondary = price(_reverse, 55.55);
      }
      final rows = switch (scenario) {
        'primary conflict with a valid secondary' => [
          good,
          ...price(_reverse, 11.11),
        ],
        'duplicate with whitespace' => [
          good,
          {...good, 'card_printing_id': ' $_reverse '},
        ],
        'unavailable amount' => [
          {...good, 'status': 'unavailable'},
        ],
        'malformed neighbor' => [null, false, {}, good],
        'missing provenance' => [Map.of(good)..remove('provenance_id')],
        'foreign currency' => [
          {...good, 'currency': 'EUR'},
        ],
        'active listing' => [
          {
            ...good,
            'source_name': 'ebay',
            'source_label': 'eBay Active Listings',
            'pricing_basis': 'active_listing_market_estimate',
          },
        ],
        _ => [
          {...good, 'freshness': 'stale'},
        ],
      };
      for (final requests in pending.values) {
        for (final request in requests) {
          request.complete(response(rows));
        }
      }
      await flush(tester);
      final expected =
          scenario == 'malformed neighbor' || scenario == 'retained exact';
      expect(find.text(r'$55.55'), findsNothing);
      expect(find.text(r'$11.11'), findsNothing);
      expect(
        find.text(expected ? r'$22.22' : 'No pricing data available'),
        findsOneWidget,
      );
      if (scenario == 'retained exact') {
        expect(find.textContaining('Last known price'), findsOneWidget);
      }
      expect(tester.takeException(), isNull);
    });
  }

  testWidgets(
    'automatic finish hides the previous parent price until the exact quote arrives',
    (tester) async {
      singleFinish = true;
      final gate = Completer<void>();
      delayOptions = gate;
      parentRows = [
        {...price(previewPrintingId, 33.33).single, 'pricing_scope': 'parent'},
      ];
      await tester.pumpWidget(
        MaterialApp(
          theme: buildGrookaiTheme(Brightness.dark),
          home: const CardDetailScreen(cardPrintId: _parent, name: 'Eevee'),
        ),
      );
      await flush(tester);
      expect(find.text(r'$33.33'), findsOneWidget);
      gate.complete();
      await flush(tester);
      expect(pending[previewPrintingId], isNotEmpty);
      expect(find.text(r'$33.33'), findsNothing);
      for (final request in pending[previewPrintingId]!) {
        request.complete(response(price(previewPrintingId, 44.44)));
      }
      await flush(tester);
      expect(find.text(r'$44.44'), findsOneWidget);
      expect(find.text(r'$33.33'), findsNothing);
      expect(tester.takeException(), isNull);
    },
  );

  for (final staleError in [false, true]) {
    testWidgets(
      'late ${staleError ? 'error' : 'price'} cannot replace the selected finish price',
      (tester) async {
        await openAndChooseReverse(tester);
        for (final request in pending[_reverse]!) {
          request.complete(response(price(_reverse, 22.22)));
        }
        await flush(tester);
        expect(find.text(r'$22.22'), findsOneWidget);
        for (final request in pending[previewPrintingId]!) {
          request.complete(
            staleError
                ? response({
                    'message': 'old request failed',
                    'code': 'P0001',
                  }, status: 400)
                : response(price(previewPrintingId, 11.11)),
          );
        }
        await flush(tester);
        expect(find.text(r'$22.22'), findsOneWidget);
        expect(find.text(r'$11.11'), findsNothing);
        expect(find.text('Failed to load pricing'), findsNothing);
        expect(tester.takeException(), isNull);
      },
    );
  }

  testWidgets(
    'a failed price response after leaving the card does not update disposed state',
    (tester) async {
      await openAndChooseReverse(tester);
      await tester.pumpWidget(const MaterialApp(home: SizedBox()));
      for (final requests in pending.values) {
        for (final request in requests) {
          request.complete(
            response({
              'message': 'delayed failure',
              'code': 'P0001',
            }, status: 400),
          );
        }
      }
      await flush(tester);
      expect(tester.takeException(), isNull);
    },
  );
}

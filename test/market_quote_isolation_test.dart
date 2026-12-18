import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/public/card_surface_pricing_service.dart';
import 'package:grookai_vault/services/vault/vault_exact_pricing.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const quote = <String, dynamic>{
  'pricing_scope': 'card_printing',
  'card_print_id': 'parent',
  'card_printing_id': 'child',
  'market_close': 12.25,
  'currency': 'USD',
  'status': 'available',
  'source_name': 'tcgplayer',
  'source_label': 'TCGPlayer Market',
  'freshness': 'stale',
  'observed_at': '2025-11-28T01:00:00Z',
  'published_at': '2026-12-16T05:31:00Z',
  'provenance_id': 'fixture',
  'finish_key': 'reverse',
};
final parent = <String, dynamic>{
  ...quote,
  'pricing_scope': 'parent',
  'card_printing_id': null,
  'is_from_price': true,
  'source_label': 'From TCGPlayer Market',
};
final neighbor = <String, dynamic>{
  ...quote,
  'card_printing_id': 'normal',
  'market_close': 3.75,
  'finish_key': 'normal',
};
// Synthetic routing control only. The registered evidence RPC omits pricing_basis.
final fallback = <String, dynamic>{
  ...parent,
  'source_name': 'ebay',
  'freshness': 'fresh',
  'source_label': 'eBay Active Listings',
  'pricing_basis': 'active_listing_market_estimate',
  'is_from_price': false,
};

SupabaseClient fixture(
  Object? Function(String rpc, Map<String, dynamic> body) respond,
) {
  final client = SupabaseClient(
    'http://127.0.0.1:1',
    'fixture',
    authOptions: const AuthClientOptions(autoRefreshToken: false),
    httpClient: MockClient((req) async {
      expect(req.method, 'POST');
      expect(req.url.path, startsWith('/rest/v1/rpc/'));
      final data = respond(
        req.url.pathSegments.last,
        jsonDecode(req.body) as Map<String, dynamic>,
      );
      return http.Response(
        jsonEncode(data),
        200,
        headers: {'content-type': 'application/json'},
        request: req,
      );
    }),
  );
  addTearDown(client.dispose);
  return client;
}

Future<Map<String, CardSurfacePricingData>> read(Object rows) {
  return CardSurfacePricingService.fetchByCardPrintingIds(
    client: fixture((rpc, body) {
      expect(rpc, 'get_market_pricing_read_model_v1');
      expect(body, {
        'p_card_print_ids': null,
        'p_card_printing_ids': ['child', 'normal'],
      });
      return rows;
    }),
    cardPrintingIds: const [' child ', 'normal', 'child', ''],
  );
}

void main() {
  test(
    'conflicting reverse quotes never change the value of the other copies',
    () async {
      for (final bad in [
        {...quote, 'market_close': 99},
        {...quote, 'card_printing_id': ' child ', 'market_close': 0},
        {...quote, 'provenance_id': 7},
        quote,
      ]) {
        for (final rows in [
          [bad, quote, parent, neighbor],
          [quote, parent, neighbor, bad],
        ]) {
          final values = await read(rows);
          final total = summarizeVaultExactPricing(
            targets: const [
              VaultExactPricingTarget(
                cardPrintId: 'parent',
                cardPrintingId: 'child',
              ),
              VaultExactPricingTarget(
                cardPrintId: 'parent',
                cardPrintingId: 'normal',
              ),
              VaultExactPricingTarget(
                cardPrintId: 'parent',
                cardPrintingId: 'normal',
              ),
            ],
            pricingByCardPrintingId: values,
          );
          expect(total.totalMarketValue, 7.50);
          expect(total.unpricedCopyCount, 1);
          expect(total.pricedCopyCount, 2);
          expect(total.hasStalePrices, isTrue);
          expect(values.keys, ['normal']);
          expect(values['normal']!.provenanceId, 'fixture');
        }
      }
    },
  );
  test(
    'malformed and unrelated rows cannot suppress a valid printing',
    () async {
      final values = await read([
        null,
        false,
        [],
        42,
        {},
        parent,
        {'pricing_scope': 'card_printing', 'card_printing_id': 42},
        quote,
        {'bad': true},
      ]);
      expect(values.keys, ['child']);
      expect(values['child']!.finishKey, 'reverse');
      expect(values['child']!.observedAt, DateTime.utc(2025, 11, 28, 1));
      expect(values['child']!.isStale, isTrue);
    },
  );
  test('stringifying RPC fields cannot manufacture quote provenance', () async {
    for (final field in [
      'provenance_id',
      'card_print_id',
      'source_label',
      'observed_at',
      'published_at',
    ]) {
      final rows = await read([
        {...quote, field: 42},
        neighbor,
      ]);
      expect(rows.keys, ['normal'], reason: field);
    }
    expect(await read({'status': 'unavailable'}), isEmpty);
  });
  test(
    'an out-of-chunk quote cannot overwrite an earlier exact price',
    () async {
      final ids = List.generate(151, (i) => 'item-$i');
      var queries = 0;
      final values = await CardSurfacePricingService.fetchByCardPrintingIds(
        client: fixture((rpc, body) {
          final chunk = body['p_card_printing_ids'] as List;
          queries++;
          if (queries == 1) {
            expect(chunk, ids.take(150));
            return [
              {...quote, 'card_printing_id': ids.first},
            ];
          }
          expect(chunk, [ids.last]);
          return [
            {...quote, 'card_printing_id': ids.first, 'market_close': 99},
            {...neighbor, 'card_printing_id': ids.last},
          ];
        }),
        cardPrintingIds: ids,
      );
      expect(queries, 2);
      expect(values[ids.first]!.marketClose, 12.25);
      expect(values[ids.last]!.marketClose, 3.75);
    },
  );
  test(
    'only a requested unambiguous parent can supply a market headline',
    () async {
      var calls = 0;
      final values = await CardSurfacePricingService.fetchByCardPrintIds(
        client: fixture((rpc, body) {
          calls++;
          expect(rpc, 'get_market_pricing_read_model_v1');
          expect(body, {
            'p_card_print_ids': ['parent', 'kept', 'missing'],
            'p_card_printing_ids': null,
          });
          return [
            parent,
            {...parent, 'card_print_id': ' parent ', 'market_close': 44},
            {...parent, 'card_print_id': 'other'},
            {...parent, 'card_print_id': 'kept'},
          ];
        }),
        cardPrintIds: const ['parent', 'kept', 'missing'],
      );
      expect(calls, 1);
      expect(values.keys, ['kept']);
      expect(values['kept']!.primarySource, 'tcgplayer');
      expect(values['kept']!.isFromPrice, isTrue);
    },
  );

  test(
    'active asks never enter exact prices or primary parent quotes',
    () async {
      final values = await read([
        {
          ...quote,
          'source_name': 'ebay',
          'source_label': 'eBay Active Listings',
          'pricing_basis': 'active_listing_market_estimate',
        },
        neighbor,
      ]);
      expect(values.keys, ['normal']);
      for (final age in ['fresh', 'aging']) {
        final listing = {...fallback, 'freshness': age}
          ..remove('pricing_basis');
        expect(cardSurfacePricingDataFromReadModelRow(listing), isNull);
        for (final response in [
          [listing],
          [fallback],
          [],
          [
            fallback,
            {...fallback, 'market_close': 65},
          ],
        ]) {
          var calls = 0;
          final parents = await CardSurfacePricingService.fetchByCardPrintIds(
            client: fixture((rpc, body) {
              calls++;
              expect(rpc, 'get_market_pricing_read_model_v1');
              return response;
            }),
            cardPrintIds: const ['parent'],
          );
          expect(parents, isEmpty);
          expect(calls, 1);
        }
      }
    },
  );
}

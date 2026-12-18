import 'package:supabase_flutter/supabase_flutter.dart';

class CardSurfacePricingData {
  const CardSurfacePricingData({
    required this.cardPrintId,
    required this.pricingScope,
    this.marketClose,
    this.cardPrintingId,
    this.printingGvId,
    this.finishKey,
    this.isFromPrice = false,
    this.primarySource,
    this.sourceLabel,
    this.observedAt,
    this.publishedAt,
    this.provenanceId,
    this.proofPricedCopyCount,
    this.proofUnpricedCopyCount,
    this.freshness = 'fresh',
  });

  final String cardPrintId;
  final String pricingScope;
  final double? marketClose;
  final String? cardPrintingId;
  final String? printingGvId;
  final String? finishKey;
  final bool isFromPrice;
  final String? primarySource;
  final String? sourceLabel;
  final DateTime? observedAt;
  final DateTime? publishedAt;
  final String? provenanceId;
  final int? proofPricedCopyCount;
  final int? proofUnpricedCopyCount;
  final String freshness;

  bool get isStale => freshness == 'stale';

  double? get visibleValue => marketClose;

  String get compactLabel => primarySource == 'ebay'
      ? 'eBay Active Listings'
      : isFromPrice
      ? 'From TCGPlayer Market'
      : 'TCGPlayer Market';

  bool get hasVisibleValue => visibleValue != null;
}

class CardSurfacePricingService {
  static const int _chunkSize = 150;

  // A repeated requested identity is ambiguous even if one row is malformed.
  // Scope the response to this RPC chunk so it cannot replace an earlier price.
  static void _collectPrices({
    required Object? rows,
    required List<String> requested,
    required bool exact,
    required Map<String, CardSurfacePricingData> prices,
  }) {
    if (rows is! List) return;
    final targets = requested.toSet();
    final seen = <String>{};
    final scope = exact ? 'card_printing' : 'parent';
    final field = exact ? 'card_printing_id' : 'card_print_id';
    for (final row in rows) {
      if (row is! Map<String, dynamic> || row['pricing_scope'] != scope) {
        continue;
      }
      final rawId = row[field];
      if (rawId is! String) continue;
      final id = rawId.trim();
      if (!targets.contains(id)) continue;
      if (!seen.add(id)) {
        prices.remove(id);
        continue;
      }
      final price = cardSurfacePricingDataFromReadModelRow(row);
      if (price != null && price.primarySource == 'tcgplayer') {
        prices[id] = price;
      }
    }
  }

  static Future<Map<String, CardSurfacePricingData>> fetchByCardPrintIds({
    required SupabaseClient client,
    required Iterable<String> cardPrintIds,
  }) async {
    final normalizedIds = cardPrintIds
        .map((value) => value.trim())
        .where((value) => value.isNotEmpty)
        .toSet()
        .toList();

    if (normalizedIds.isEmpty) {
      return const <String, CardSurfacePricingData>{};
    }

    final pricingById = <String, CardSurfacePricingData>{};
    for (var start = 0; start < normalizedIds.length; start += _chunkSize) {
      final end = (start + _chunkSize) > normalizedIds.length
          ? normalizedIds.length
          : start + _chunkSize;
      final chunk = normalizedIds.sublist(start, end);
      final rows = await client.rpc(
        'get_market_pricing_read_model_v1',
        params: {'p_card_print_ids': chunk, 'p_card_printing_ids': null},
      );

      _collectPrices(
        rows: rows,
        requested: chunk,
        exact: false,
        prices: pricingById,
      );
    }

    return pricingById;
  }

  static Future<Map<String, CardSurfacePricingData>> fetchByCardPrintingIds({
    required SupabaseClient client,
    required Iterable<String> cardPrintingIds,
  }) async {
    final normalizedIds = cardPrintingIds
        .map((value) => value.trim())
        .where((value) => value.isNotEmpty)
        .toSet()
        .toList();

    if (normalizedIds.isEmpty) {
      return const <String, CardSurfacePricingData>{};
    }

    final pricingById = <String, CardSurfacePricingData>{};
    for (var start = 0; start < normalizedIds.length; start += _chunkSize) {
      final end = (start + _chunkSize) > normalizedIds.length
          ? normalizedIds.length
          : start + _chunkSize;
      final chunk = normalizedIds.sublist(start, end);
      final rows = await client.rpc(
        'get_market_pricing_read_model_v1',
        params: {'p_card_print_ids': null, 'p_card_printing_ids': chunk},
      );

      _collectPrices(
        rows: rows,
        requested: chunk,
        exact: true,
        prices: pricingById,
      );
    }

    return pricingById;
  }
}

CardSurfacePricingData? cardSurfacePricingDataFromReadModelRow(
  Map<String, dynamic> row,
) {
  if (row['card_print_id'] is! String ||
      (row['card_printing_id'] != null && row['card_printing_id'] is! String) ||
      row['source_label'] is! String ||
      row['provenance_id'] is! String ||
      row['observed_at'] is! String ||
      row['published_at'] is! String) {
    return null;
  }
  final cardPrintId = _cleanPricingValue(row['card_print_id']);
  final pricingScope = _cleanPricingValue(row['pricing_scope']);
  final cardPrintingId = _cleanPricingValue(row['card_printing_id']);
  final marketClose = _pricingDouble(row['market_close']);
  final observedAt = DateTime.tryParse((row['observed_at'] ?? '').toString());
  final publishedAt = DateTime.tryParse((row['published_at'] ?? '').toString());
  final provenanceId = _cleanPricingValue(row['provenance_id']);
  final isFromPrice = row['is_from_price'] == true;
  final sourceName = _cleanPricingValue(row['source_name'])?.toLowerCase();
  final isEbayActiveListing = sourceName == 'ebay';
  final expectedSourceLabel = isEbayActiveListing
      ? 'eBay Active Listings'
      : isFromPrice
      ? 'From TCGPlayer Market'
      : 'TCGPlayer Market';

  if (cardPrintId == null ||
      (pricingScope != 'parent' && pricingScope != 'card_printing') ||
      (pricingScope == 'card_printing' && cardPrintingId == null) ||
      marketClose == null ||
      marketClose <= 0 ||
      row['status'] != 'available' ||
      row['currency'] != 'USD' ||
      (row['freshness'] != 'fresh' && row['freshness'] != 'stale') ||
      (sourceName != 'tcgplayer' && !isEbayActiveListing) ||
      (isEbayActiveListing && pricingScope != 'parent') ||
      (isEbayActiveListing &&
          _cleanPricingValue(row['pricing_basis']) !=
              'active_listing_market_estimate') ||
      _cleanPricingValue(row['source_label']) != expectedSourceLabel ||
      observedAt == null ||
      publishedAt == null ||
      provenanceId == null ||
      (pricingScope == 'card_printing' && isFromPrice)) {
    return null;
  }

  return CardSurfacePricingData(
    cardPrintId: cardPrintId,
    pricingScope: pricingScope!,
    cardPrintingId: cardPrintingId,
    printingGvId: _cleanPricingValue(row['printing_gv_id']),
    finishKey: _cleanPricingValue(row['finish_key']),
    isFromPrice: isFromPrice,
    marketClose: marketClose,
    primarySource: sourceName,
    sourceLabel: expectedSourceLabel,
    observedAt: observedAt,
    publishedAt: publishedAt,
    provenanceId: provenanceId,
    freshness: row['freshness'] as String,
  );
}

double? _pricingDouble(dynamic value) {
  if (value is num) {
    final doubleValue = value.toDouble();
    if (doubleValue.isFinite) {
      return doubleValue;
    }
  }
  return null;
}

String? _cleanPricingValue(dynamic value) {
  final normalized = (value ?? '').toString().trim();
  return normalized.isEmpty ? null : normalized;
}

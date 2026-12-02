import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/sales/sales_cart_service.dart';
import 'package:grookai_vault/services/sales/sales_report.dart';

void main() {
  test(
    'mixed cloud history hydrates sales reports without rewriting purchases',
    () {
      final sale = <String, dynamic>{
        'version': 1,
        'id': 'sale-one',
        'number': 'GV-SALE',
        'createdAt': '2026-12-02T12:00:00Z',
        'customerName': 'Buyer',
        'method': 'Cash',
        'subtotalMinor': 3500,
        'discountMinor': 500,
        'taxMinor': 247,
        'totalMinor': 3247,
        'items': [
          {'description': 'Recorded sale', 'quantity': 2},
        ],
      };
      final purchase = <String, dynamic>{
        'version': 2,
        'kind': 'purchase',
        'id': 'purchase-one',
        'number': 'GVB-PURCHASE',
        'createdAt': '2026-12-02T11:00:00Z',
        'customerName': 'Seller',
        'method': 'Cash',
        'purchaseMinor': 1250,
        'items': [
          {'description': 'Inventory purchase', 'quantity': 1},
        ],
      };
      final book = <String, dynamic>{
        'version': 1,
        'storeName': 'Synthetic store',
        'customers': <Map<String, dynamic>>[],
        'receipts': [
          {'receipt': purchase},
          {'receipt': sale},
        ],
      };
      final original = jsonEncode(book);
      const desk = SalesDeskData(
        available: true,
        rows: [],
        storeName: '',
        customers: [],
      );
      final hydrated = desk.withBook(book);
      final report = SalesReport(
        hydrated.receipts,
        start: DateTime.utc(2026),
        end: DateTime.utc(2027),
      );
      expect(hydrated.receipts.map((r) => r['id']), ['sale-one']);
      expect(report.transactions, 1);
      expect(report.salesMinor, 3000);
      expect(report.totalMinor, 3247);
      expect(report.units, 2);
      expect(report.csv(), contains('GV-SALE'));
      expect(report.csv(), isNot(contains('GVB-PURCHASE')));
      expect(jsonEncode(book), original);
      expect((book['receipts'] as List).first['receipt'], same(purchase));
    },
  );

  test(
    'purchase-only history keeps the sales desk usable and its book intact',
    () {
      final book = <String, dynamic>{
        'version': 1,
        'storeName': 'Synthetic store',
        'customers': <Map<String, dynamic>>[],
        'receipts': [
          {
            'receipt': {
              'version': 2,
              'kind': 'purchase',
              'purchaseMinor': 1250,
            },
          },
        ],
      };
      final original = jsonEncode(book);
      const desk = SalesDeskData(
        available: true,
        rows: [],
        storeName: '',
        customers: [],
      );
      final hydrated = desk.withBook(book);
      final report = SalesReport(
        hydrated.receipts,
        start: DateTime.utc(2026),
        end: DateTime.utc(2027),
      );
      expect(hydrated.storeName, 'Synthetic store');
      expect(report.transactions, 0);
      expect(report.salesMinor, 0);
      expect(report.csv().split('\r\n'), hasLength(1));
      expect(jsonEncode(book), original);
    },
  );
}

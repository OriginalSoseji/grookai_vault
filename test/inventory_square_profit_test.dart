import 'dart:async';
import 'dart:io';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/screens/sales/inventory_economics_screen.dart';
import 'package:grookai_vault/services/sales/inventory_economics_service.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

class _Auth extends Fake implements GoTrueClient {
  @override
  User? get currentUser => null;
}

class _Offline extends Fake implements SupabaseClient {
  @override
  GoTrueClient get auth => _Auth();
}

class _Ledger extends Fake implements InventoryEconomicsService {
  final Map<String, dynamic> payload;
  _Ledger(this.payload);
  @override
  SupabaseClient get client => _Offline();
  @override
  Future<bool> purchaseAvailable() async => false;
  @override
  Future<Map<String, dynamic>> readInventory({
    DateTime? from,
    DateTime? to,
    String sort = 'oldest',
    int limit = 500,
  }) async => {'items': []};
  @override
  Future<Map<String, dynamic>> readBatchReport({
    DateTime? from,
    DateTime? to,
    int limit = 100,
  }) async => {'items': []};
  @override
  Future<Map<String, dynamic>> readProfitSettings() async =>
      payload['settings'];
  @override
  Future<Map<String, dynamic>> readPnl({
    DateTime? from,
    DateTime? to,
    required String dateBasis,
    required int incomeTaxBps,
    required String salesTaxMode,
    int limit = 1000,
  }) async => payload;
}

void main() {
  _reportRegressions();
  for (final width in [360.0, 430.0]) {
    for (final legacy in [false, true]) {
      testWidgets(
        'Profit report at $width with ${legacy ? "original" : "Square"} receipt fields',
        (tester) async {
          final data =
              jsonDecode(
                    File(
                      'test/fixtures/square_profit_report.json',
                    ).readAsStringSync(),
                  )
                  as Map<String, dynamic>;
          if (legacy) {
            // A cart receipt without any of the new optional Square fields.
            final cart = Map<String, dynamic>.from(data['items'].last as Map);
            for (final field in [
              'squareSale',
              'saleTimeBasis',
              'squareTaxCollectedMinor',
              'requiresSaleReview',
            ]) {
              cart.remove(field);
            }
            data['items'] = [cart];
          }
          await tester.binding.setSurfaceSize(Size(width, 840));
          addTearDown(() => tester.binding.setSurfaceSize(null));
          await tester.pumpWidget(
            MaterialApp(home: InventoryEconomicsScreen(service: _Ledger(data))),
          );
          await tester.pumpAndSettle();
          await tester.ensureVisible(find.text('Per-card P&L'));
          await tester.tap(find.text('Per-card P&L'));
          await tester.pumpAndSettle();
          final text = <String>{};
          final scroller = find
              .descendant(
                of: find.byType(RefreshIndicator),
                matching: find.byType(ListView),
              )
              .first;
          for (var i = 0; i < 10; i++) {
            text.addAll(
              tester
                  .widgetList<Text>(find.byType(Text))
                  .map((t) => t.data ?? ''),
            );
            await tester.drag(scroller, const Offset(0, -320));
            await tester.pumpAndSettle();
          }
          final view = text.join(' ');
          expect(view, contains(r'after tax $5.04'));
          expect(view, isNot(contains('Customer offer')));
          if (legacy) {
            expect(view, isNot(contains('Square sale')));
            expect(view, isNot(contains('processing fee unverified')));
            expect(view, isNot(contains('Final net profit is unverified')));
          } else {
            for (final expected in [
              r'before fees $5.34',
              r'tax collected separately $1.00',
              r'fee $0.67',
              r'after tax $4.67',
              r'$9.71',
              'processing fee unverified',
              'Excluded from profit. Verify inventory status.',
              'Final net profit is unverified',
            ]) {
              expect(view, contains(expected));
            }
          }
          expect(tester.takeException(), isNull);
        },
      );
    }
    testWidgets(
      'Unrecorded cart and Square fees round identically at $width',
      (tester) async {
        final data = jsonDecode(
          File('test/fixtures/square_profit_report.json').readAsStringSync(),
        ) as Map<String, dynamic>;
        final cart = (data['items'] as List).singleWhere(
          (row) => row['gvviId'] == 'TEST-C',
        ) as Map<String, dynamic>;
        expect(cart['sellingFeeRecorded'], isTrue);
        expect(cart['sellingFeeMinor'], 30);
        cart['sellingFeeRecorded'] = false;
        cart['sellingFeeMinor'] = null;
        await tester.binding.setSurfaceSize(Size(width, 840));
        addTearDown(() => tester.binding.setSurfaceSize(null));
        await tester.pumpWidget(
          MaterialApp(home: InventoryEconomicsScreen(service: _Ledger(data))),
        );
        await tester.pumpAndSettle();
        await tester.ensureVisible(find.text('Per-card P&L'));
        await tester.tap(find.text('Per-card P&L'));
        await tester.pumpAndSettle();
        final text = <String>{};
        final scroller = find.descendant(
          of: find.byType(RefreshIndicator),
          matching: find.byType(ListView),
        ).first;
        for (var i = 0; i < 10; i++) {
          text.addAll(
            tester.widgetList<Text>(find.byType(Text)).map((t) => t.data ?? ''),
          );
          await tester.drag(scroller, const Offset(0, -320));
          await tester.pumpAndSettle();
        }
        final view = text.join(' ');
        expect(view, contains(r'after tax $4.67'));
        expect(view, contains(r'$9.34'));
        expect(view, isNot(contains(r'after tax $4.68')));
        expect(view, contains('Excluded from profit. Verify inventory status.'));
        expect(tester.takeException(), isNull);
      },
    );
  }
}

class _DeferredLedger extends _Ledger {
  _DeferredLedger(super.payload);
  final waiting = <Completer<Map<String, dynamic>>>[];
  final rates = <int>[];

  @override
  Future<Map<String, dynamic>> readPnl({
    DateTime? from, DateTime? to, required String dateBasis,
    required int incomeTaxBps, required String salesTaxMode, int limit = 1000,
  }) {
    if (waiting.isEmpty) {
      return super.readPnl(dateBasis: dateBasis,
        incomeTaxBps: incomeTaxBps, salesTaxMode: salesTaxMode);
    }
    return waiting.removeAt(0).future;
  }

  @override
  Future<Map<String, dynamic>> saveProfitSettings({
    required int incomeTaxBps, required String salesTaxMode, required int salesTaxRateBps,
    required int sellingFeeBps, required int sellingFeeFixedMinor,
  }) async {
    rates.add(sellingFeeBps);
    return {};
  }
}

Future<_DeferredLedger> _openReport(WidgetTester tester) async {
  final data = jsonDecode(File('test/fixtures/square_profit_report.json').readAsStringSync()) as Map<String, dynamic>;
  final service = _DeferredLedger(data);
  await tester.binding.setSurfaceSize(const Size(430, 950));
  addTearDown(() => tester.binding.setSurfaceSize(null));
  await tester.pumpWidget(MaterialApp(home: InventoryEconomicsScreen(service: service)));
  await tester.pumpAndSettle();
  await tester.ensureVisible(find.text('Per-card P&L'));
  await tester.tap(find.text('Per-card P&L'));
  await tester.pumpAndSettle();
  return service;
}

bool _exports(WidgetTester tester) =>
    tester.widget<IconButton>(find.byWidgetPredicate((w) => w is IconButton && w.tooltip == 'Export CSV')).onPressed != null;

void _reportRegressions() {
  testWidgets('Only the latest successful report may be exported', (tester) async {
    final service = await _openReport(tester);
    final stale = Completer<Map<String,dynamic>>();
    final fresh = Completer<Map<String,dynamic>>();
    service.waiting.addAll([stale, fresh]);
    final refresh = tester.widget<RefreshIndicator>(find.byType(RefreshIndicator).first).onRefresh;
    final pending = refresh();
    await tester.pump();
    expect(_exports(tester), isFalse);
    final newest = refresh();
    fresh.complete(service.payload);
    await newest;
    await tester.pump();
    expect(_exports(tester), isTrue);
    stale.complete({'items': []});
    await pending;
    await tester.pump();
    expect(_exports(tester), isTrue);
    final failed = Completer<Map<String,dynamic>>();
    service.waiting.add(failed);
    final recovering = refresh();
    failed.completeError(StateError('fixture unavailable'));
    await recovering;
    await tester.pump();
    expect(_exports(tester), isFalse);
    expect(find.text('Per-card P&L could not load.'), findsOneWidget);
    await refresh();
    await tester.pump();
    expect(_exports(tester), isTrue);
  });

  testWidgets('Profit export uses the displayed fees and omits disputed earnings', (tester) async {
    final service = await _openReport(tester);
    final all = service.payload['items'] as List;
    all.add({...all.first as Map, 'instanceId': 'disputed', 'gvviId': 'FLAG', 'requiresSaleReview': true});
    await tester.widget<RefreshIndicator>(find.byType(RefreshIndicator).first).onRefresh();
    await tester.pumpAndSettle();
    const channel = MethodChannel('dev.fluttercommunity.plus/share');
    final messenger = tester.binding.defaultBinaryMessenger;
    String? csv;
    messenger.setMockMethodCallHandler(channel, (call) async {
      csv = call.arguments['text'] as String;
      return 'shared';
    });
    addTearDown(() => messenger.setMockMethodCallHandler(channel, null));
    await tester.tap(find.byTooltip('Export CSV'));
    await tester.pumpAndSettle();
    final records = const LineSplitter().convert(csv!).skip(1).map((r) =>
      r.substring(1, r.length - 1).split('","')).toList();
    expect(records.first.sublist(9,14), ['0.67','11.67','4.67','0.00','4.67']);
    expect(records.singleWhere((r) => r.first == 'TEST-C')[13], '5.04');
    expect(records.last.sublist(10,15), ['','','','','needs_reconciliation']);
  });

  testWidgets('Invalid drafts cannot change saved fees or export the last report', (tester) async {
    final service = await _openReport(tester);
    final fee = find.byWidgetPredicate((w) => w is TextField && w.decoration?.labelText == 'Selling fee %');
    for (final invalid in ['120','NaN','-1','1.234']) {
      await tester.enterText(fee, invalid);
      await tester.testTextInput.receiveAction(TextInputAction.done);
      await tester.pumpAndSettle();
      expect(_exports(tester), isFalse);
      expect(service.rates, isEmpty);
    }
    await tester.enterText(fee,'2.55');
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await tester.pumpAndSettle();
    expect(service.rates, [255]);
    expect(_exports(tester), isTrue);
  });
}

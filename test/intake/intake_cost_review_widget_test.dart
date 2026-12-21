import 'dart:io';
import 'package:grookai_vault/services/intake/intake_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/screens/intake/intake_screens.dart';
import 'package:grookai_vault/services/intake/intake_models.dart';
import 'package:grookai_vault/services/intake/intake_controller.dart';
import 'package:grookai_vault/services/intake/intake_draft_store.dart';
import 'package:grookai_vault/services/scanner_v5/scanner_v5_identity_service.dart';
import 'intake_recovery_test.dart' show Service, Scanner;

class _OfflineIntake extends IntakeService {
  _OfflineIntake()
    : super(
        SupabaseClient(
          'https://example.test',
          'fixture',
          httpClient: MockClient(
            (_) async => http.Response(
              '[]',
              200,
              headers: {'content-type': 'application/json'},
            ),
          ),
        ),
      );
  @override
  String get userId => 'owner';
}

void main() {
  for (final platform in [TargetPlatform.android, TargetPlatform.iOS]) {
    testWidgets(
      'rejected price leaves the confirmed copy intact on $platform',
      (tester) async {
        await tester.binding.setSurfaceSize(const Size(390, 844));
        addTearDown(() => tester.binding.setSurfaceSize(null));
        final directory = Directory.systemTemp.createTempSync('intake-cost-');
        addTearDown(() => directory.deleteSync(recursive: true));
        final service = (await tester.runAsync(
          () => Future.value(_OfflineIntake()),
        ))!;
        final item = IntakeItem(
          captureId: 'review',
          imagePath: '',
          state: 'confirmed',
          quantity: 1,
          manualTotalCents: 1200,
          selected: ScannerV5Candidate.fromJson({
            'card_id': '00000000-0000-4000-8000-000000000001',
            'name': 'Reviewed card',
          }),
        );
        final controller = IntakeController(
          batch: IntakeBatch(title: 'Lot', userId: 'owner', items: [item]),
          store: IntakeDraftStore(directory),
          service: service,
          scanner: Scanner(),
        );
        await tester.pumpWidget(
          MaterialApp(
            theme: ThemeData(platform: platform),
            home: Builder(
              builder: (context) => TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) =>
                        IntakeItemEditor(controller: controller, item: item),
                  ),
                ),
                child: const Text('Edit row'),
              ),
            ),
          ),
        );
        await tester.tap(find.text('Edit row'));
        await tester.pumpAndSettle();
        final quantity = find.byType(TextField).first;
        final cost = find.byType(TextField).at(1);
        await tester.enterText(quantity, '3');
        await tester.enterText(cost, '12.345');
        final confirm = find.text('Confirm card');
        await tester.dragUntilVisible(
          confirm,
          find.byType(ListView),
          const Offset(0, -240),
        );
        await tester.pumpAndSettle();
        await tester.tap(confirm);
        await tester.pumpAndSettle();
        expect(find.textContaining('two decimal places'), findsOneWidget);
        await tester.binding.handlePopRoute();
        await tester.pumpAndSettle();
        expect(
          item.quantity,
          1,
          reason: 'Rejected price must not change quantity',
        );
        expect(item.manualTotalCents, 1200);
        expect(item.state, 'confirmed');
        expect(controller.batch.copyCount, 1);
        expect(tester.takeException(), isNull);
      },
    );
  }
  testWidgets(
    'full lot allocation requires an explicit all-remaining-cost acknowledgement',
    (tester) async {
      tester.view.physicalSize = const Size(1100, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final directory = Directory.systemTemp.createTempSync('intake-widget-');
      final service = (await tester.runAsync(() => Future.value(Service())))!;
      final batch = IntakeBatch(
        title: 'Test',
        userId: 'owner',
        items: [
          IntakeItem(
            captureId: 'manual',
            imagePath: '',
            state: 'confirmed',
            selected: ScannerV5Candidate.fromJson({
              'card_id': '00000000-0000-4000-8000-000000000001',
              'name': 'Test card',
            }),
            referenceValueCents: 1000,
          ),
        ],
      );
      final controller = IntakeController(
        batch: batch,
        store: IntakeDraftStore(directory),
        service: service,
        scanner: Scanner(),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: IntakeCostReviewScreen(
            controller: controller,
            lot: PurchaseLot(name: 'Today', totalCostCents: 10000),
          ),
        ),
      );
      expect(tester.takeException(), isNull);
      FilledButton save() => tester.widget<FilledButton>(
        find.widgetWithText(FilledButton, 'Save confirmed copies to Vault'),
      );
      expect(save().onPressed, isNull);
      await tester.ensureVisible(
        find.text('I reviewed identities, quantities and intake costs'),
      );
      await tester.tap(
        find.text('I reviewed identities, quantities and intake costs'),
      );
      await tester.pump();
      expect(save().onPressed, isNull);
      await tester.ensureVisible(
        find.text('These cards should receive all remaining lot cost'),
      );
      await tester.tap(
        find.text('These cards should receive all remaining lot cost'),
      );
      await tester.pump();
      expect(save().onPressed, isNotNull);
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
      await tester.runAsync(() => service.client.dispose());
      directory.deleteSync(recursive: true);
    },
  );
  testWidgets(
    'unpriced cards block a known-lot allocation until reserve is entered',
    (tester) async {
      tester.view.physicalSize = const Size(1100, 1800);
      tester.view.devicePixelRatio = 1;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);
      final directory = Directory.systemTemp.createTempSync('intake-widget-');
      final service = (await tester.runAsync(() => Future.value(Service())))!;
      final controller = IntakeController(
        batch: IntakeBatch(
          title: 'Test',
          userId: 'owner',
          items: [
            IntakeItem(
              captureId: 'manual',
              imagePath: '',
              state: 'confirmed',
              selected: ScannerV5Candidate.fromJson({
                'card_id': '00000000-0000-4000-8000-000000000001',
                'name': 'Unknown value',
              }),
            ),
          ],
        ),
        store: IntakeDraftStore(directory),
        service: service,
        scanner: Scanner(),
      );
      await tester.pumpWidget(
        MaterialApp(
          home: IntakeCostReviewScreen(
            controller: controller,
            lot: PurchaseLot(name: 'Today', totalCostCents: 10000),
          ),
        ),
      );
      expect(
        find.text(
          'Enter a cost for unpriced cards or retain a reserve for their unknown costs.',
        ),
        findsOneWidget,
      );
      await tester.enterText(find.byType(TextField), '100.00');
      await tester.pump();
      expect(
        find.text(
          'Enter a cost for unpriced cards or retain a reserve for their unknown costs.',
        ),
        findsNothing,
      );
      expect(tester.takeException(), isNull);
      await tester.pumpWidget(const SizedBox.shrink());
      controller.dispose();
      await tester.runAsync(() => service.client.dispose());
      directory.deleteSync(recursive: true);
    },
  );
}

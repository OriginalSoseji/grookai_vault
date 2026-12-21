import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/screens/account/account_deletion_screen.dart';
import 'package:grookai_vault/services/account/account_deletion_request_controller.dart';

AccountDeletionReceipt receipt() => AccountDeletionReceipt(
  requestId: 'aaaaaaaa-aaaa-8aaa-8aaa-aaaaaaaaaaaa',
  status: 'requested',
  requestedAt: DateTime.utc(2026, 12, 14),
  accountDeleted: false,
);

class Gateway implements AccountDeletionRequestGateway {
  String? subject = 'fixture-actor-A';
  int submitted = 0;
  AccountDeletionReceipt? stored;
  bool loseAcknowledgement = false;
  @override
  String? get currentSubject => subject;
  @override
  Future<AccountDeletionReceipt?> load() async => stored;
  @override
  Future<AccountDeletionReceipt> submit() async {
    submitted++;
    stored = receipt();
    if (loseAcknowledgement) throw StateError('fixture lost reply');
    return stored!;
  }
}

void main() {
  testWidgets(
    'confirmation is required and a durable request is not displayed as deleted',
    (tester) async {
      final gateway = Gateway();
      await tester.pumpWidget(
        MaterialApp(home: AccountDeletionScreen(gateway: gateway)),
      );
      await tester.pumpAndSettle();
      final button = find.widgetWithText(
        FilledButton,
        'Request account deletion',
      );
      expect(tester.widget<FilledButton>(button).onPressed, isNull);
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
      await tester.ensureVisible(button);
      await tester.tap(button);
      await tester.pumpAndSettle();
      expect(gateway.submitted, 1);
      expect(
        find.textContaining('Your account has not been deleted yet.'),
        findsOneWidget,
      );
      expect(find.textContaining('verified as complete'), findsNothing);
      expect(
        find.widgetWithText(FilledButton, 'Request account deletion'),
        findsNothing,
      );
    },
  );
  testWidgets(
    'lost acknowledgement permits only status readback and does not duplicate the write',
    (tester) async {
      final gateway = Gateway()..loseAcknowledgement = true;
      await tester.pumpWidget(
        MaterialApp(home: AccountDeletionScreen(gateway: gateway)),
      );
      await tester.pumpAndSettle();
      await tester.tap(find.byType(CheckboxListTile));
      await tester.pump();
      final submit = find.widgetWithText(
        FilledButton,
        'Request account deletion',
      );
      await tester.ensureVisible(submit);
      await tester.tap(submit);
      await tester.pumpAndSettle();
      expect(tester.widget<FilledButton>(submit).onPressed, isNull);
      final check = find.widgetWithText(OutlinedButton, 'Check request status');
      await tester.ensureVisible(check);
      await tester.tap(check);
      await tester.pumpAndSettle();
      expect(gateway.submitted, 1);
      expect(find.textContaining('request was received'), findsOneWidget);
    },
  );
  testWidgets(
    'account switch clears receipt and prevents reuse of the previous account screen',
    (tester) async {
      final gateway = Gateway()..stored = receipt();
    final changes = StreamController<String?>();
    addTearDown(changes.close);
      await tester.pumpWidget(
        MaterialApp(
          home: AccountDeletionScreen(
            gateway: gateway,
            subjectChanges: changes.stream,
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('request was received'), findsOneWidget);
      gateway.subject = 'fixture-actor-B';
      changes.add(gateway.subject);
      await tester.pumpAndSettle();
      expect(find.textContaining('request was received'), findsNothing);
      expect(find.textContaining('Your account changed.'), findsOneWidget);
      expect(
        find.widgetWithText(FilledButton, 'Request account deletion'),
        findsNothing,
      );
      await tester.pumpWidget(const SizedBox.shrink());
    },
  );
}

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/widgets/vault/vault_add_printing_review.dart';
import 'package:grookai_vault/widgets/vault/vault_printing_picker.dart';
import 'package:grookai_vault/services/intake/intake_models.dart';
import 'package:grookai_vault/services/scanner_v5/scanner_v5_identity_service.dart';

const holo = VaultPrintingChoice(
  id: 'child-holo',
  label: 'Holo',
  printingGvId: 'GV-HOLO',
);
const reverse = VaultPrintingChoice(id: 'child-reverse', label: 'Reverse Holo');

void main() {
  test(
    'explicit unknown-finish consent requires two successful empty reads',
    () async {
      var reads = 0, confirmations = 0, choices = 0;
      final result = await resolveVaultAddPrinting(
        load: () async {
          reads++;
          return [];
        },
        choose: () async {
          choices++;
          return holo;
        },
        confirmUnassigned: () async {
          confirmations++;
          return true;
        },
        assertActorUnchanged: () {},
      );
      expect(result!.isUnassigned, isTrue);
      expect(result.printingId, isNull);
      expect(result.finishLabel, isNull);
      expect((reads, confirmations, choices), (2, 1, 0));
    },
  );
  test(
    'cancel does not recheck, select a printing, or return a save choice',
    () async {
      var reads = 0;
      final result = await resolveVaultAddPrinting(
        load: () async {
          reads++;
          return [];
        },
        choose: () async => throw StateError('must not choose'),
        confirmUnassigned: () async => false,
        assertActorUnchanged: () {},
      );
      expect(result, isNull);
      expect(reads, 1);
    },
  );
  for (final failedRead in [1, 2]) {
    test(
      'lookup failure $failedRead cannot become an unassigned choice',
      () async {
        var reads = 0, confirmations = 0;
        await expectLater(
          resolveVaultAddPrinting(
            load: () async {
              if (++reads == failedRead) throw StateError('lookup failed');
              return [];
            },
            choose: () async => throw StateError('must not choose'),
            confirmUnassigned: () async {
              confirmations++;
              return true;
            },
            assertActorUnchanged: () {},
          ),
          throwsStateError,
        );
        expect(confirmations, failedRead == 1 ? 0 : 1);
      },
    );
  }
  test(
    'newly available finish after consent needs a fresh exact choice',
    () async {
      var reads = 0;
      await expectLater(
        resolveVaultAddPrinting(
          load: () async => ++reads == 1 ? [] : [holo],
          choose: () async => throw StateError('must not choose implicitly'),
          confirmUnassigned: () async => true,
          assertActorUnchanged: () {},
        ),
        throwsStateError,
      );
    },
  );
  test(
    'an explicit stale printing cannot be changed into unassigned mode',
    () async {
      var confirmations = 0;
      await expectLater(
        resolveVaultAddPrinting(
          preferredPrintingId: 'removed-child',
          load: () async => [],
          choose: () async => null,
          confirmUnassigned: () async {
            confirmations++;
            return true;
          },
          assertActorUnchanged: () {},
        ),
        throwsStateError,
      );
      expect(confirmations, 0);
    },
  );
  test(
    'known exact printing and its public alias preserve the verified choice',
    () async {
      for (final preferred in ['child-holo', 'GV-HOLO']) {
        final result = await resolveVaultAddPrinting(
          preferredPrintingId: preferred,
          load: () async => [holo, reverse],
          choose: () async =>
              throw StateError('must not replace explicit choice'),
          confirmUnassigned: () async =>
              throw StateError('must not confirm unknown'),
          assertActorUnchanged: () {},
        );
        expect(result!.printingId, holo.id);
        expect(result.finishLabel, 'Holo');
        expect(result.isUnassigned, isFalse);
      }
    },
  );
  test('multiple finishes require selection and permit cancellation', () async {
    for (final selected in [reverse, null]) {
      final result = await resolveVaultAddPrinting(
        load: () async => [holo, reverse],
        choose: () async => selected,
        confirmUnassigned: () async =>
            throw StateError('must not confirm unknown'),
        assertActorUnchanged: () {},
      );
      expect(result?.printingId, selected?.id);
    }
  });
  test('a changed or unrelated choice is not silently accepted', () async {
    await expectLater(
      resolveVaultAddPrinting(
        load: () async => [holo, reverse],
        choose: () async =>
            const VaultPrintingChoice(id: 'foreign-child', label: 'Normal'),
        confirmUnassigned: () async => false,
        assertActorUnchanged: () {},
      ),
      throwsStateError,
    );
  });
  for (final switchAt in ['lookup', 'consent', 'recheck']) {
    test(
      'account switch during $switchAt aborts before returning a save choice',
      () async {
        var actor = 'owner', reads = 0;
        await expectLater(
          resolveVaultAddPrinting(
            load: () async {
              reads++;
              if (switchAt == 'lookup' ||
                  (switchAt == 'recheck' && reads == 2)) {
                actor = 'other';
              }
              return [];
            },
            choose: () async => null,
            confirmUnassigned: () async {
              if (switchAt == 'consent') actor = 'other';
              return true;
            },
            assertActorUnchanged: () {
              if (actor != 'owner') throw StateError('account changed');
            },
          ),
          throwsStateError,
        );
      },
    );
  }
  test(
    'unassigned intake payload retains canonical parent, quantity and costs',
    () {
      final item = IntakeItem(
        captureId: 'capture',
        imagePath: '',
        state: 'confirmed',
        selected: const ScannerV5Candidate(
          id: 'GV-PK-TEST',
          cardId: 'parent',
          gvId: 'GV-PK-TEST',
          name: 'Card',
        ),
        cardPrintingId: null,
        finishLabel: null,
        quantity: 2,
        manualTotalCents: 125,
      );
      final data = item.toJson();
      expect(data['card_printing_id'], isNull);
      expect(data['finish_label'], isNull);
      expect(item.quantity, 2);
      expect(item.manualTotalCents, 125);
      expect(item.selected!.cardId, 'parent');
    },
  );
  testWidgets('unassigned dialog requires an explicit positive action', (
    tester,
  ) async {
    bool? accepted;
    await tester.pumpWidget(
      MaterialApp(
        home: Builder(
          builder: (context) => Scaffold(
            body: TextButton(
              onPressed: () async {
                accepted = await confirmUnassignedVaultPrinting(context);
              },
              child: const Text('Review'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Review'));
    await tester.pumpAndSettle();
    expect(find.textContaining('without an exact'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(accepted, isFalse);
    await tester.tap(find.text('Review'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Add unassigned copy'));
    await tester.pumpAndSettle();
    expect(accepted, isTrue);
  });
}

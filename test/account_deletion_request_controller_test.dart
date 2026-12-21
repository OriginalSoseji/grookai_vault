import 'dart:async';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/account/account_deletion_request_controller.dart';

const id = 'aaaaaaaa-aaaa-8aaa-8aaa-aaaaaaaaaaaa';
AccountDeletionReceipt receipt() => AccountDeletionReceipt(
  requestId: id,
  status: 'requested',
  requestedAt: DateTime.utc(2026, 12, 14),
  accountDeleted: false,
);
void check(bool condition, String label) {
  if (!condition) throw StateError(label);
}

class Gateway implements AccountDeletionRequestGateway {
  String? subject = 'fixture-actor-A';
  @override
  String? get currentSubject => subject;
  int loads = 0, submits = 0;
  Future<AccountDeletionReceipt?> Function()? loading;
  Future<AccountDeletionReceipt> Function()? submitting;
  @override
  Future<AccountDeletionReceipt?> load() {
    loads++;
    return loading?.call() ?? Future.value(null);
  }

  @override
  Future<AccountDeletionReceipt> submit() {
    submits++;
    return submitting?.call() ?? Future.value(receipt());
  }
}

void main() {
  test('confirmation_required', () async {
    final g = Gateway();
    final c = AccountDeletionRequestController(g, onChanged: () {});
    await c.submit(confirmed: false);
    check(g.submits == 0, 'unconfirmed request');
    c.dispose();
  });
  test('receipt_does_not_claim_deletion', () async {
    final g = Gateway();
    final c = AccountDeletionRequestController(g, onChanged: () {});
    await c.submit(confirmed: true);
    check(
      c.request?.status == 'requested' && c.request?.accountDeleted == false,
      'receipt confused with deletion',
    );
    check(!c.canSubmit, 'duplicate request allowed');
    c.dispose();
  });
  test('overlapping_submit_and_load_suppressed', () async {
    final g = Gateway(), pending = Completer<AccountDeletionReceipt>();
    g.submitting = () => pending.future;
    final c = AccountDeletionRequestController(g, onChanged: () {});
    final first = c.submit(confirmed: true);
    await c.submit(confirmed: true);
    await c.load();
    check(g.submits == 1 && g.loads == 0, 'overlapping operations');
    pending.complete(receipt());
    await first;
    c.dispose();
  });
  test(
    'lost_acknowledgement_requires_readback_before_resubmission',
    () async {
      final g = Gateway();
      g.submitting = () => Future.error(StateError('fixture response lost'));
      final c = AccountDeletionRequestController(g, onChanged: () {});
      await c.submit(confirmed: true);
      check(
        c.uncertain && !c.canSubmit && c.request == null,
        'uncertainty discarded',
      );
      await c.submit(confirmed: true);
      check(g.submits == 1, 'blind retry');
      g.loading = () => Future.value(receipt());
      await c.load();
      check(
        c.request?.status == 'requested' && !c.uncertain,
        'readback failed',
      );
      check(g.submits == 1, 'readback repeated write');
      c.dispose();
    },
  );
  test('failed_status_read_keeps_write_disabled', () async {
    final g = Gateway();
    g.loading = () => Future.error(StateError('fixture unavailable'));
    final c = AccountDeletionRequestController(g, onChanged: () {});
    await c.load();
    check(c.uncertain && !c.canSubmit, 'unknown status permitted write');
    c.dispose();
  });
  test(
    'independent_absence_readback_reenables_explicit_request',
    () async {
      final g = Gateway();
      g.submitting = () => Future.error(StateError('fixture unavailable'));
      final c = AccountDeletionRequestController(g, onChanged: () {});
      await c.submit(confirmed: true);
      await c.load();
      check(c.canSubmit && !c.uncertain, 'absence readback ignored');
      c.dispose();
    },
  );
  test('late_submit_for_previous_account_is_discarded', () async {
    final g = Gateway(), pending = Completer<AccountDeletionReceipt>();
    g.submitting = () => pending.future;
    final c = AccountDeletionRequestController(g, onChanged: () {});
    final first = c.submit(confirmed: true);
    g.subject = 'fixture-actor-B';
    pending.complete(receipt());
    await first;
    check(
      c.accountChanged && c.request == null && !c.canSubmit && !c.busy,
      'late actor-A state exposed',
    );
    c.dispose();
  });
  test('late_status_for_previous_account_is_discarded', () async {
    final g = Gateway(), pending = Completer<AccountDeletionReceipt?>();
    g.loading = () => pending.future;
    final c = AccountDeletionRequestController(g, onChanged: () {});
    final first = c.load();
    g.subject = 'fixture-actor-B';
    pending.complete(receipt());
    await first;
    check(c.accountChanged && c.request == null && !c.busy, 'late read leaked');
    c.dispose();
  });
  test(
    'logout_and_same_actor_relogin_does_not_revive_old_screen',
    () async {
      final g = Gateway();
      final c = AccountDeletionRequestController(g, onChanged: () {});
      g.subject = null;
      c.invalidate();
      g.subject = 'fixture-actor-A';
      await c.submit(confirmed: true);
      check(c.accountChanged && !c.canSubmit, 'old screen revived');
      c.dispose();
    },
  );
  test('disposed_screen_ignores_late_completion', () async {
    final g = Gateway(), pending = Completer<AccountDeletionReceipt>();
    g.submitting = () => pending.future;
    int notifications = 0;
    final c = AccountDeletionRequestController(
      g,
      onChanged: () => notifications++,
    );
    final first = c.submit(confirmed: true);
    c.dispose();
    final before = notifications;
    pending.complete(receipt());
    await first;
    check(c.request == null && notifications == before, 'disposed callback');
  });
  test('inconsistent_or_unknown_receipts_are_rejected', () async {
    for (final value in [
      {
        'requestId': id,
        'status': 'requested',
        'requestedAt': '2026-12-14',
        'accountDeleted': true,
      },
      {
        'requestId': id,
        'status': 'invented',
        'requestedAt': '2026-12-14',
        'accountDeleted': false,
      },
      {
        'requestId': 'not-an-id',
        'status': 'requested',
        'requestedAt': '2026-12-14',
        'accountDeleted': false,
      },
    ]) {
      bool rejected = false;
      try {
        AccountDeletionReceipt.fromJson(value);
      } catch (_) {
        rejected = true;
      }
      check(rejected, 'invalid receipt accepted');
    }
  });
}

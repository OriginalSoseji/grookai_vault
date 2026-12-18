class AccountDeletionReceipt {
  const AccountDeletionReceipt({
    required this.requestId,
    required this.status,
    required this.requestedAt,
    required this.accountDeleted,
  });
  final String requestId;
  final String status;
  final DateTime requestedAt;
  final bool accountDeleted;
  static AccountDeletionReceipt fromJson(Map<String, dynamic> value) {
    const states = {
      'requested',
      'processing',
      'needs_review',
      'failed',
      'completed',
    };
    final id = value['requestId'];
    final status = value['status'];
    final at = value['requestedAt'];
    final deleted = value['accountDeleted'];
    if (id is! String ||
        !RegExp(
          r'^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
        ).hasMatch(id) ||
        status is! String ||
        !states.contains(status) ||
        at is! String ||
        DateTime.tryParse(at) == null ||
        deleted is! bool ||
        deleted != (status == 'completed')) {
      throw const FormatException('Invalid deletion request receipt.');
    }
    return AccountDeletionReceipt(
      requestId: id,
      status: status,
      requestedAt: DateTime.parse(at),
      accountDeleted: deleted,
    );
  }
}

abstract interface class AccountDeletionRequestGateway {
  String? get currentSubject;
  Future<AccountDeletionReceipt?> load();
  Future<AccountDeletionReceipt> submit();
}

class AccountDeletionRequestController {
  AccountDeletionRequestController(this.gateway, {required this.onChanged})
    : _subject = gateway.currentSubject;
  final AccountDeletionRequestGateway gateway;
  final void Function() onChanged;
  final String? _subject;
  bool _active = true;
  int _generation = 0;
  bool busy = false;
  bool uncertain = false;
  bool accountChanged = false;
  AccountDeletionReceipt? request;
  String? error;
  bool get canSubmit =>
      _active &&
      _subject != null &&
      !accountChanged &&
      gateway.currentSubject == _subject &&
      !busy &&
      !uncertain &&
      request == null;
  bool _current(int generation) =>
      _active &&
      generation == _generation &&
      !accountChanged &&
      _subject != null &&
      gateway.currentSubject == _subject;

  void invalidate() {
    if (!_active) return;
    _generation++;
    busy = false;
    request = null;
    uncertain = false;
    accountChanged = true;
    error = 'Your account changed. Reopen this page to continue.';
    onChanged();
  }

  void dispose() {
    _active = false;
    _generation++;
    request = null;
  }

  Future<void> load() async {
    if (!_active || busy || accountChanged) return;
    if (_subject == null || gateway.currentSubject != _subject) {
      invalidate();
      return;
    }
    final generation = ++_generation;
    busy = true;
    error = null;
    onChanged();
    try {
      final result = await gateway.load();
      if (_current(generation)) {
        request = result;
        uncertain = false;
      }
    } catch (_) {
      if (_current(generation)) {
        uncertain = true;
        error =
            'Could not confirm your request status. Check again before submitting.';
      }
    } finally {
      if (_current(generation)) {
        busy = false;
        onChanged();
      } else if (_active && !accountChanged) {
        invalidate();
      }
    }
  }

  Future<void> submit({required bool confirmed}) async {
    if (!confirmed || !canSubmit) return;
    final generation = ++_generation;
    busy = true;
    error = null;
    onChanged();
    try {
      final result = await gateway.submit();
      if (_current(generation)) {
        request = result;
        uncertain = false;
      }
    } catch (_) {
      if (_current(generation)) {
        uncertain = true;
        error =
            'We could not confirm receipt. Check request status before trying again.';
      }
    } finally {
      if (_current(generation)) {
        busy = false;
        onChanged();
      } else if (_active && !accountChanged) {
        invalidate();
      }
    }
  }
}

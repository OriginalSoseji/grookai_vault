import 'package:supabase_flutter/supabase_flutter.dart';
import 'account_deletion_request_controller.dart';

class AccountDeletionRequestService implements AccountDeletionRequestGateway {
  AccountDeletionRequestService(this.client)
    : _subject = client.auth.currentUser?.id;

  final SupabaseClient client;
  final String? _subject;

  @override
  String? get currentSubject => client.auth.currentUser?.id;

  Session _session() {
    final session = client.auth.currentSession;
    if (session == null ||
        session.user.id != _subject ||
        session.accessToken.isEmpty) {
      throw StateError('Account changed. Reopen this page to continue.');
    }
    return session;
  }

  Future<AccountDeletionReceipt?> _request(HttpMethod method) async {
    var session = _session();
    if (session.isExpired) {
      await client.auth.refreshSession();
      session = _session();
    }
    final submitting = method == HttpMethod.post;
    // Functions encodes the body before resolving the default bearer. Bind
    // this action to the original account even if sign-in changes meanwhile.
    final response = await client.functions.invoke(
      'account-deletion-request',
      method: method,
      headers: {'Authorization': 'Bearer ${session.accessToken}'},
      body: submitting ? {'confirmation': 'DELETE'} : null,
    );
    _session();
    final data = response.data;
    if (response.status != (submitting ? 202 : 200) ||
        data is! Map ||
        data.length != 1 ||
        !data.containsKey('request')) {
      throw const FormatException('Deletion request status unavailable.');
    }
    final value = data['request'];
    if (!submitting && value == null) return null;
    if (value is! Map) {
      throw const FormatException('Deletion request receipt unavailable.');
    }
    return AccountDeletionReceipt.fromJson(Map<String, dynamic>.from(value));
  }

  @override
  Future<AccountDeletionReceipt?> load() => _request(HttpMethod.get);

  @override
  Future<AccountDeletionReceipt> submit() async =>
      (await _request(HttpMethod.post))!;
}

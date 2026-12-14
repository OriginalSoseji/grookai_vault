import 'package:supabase_flutter/supabase_flutter.dart';
import 'account_deletion_request_controller.dart';

class AccountDeletionRequestService implements AccountDeletionRequestGateway {
  AccountDeletionRequestService(this.client);
  final SupabaseClient client;
  @override
  String? get currentSubject => client.auth.currentUser?.id;
  @override
  Future<AccountDeletionReceipt?> load() async {
    final response = await client.functions.invoke(
      'account-deletion-request',
      method: HttpMethod.get,
    );
    if (response.status != 200 || response.data is! Map) {
      throw const FormatException('Deletion request status unavailable.');
    }
    final value = (response.data as Map)['request'];
    if (value == null) return null;
    return AccountDeletionReceipt.fromJson(
      Map<String, dynamic>.from(value as Map),
    );
  }

  @override
  Future<AccountDeletionReceipt> submit() async {
    final response = await client.functions.invoke(
      'account-deletion-request',
      method: HttpMethod.post,
      body: {'confirmation': 'DELETE'},
    );
    if (response.status != 202 || response.data is! Map) {
      throw const FormatException('Deletion request receipt unavailable.');
    }
    return AccountDeletionReceipt.fromJson(
      Map<String, dynamic>.from((response.data as Map)['request'] as Map),
    );
  }
}

import 'dart:async';
import 'package:flutter/material.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import '../../services/account/account_deletion_request_controller.dart';
import '../../services/account/account_deletion_request_service.dart';

class AccountDeletionScreen extends StatefulWidget {
  const AccountDeletionScreen({super.key, this.gateway, this.subjectChanges});
  final AccountDeletionRequestGateway? gateway;
  final Stream<String?>? subjectChanges;
  @override
  State<AccountDeletionScreen> createState() => _AccountDeletionScreenState();
}

class _AccountDeletionScreenState extends State<AccountDeletionScreen> {
  late final AccountDeletionRequestController _controller;
  late final String? _subject;
  StreamSubscription<String?>? _auth;
  bool _confirmed = false;
  @override
  void initState() {
    super.initState();
    final gateway =
        widget.gateway ??
        AccountDeletionRequestService(Supabase.instance.client);
    _subject = gateway.currentSubject;
    _controller = AccountDeletionRequestController(
      gateway,
      onChanged: () {
        if (mounted) setState(() {});
      },
    );
    final changes =
        widget.subjectChanges ??
        (widget.gateway == null
            ? Supabase.instance.client.auth.onAuthStateChange.map(
                (_) => Supabase.instance.client.auth.currentUser?.id,
              )
            : const Stream<String?>.empty());
    _auth = changes.listen((subject) {
      if (subject != _subject) _controller.invalidate();
    });
    unawaited(_controller.load());
  }

  @override
  void dispose() {
    _auth?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final request = _controller.request;
    final text = switch (request?.status) {
      'requested' =>
        'Your deletion request was received. Your account has not been deleted yet.',
      'processing' => 'Your deletion request is being processed.',
      'needs_review' =>
        'Your request needs an account review before processing can continue.',
      'failed' =>
        'Your request could not be completed. It remains recorded for review.',
      'completed' =>
        'Deletion processing was independently verified as complete.',
      _ => null,
    };
    return Scaffold(
      appBar: AppBar(title: const Text('Delete account')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Text(
            'Request account deletion',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 12),
          const Text(
            'Request deletion of your grookai account and associated personal data. '
            'This includes your profile, collection information and uploaded content. '
            'Some records may be retained for security, legal or financial obligations.',
          ),
          const SizedBox(height: 12),
          const Text(
            'Your account remains active until processing is complete. '
            'Requests are processed within 30 days after ownership is verified. '
            'Shared collections, seller commitments or financial holds may need resolution first.',
          ),
          if (_controller.busy) ...[
            const SizedBox(height: 16),
            const LinearProgressIndicator(),
          ],
          if (_controller.error != null) ...[
            const SizedBox(height: 16),
            Text(
              _controller.error!,
              key: const Key('deletion-request-error'),
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
          ],
          if (text != null) ...[
            const SizedBox(height: 16),
            Text(text, key: const Key('deletion-request-status')),
          ],
          if (request == null && !_controller.accountChanged) ...[
            CheckboxListTile(
              contentPadding: EdgeInsets.zero,
              value: _confirmed,
              onChanged: _controller.busy
                  ? null
                  : (value) => setState(() => _confirmed = value ?? false),
              title: const Text(
                'I want to permanently delete my account and associated personal data.',
              ),
            ),
            FilledButton(
              onPressed: _confirmed && _controller.canSubmit
                  ? () => unawaited(_controller.submit(confirmed: true))
                  : null,
              child: const Text('Request account deletion'),
            ),
          ],
          if (!_controller.accountChanged) ...[
            const SizedBox(height: 12),
            OutlinedButton(
              onPressed: _controller.busy
                  ? null
                  : () => unawaited(_controller.load()),
              child: const Text('Check request status'),
            ),
          ],
        ],
      ),
    );
  }
}

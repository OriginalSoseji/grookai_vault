import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/account/account_deletion_request_controller.dart';
import 'package:grookai_vault/services/account/account_deletion_request_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const ownerA = 'fee10000-0000-4000-b000-000000000001';
const ownerB = 'fee10000-0000-4000-b000-000000000002';
const receiptId = 'fee10000-0000-8000-b000-000000000003';
const receipt = {
  'requestId': receiptId,
  'requestedAt': '2026-12-15T20:15:45Z',
  'status': 'requested',
  'accountDeleted': false,
};
const accepted = {'request': receipt};
const absent = {'request': null};
const errorBody = {
  'error': 'request_status_uncertain',
  'checkStatusBeforeResubmitting': true,
  'failureRecorded': true,
};

typedef Reply = Future<http.Response> Function(http.Request);

http.Response json(http.Request r, int status, Object? body) => http.Response(
  jsonEncode(body),
  status,
  request: r,
  headers: const {'content-type': 'application/json; charset=utf-8'},
);

class Fixture {
  late final transport = MockClient(respond);
  late final client = SupabaseClient(
    'https://deletion.example.test',
    'fixture-public-key',
    authOptions: const AuthClientOptions(autoRefreshToken: false),
    httpClient: transport,
  );
  late final service = AccountDeletionRequestService(client);
  late final controller = AccountDeletionRequestController(
    service,
    onChanged: () {},
  );
  final calls = <http.Request>[];
  final specs = <Reply>[];
  final unexpected = <String>[];
  int refreshes = 0;
  bool switchWhileRefreshing = false;

  void reply(int code, Object? value) {
    specs.add((request) async => json(request, code, value));
  }

  Future<http.Response> respond(http.Request r) async {
    if (r.url.origin != 'https://deletion.example.test') {
      unexpected.add('Unexpected host');
      throw StateError('Unexpected host');
    }
    if (r.url.path == '/auth/v1/token' && r.method == 'POST') {
      final refresh = r.url.queryParameters['grant_type'] == 'refresh_token';
      if (refresh) {
        refreshes++;
        if (switchWhileRefreshing) await signIn(ownerB);
      }
      final email = refresh ? 'a@example.test' : jsonDecode(r.body)['email'];
      final owner = email == 'b@example.test' ? ownerB : ownerA;
      return json(r, 200, {
        'access_token': refresh ? 'refreshed-$owner' : 'fixture-$owner',
        'refresh_token': 'fixture-refresh-$owner',
        'token_type': 'bearer',
        'expires_in': 3600,
        'user': {
          'id': owner,
          'aud': 'authenticated',
          'role': 'authenticated',
          'email': email,
          'app_metadata': {},
          'user_metadata': {},
          'created_at': '2026-12-14T00:00:00Z',
        },
      });
    }
    if (r.url.path == '/auth/v1/logout') return json(r, 200, {});
    if (r.url.path != '/functions/v1/account-deletion-request' ||
        r.url.hasQuery) {
      unexpected.add('Unexpected route or query');
      throw StateError('Unexpected fixture route or query');
    }
    calls.add(r);
    if (specs.isEmpty) {
      unexpected.add('Unexpected ${r.method}');
      throw StateError('Unplanned request');
    }
    return specs.removeAt(0)(r);
  }

  Future<void> signIn(String owner) async {
    await client.auth.signInWithPassword(
      email: owner == ownerB ? 'b@example.test' : 'a@example.test',
      password: 'synthetic-fixture-only',
    );
    expect(service.currentSubject, owner);
  }

  Future<void> verifyAndClose() async {
    controller.dispose();
    await client.dispose();
    transport.close();
    expect(unexpected, isEmpty);
    expect(specs, isEmpty);
    for (final r in calls) {
      expect(
        r.url.toString(),
        'https://deletion.example.test/functions/v1/account-deletion-request',
      );
      expect(r.headers['apikey'], 'fixture-public-key');
      expect(
        r.headers['Authorization'],
        anyOf('Bearer fixture-$ownerA', 'Bearer refreshed-$ownerA'),
      );
      if (r.method == 'POST') {
        expect(r.headers['content-type']?.split(';').first, 'application/json');
        expect(jsonDecode(r.body), {'confirmation': 'DELETE'});
      } else {
        expect(r.method, 'GET');
        expect(r.bodyBytes, isEmpty);
      }
    }
  }

  int get writes => calls.where((r) => r.method == 'POST').length;
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  late Fixture f;
  late AccountDeletionRequestController c;
  setUp(() async {
    f = Fixture();
    addTearDown(f.verifyAndClose);
    await f.signIn(ownerA);
    c = f.controller;
  });

  test(
    'GET explicit null then a confirmed POST returns one 202 receipt',
    () async {
      f.reply(200, absent);
      f.reply(202, accepted);
      await c.load();
      expect(c.canSubmit, isTrue);
      await c.submit(confirmed: false);
      expect(f.writes, 0);
      await c.submit(confirmed: true);
      expect(c.request?.requestId, receiptId);
      expect(c.request?.status, 'requested');
      expect(c.request?.accountDeleted, isFalse);
      expect(c.canSubmit, isFalse);
      await c.submit(confirmed: true);
      expect(f.writes, 1);
    },
  );

  for (final state in [
    'requested',
    'processing',
    'failed',
    'needs_review',
    'completed',
  ]) {
    test('GET valid $state receipt suppresses POST', () async {
      f.reply(200, {
        'request': {
          ...receipt,
          'status': state,
          'accountDeleted': state == 'completed',
        },
      });
      await c.load();
      expect(c.request?.status, state);
      expect(c.request?.accountDeleted, state == 'completed');
      expect(c.canSubmit, isFalse);
      await c.submit(confirmed: true);
      expect(f.writes, 0);
    });
  }

  for (final (label, code, body) in <(String, int, Object?)>[
    ('401', 401, {'error': 'sign_in_required'}),
    ('503', 503, errorBody),
    (
      'invalid receipt',
      200,
      {
        'request': {...receipt, 'accountDeleted': true},
      },
    ),
    ('array body', 200, []),
    ('missing request', 200, {}),
    ('error instead of request', 200, errorBody),
    ('error with null request', 200, {...errorBody, 'request': null}),
    ('error with receipt', 200, {...errorBody, ...accepted}),
  ]) {
    test('GET $label keeps submission disabled', () async {
      f.reply(code, body);
      await c.load();
      final afterLoad = (c.uncertain, c.canSubmit, c.request == null);
      if (c.canSubmit) f.reply(202, accepted);
      await c.submit(confirmed: true);
      expect((afterLoad, f.writes), ((true, false, true), 0));
    });
  }

  for (final (label, code, body) in <(String, int, Object?)>[
    ('401', 401, {'error': 'sign_in_required'}),
    ('409', 409, {'error': 'request_requires_review'}),
    ('503', 503, errorBody),
    ('200 instead of 202', 200, accepted),
    ('202 without receipt', 202, {}),
    ('202 with null receipt', 202, absent),
    (
      '202 inconsistent receipt',
      202,
      {
        'request': {...receipt, 'status': 'completed'},
      },
    ),
    ('202 error with receipt', 202, {...accepted, ...errorBody}),
  ]) {
    test('POST $label requires readback without blind retry', () async {
      f.reply(200, absent);
      f.reply(code, body);
      await c.load();
      await c.submit(confirmed: true);
      await c.submit(confirmed: true);
      expect(
        (c.uncertain, c.canSubmit, c.request == null, f.writes),
        (true, false, true, 1),
      );
      f.reply(200, accepted);
      await c.load();
      expect(c.request?.status, 'requested');
      expect(c.uncertain, isFalse);
      expect(f.writes, 1);
    });
  }

  test(
    'lost acknowledgement then malformed 200 never permits a second POST',
    () async {
      f.reply(200, absent);
      f.specs.add(
        (_) async => throw http.ClientException('fixture lost acknowledgement'),
      );
      f.reply(200, {});
      await c.load();
      await c.submit(confirmed: true);
      expect(c.uncertain, isTrue);
      await c.load();
      final afterLoad = (c.uncertain, c.canSubmit);
      if (c.canSubmit) f.reply(202, accepted);
      await c.submit(confirmed: true);
      expect((afterLoad, f.writes), ((true, false), 1));
    },
  );

  test('switch before submission cannot use the previous screen', () async {
    f.reply(200, absent);
    await c.load();
    await f.signIn(ownerB);
    await c.submit(confirmed: true);
    expect(f.writes, 0);
    await c.load();
    expect(c.accountChanged, isTrue);
  });

  for (final method in ['GET', 'POST']) {
    test(
      'account switch while $method is in flight discards late acknowledgement',
      () async {
        if (method == 'POST') {
          f.reply(200, absent);
          await c.load();
        }
        f.specs.add((r) async {
          await f.signIn(ownerB);
          return json(r, method == 'POST' ? 202 : 200, accepted);
        });
        if (method == 'POST') {
          await c.submit(confirmed: true);
        } else {
          await c.load();
        }
        expect(c.accountChanged, isTrue);
        expect(c.request, isNull);
        expect(c.canSubmit, isFalse);
        await c.submit(confirmed: true);
        expect(f.writes, method == 'POST' ? 1 : 0);
      },
    );
  }

  test(
    'owner change during SDK encoding cannot retarget confirmed POST',
    () async {
      f.reply(200, absent);
      f.reply(202, accepted);
      await c.load();
      final submitting = c.submit(confirmed: true);
      await f.signIn(ownerB);
      await submitting;
      expect(c.accountChanged, isTrue);
      expect(c.request, isNull);
      expect(f.writes, 1);
      expect(
        f.calls.last.headers['Authorization'] == 'Bearer fixture-$ownerB',
        isFalse,
        reason:
            'The confirmed POST must never be issued for the second account.',
      );
    },
  );

  test('same owner token refresh sends only the refreshed bearer', () async {
    f.reply(200, absent);
    await c.load();
    f.client.auth.currentSession!.expiresAt = 1;
    f.reply(202, accepted);
    await c.submit(confirmed: true);
    expect(f.refreshes, 1);
    expect(f.writes, 1);
    expect(f.calls.last.headers['Authorization'], 'Bearer refreshed-$ownerA');
    expect(c.request?.status, 'requested');
  });

  test(
    'account switch while refreshing aborts before sending a POST',
    () async {
      f.reply(200, absent);
      await c.load();
      f.client.auth.currentSession!.expiresAt = 1;
      f.switchWhileRefreshing = true;
      await c.submit(confirmed: true);
      expect(f.refreshes, 1);
      expect(c.accountChanged, isTrue);
      expect(c.request, isNull);
      expect(f.writes, 0);
    },
  );

  test('signed out service cannot issue an anonymous request', () async {
    await f.client.auth.signOut();
    await expectLater(f.service.load(), throwsStateError);
    await expectLater(f.service.submit(), throwsStateError);
    expect(f.calls, isEmpty);
  });

  test(
    'previous service never operates on the newly signed in owner',
    () async {
      await f.signIn(ownerB);
      await expectLater(f.service.load(), throwsStateError);
      await expectLater(f.service.submit(), throwsStateError);
      expect(f.calls, isEmpty);
    },
  );

  test(
    'switched account cannot receive old service response directly',
    () async {
      f.specs.add((r) async {
        await f.signIn(ownerB);
        return json(r, 200, accepted);
      });
      await expectLater(f.service.load(), throwsStateError);
      expect(f.calls, hasLength(1));
    },
  );

  test(
    'only an explicit null status after uncertainty allows resubmission',
    () async {
      f.reply(200, absent);
      f.reply(503, errorBody);
      f.reply(200, absent);
      f.reply(202, accepted);
      await c.load();
      await c.submit(confirmed: true);
      expect(c.uncertain, isTrue);
      await c.load();
      expect(c.uncertain, isFalse);
      expect(c.canSubmit, isTrue);
      expect(f.writes, 1);
      await c.submit(confirmed: true);
      expect(c.request?.status, 'requested');
      expect(f.writes, 2);
    },
  );
}

import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:grookai_vault/screens/ebay/ebay_seller_screen.dart';
import 'package:grookai_vault/services/ebay/ebay_seller_service.dart';
import 'package:grookai_vault/services/ebay/ebay_seller_draft_store.dart';

const ownerA = 'fda00000-0000-4000-8000-000000000001';
const ownerB = 'fda00000-0000-4000-8000-000000000002';
const instance = 'fda00000-0000-4000-8000-000000000003';
const draftId = 'fda00000-0000-4000-8000-000000000004';
const photoId = 'fda00000-0000-4000-8000-000000000005';
const signedOutMessage =
    'Sign in to your grookai account to manage eBay listings.';

class _AuthHarness {
  late SupabaseClient client;
  final storageRequests = <http.Request>[];
  Future<void> Function()? beforeStorageResponse;

  Future<http.Response> respond(http.Request request) async {
    if (request.url.host != 'auth.example.test') {
      throw StateError('Unexpected fixture destination');
    }
    if (request.url.path.startsWith('/storage/v1/')) {
      storageRequests.add(request);
      await beforeStorageResponse?.call();
      return http.Response(
        jsonEncode({
          'signedURL': '/object/sign/fixture/photo.jpg?token=fixture',
        }),
        200,
        request: request,
        headers: {'content-type': 'application/json'},
      );
    }
    if (request.url.path.endsWith('/logout')) {
      return http.Response('{}', 200, request: request);
    }
    if (!request.url.path.endsWith('/token')) {
      throw StateError('Unexpected fixture Auth operation');
    }
    final body = jsonDecode(request.body) as Map;
    final id = body['email'] == 'b@example.test' ? ownerB : ownerA;
    return http.Response(
      jsonEncode({
        'access_token': 'fixture-owner-$id',
        'refresh_token': 'fixture-refresh-$id',
        'token_type': 'bearer',
        'expires_in': 3600,
        'user': {
          'id': id,
          'aud': 'authenticated',
          'role': 'authenticated',
          'email': id == ownerB ? 'b@example.test' : 'a@example.test',
          'app_metadata': {},
          'user_metadata': {},
          'created_at': '2026-12-14T00:00:00Z',
        },
      }),
      200,
      request: request,
      headers: {'content-type': 'application/json'},
    );
  }

  Future<void> open({bool global = false}) async {
    if (global) {
      await Supabase.initialize(
        url: 'https://auth.example.test',
        publishableKey: 'public-fixture-key',
        httpClient: MockClient(respond),
        authOptions: const FlutterAuthClientOptions(
          autoRefreshToken: false,
          detectSessionInUri: false,
          localStorage: EmptyLocalStorage(),
        ),
        debug: false,
      );
      client = Supabase.instance.client;
    } else {
      client = SupabaseClient(
        'https://auth.example.test',
        'public-fixture-key',
        authOptions: const AuthClientOptions(autoRefreshToken: false),
        httpClient: MockClient(respond),
      );
    }
    await signIn(ownerA);
  }

  Future<void> signIn(String owner) async {
    await client.auth.signInWithPassword(
      email: owner == ownerB ? 'b@example.test' : 'a@example.test',
      password: 'synthetic-fixture-only',
    );
    expect(client.auth.currentUser?.id, owner);
  }
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  testWidgets('late workspace completion cannot repopulate a switched screen', (
    tester,
  ) async {
    final auth = _AuthHarness();
    await tester.runAsync(() => auth.open(global: true));
    addTearDown(() => tester.runAsync(() => Supabase.instance.dispose()));
    final delayed = Completer<http.Response>();
    http.Request? oldRequest;
    final requests = <String>[];
    await http.runWithClient(
      () async {
        await tester.pumpWidget(const MaterialApp(home: EbaySellerScreen()));
        await tester.pump();
        expect(oldRequest, isNotNull);
        await tester.runAsync(() => auth.signIn(ownerB));
        await tester.pumpAndSettle();
        expect(find.text(signedOutMessage), findsOneWidget);
        delayed.complete(
          http.Response(
            jsonEncode({
              'account': {'linked': true, 'username': 'late A seller'},
              'drafts': [
                {
                  'id': draftId,
                  'title': 'late A private draft',
                  'state': 'editing',
                  'revision': 1,
                },
              ],
            }),
            200,
            request: oldRequest,
          ),
        );
        await tester.pumpAndSettle();
        expect(find.text('late A private draft'), findsNothing);
        expect(find.text('late A seller'), findsNothing);
        expect(tester.takeException(), isNull);
        expect(requests, [ownerA]);
        await tester.pumpWidget(const SizedBox.shrink());
        await tester.pumpWidget(const MaterialApp(home: EbaySellerScreen()));
        await tester.pumpAndSettle();
        expect(find.text('B only seller'), findsOneWidget);
        expect(requests, [ownerA, ownerB]);
        await tester.pumpWidget(const SizedBox.shrink());
      },
      () => MockClient((request) async {
        expect(request.url.origin, 'https://grookaivault.com');
        final isA =
            request.headers['Authorization'] == 'Bearer fixture-owner-$ownerA';
        requests.add(isA ? ownerA : ownerB);
        if (isA) {
          oldRequest = request;
          return delayed.future;
        }
        return http.Response(
          jsonEncode({
            'account': {
              'linked': true,
              'reconnectRequired': false,
              'linkingEnabled': false,
              'username': 'B only seller',
            },
            'drafts': [],
          }),
          200,
          request: request,
        );
      }),
    );
  });

  test(
    'different signed-in owner cannot issue old-owner reads or mutations',
    () async {
      final auth = _AuthHarness();
      await auth.open();
      addTearDown(auth.client.dispose);
      var requests = 0;
      final service = EbaySellerService(
        auth.client,
        ownerId: ownerA,
        transport: MockClient((request) async {
          requests++;
          return http.Response('{}', 200, request: request);
        }),
      );
      addTearDown(service.dispose);
      await auth.signIn(ownerB);
      await expectLater(service.workspace(), throwsStateError);
      await expectLater(service.draft(draftId), throwsStateError);
      await expectLater(
        service.call('save', {'draftId': draftId}),
        throwsStateError,
      );
      expect(requests, 0);
    },
  );

  test(
    'in-flight old-owner draft is refused after actual SDK sign-in changes',
    () async {
      final auth = _AuthHarness();
      await auth.open();
      addTearDown(auth.client.dispose);
      final service = EbaySellerService(
        auth.client,
        ownerId: ownerA,
        transport: MockClient((request) async {
          expect(
            request.headers['Authorization'],
            'Bearer fixture-owner-$ownerA',
          );
          await auth.signIn(ownerB);
          return http.Response(
            jsonEncode({
              'draft': {'id': draftId, 'title': 'A private draft'},
            }),
            200,
            request: request,
          );
        }),
      );
      addTearDown(service.dispose);
      await expectLater(service.draft(draftId), throwsStateError);
    },
  );

  test(
    'switch during save gives no success and no automatic replay under B',
    () async {
      final auth = _AuthHarness();
      await auth.open();
      addTearDown(auth.client.dispose);
      final calls = <String>[];
      final service = EbaySellerService(
        auth.client,
        ownerId: ownerA,
        transport: MockClient((request) async {
          calls.add(request.headers['Authorization']!);
          await auth.signIn(ownerB);
          return http.Response('{"revision":4}', 200, request: request);
        }),
      );
      addTearDown(service.dispose);
      await expectLater(
        service.call('save', {'draftId': draftId, 'revision': 3}),
        throwsStateError,
      );
      await expectLater(
        service.call('save', {'draftId': draftId, 'revision': 3}),
        throwsStateError,
      );
      expect(calls, ['Bearer fixture-owner-$ownerA']);
    },
  );

  test(
    'new service binds the new owner token to the unchanged native route',
    () async {
      final auth = _AuthHarness();
      await auth.open();
      addTearDown(auth.client.dispose);
      await auth.signIn(ownerB);
      final service = EbaySellerService(
        auth.client,
        ownerId: ownerB,
        transport: MockClient((request) async {
          expect(request.url.origin, 'https://grookaivault.com');
          expect(request.url.path, '/api/ebay/seller');
          expect(
            request.headers['Authorization'],
            'Bearer fixture-owner-$ownerB',
          );
          return http.Response(
            '{"account":{"username":"B seller"}}',
            200,
            request: request,
          );
        }),
      );
      addTearDown(service.dispose);
      expect((await service.workspace())['account']['username'], 'B seller');
    },
  );

  test(
    'old-owner photo upload is refused before Storage transport after switching',
    () async {
      final auth = _AuthHarness();
      await auth.open();
      addTearDown(auth.client.dispose);
      final service = EbaySellerService(auth.client, ownerId: ownerA);
      addTearDown(service.dispose);
      await auth.signIn(ownerB);
      await expectLater(
        service.uploadPhoto(
          draftId: draftId,
          photoId: photoId,
          path: '$ownerA/$draftId/$photoId.jpg',
          bytes: Uint8List.fromList([255, 216, 255]),
          contentType: 'image/jpeg',
        ),
        throwsStateError,
      );
      expect(auth.storageRequests, isEmpty);
    },
  );

  test(
    'in-flight photo acknowledgement is refused after owner switches',
    () async {
      final auth = _AuthHarness();
      await auth.open();
      addTearDown(auth.client.dispose);
      auth.beforeStorageResponse = () => auth.signIn(ownerB);
      final service = EbaySellerService(auth.client, ownerId: ownerA);
      addTearDown(service.dispose);
      await expectLater(
        service.uploadPhoto(
          draftId: draftId,
          photoId: photoId,
          path: '$ownerA/$draftId/$photoId.jpg',
          bytes: Uint8List.fromList([255, 216, 255]),
          contentType: 'image/jpeg',
        ),
        throwsStateError,
      );
      expect(auth.storageRequests.length, 1);
    },
  );

  test(
    'late signed photo URL cannot be returned to a different owner',
    () async {
      final auth = _AuthHarness();
      await auth.open();
      addTearDown(auth.client.dispose);
      auth.beforeStorageResponse = () => auth.signIn(ownerB);
      final service = EbaySellerService(auth.client, ownerId: ownerA);
      addTearDown(service.dispose);
      expect(
        await service.photoPreview('$ownerA/$draftId/$photoId.jpg'),
        isNull,
      );
      expect(auth.storageRequests.length, 1);
    },
  );

  test(
    'both owners retain separate recovery for the same instance key',
    () async {
      final store = EbaySellerDraftStore();
      for (final owner in [ownerA, ownerB]) {
        await store.save(
          EbaySellerLocalDraft(
            ownerId: owner,
            instanceId: instance,
            draftId: draftId,
            input: {'title': 'private-$owner'},
            pending: {'action': 'prepare', 'requestId': 'pending-$owner'},
          ),
        );
      }
      final afterRestart = EbaySellerDraftStore();
      expect(
        (await afterRestart.load(ownerA, instance))?.input['title'],
        'private-$ownerA',
      );
      expect(
        (await afterRestart.load(ownerB, instance))?.input['title'],
        'private-$ownerB',
      );
      expect(
        (await afterRestart.load(ownerA, instance))?.pending?['requestId'],
        'pending-$ownerA',
      );
      expect(
        (await afterRestart.load(ownerB, instance))?.pending?['requestId'],
        'pending-$ownerB',
      );
    },
  );

  testWidgets(
    'actual seller screen hides A on switch; reopened route loads only B',
    (tester) async {
      final auth = _AuthHarness();
      await tester.runAsync(() => auth.open(global: true));
      addTearDown(() => tester.runAsync(() => Supabase.instance.dispose()));
      final requests = <String>[];
      await http.runWithClient(
        () async {
          await tester.pumpWidget(const MaterialApp(home: EbaySellerScreen()));
          await tester.pumpAndSettle();
          expect(find.text('A private draft'), findsOneWidget);
          await tester.runAsync(() => auth.signIn(ownerB));
          await tester.pumpAndSettle();
          expect(find.text('A private draft'), findsNothing);
          expect(find.text(signedOutMessage), findsOneWidget);
          expect(requests, [ownerA]);
          await tester.pumpWidget(const SizedBox.shrink());
          await tester.pumpWidget(const MaterialApp(home: EbaySellerScreen()));
          await tester.pumpAndSettle();
          expect(find.text('B private draft'), findsOneWidget);
          expect(find.text('A private draft'), findsNothing);
          expect(requests, [ownerA, ownerB]);
          await tester.runAsync(() => auth.client.auth.signOut());
          await tester.pumpAndSettle();
          expect(find.text('B private draft'), findsNothing);
          expect(find.text(signedOutMessage), findsOneWidget);
          await tester.pumpWidget(const SizedBox.shrink());
        },
        () => MockClient((request) async {
          expect(request.url.origin, 'https://grookaivault.com');
          expect(request.method, 'GET');
          final owner =
              request.headers['Authorization'] == 'Bearer fixture-owner-$ownerA'
              ? ownerA
              : ownerB;
          requests.add(owner);
          return http.Response(
            jsonEncode({
              'account': {
                'linked': true,
                'reconnectRequired': false,
                'linkingEnabled': false,
              },
              'drafts': [
                {
                  'id': draftId,
                  'title': owner == ownerA
                      ? 'A private draft'
                      : 'B private draft',
                  'state': 'editing',
                  'revision': 1,
                },
              ],
            }),
            200,
            request: request,
          );
        }),
      );
    },
  );
}

import 'dart:async';
import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/network/local_community_feed_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const _viewer = '11111111-1111-4111-8111-111111111111';
const _other = '22222222-2222-4222-8222-222222222222';
const _row = <String, dynamic>{
  'feed_item_id': 'fixture-feed',
  'source_type': 'wall_card',
  'owner_slug': 'public-collector',
  'owner_display_name': 'Public collector',
  'gv_id': 'GV-PK-FIXTURE-1',
  'card_name': 'Fixture card',
  'set_code': 'FIXTURE',
  'set_name': 'Fixture set',
  'card_number': '1',
  'intent': 'showcase',
  'locality_label': 'Nearby',
  'distance_bucket': 'nearby',
  'relationship_context': 'not_following',
  'viewer_wishlist_match': true,
  'match_reason': 'viewer_wishlist',
  'created_at': '2026-12-02T12:00:00Z',
  'route_target': '/card/GV-PK-FIXTURE-1',
};

class _Harness {
  _Harness({this.rpcReply, this.identityReply}) {
    client = SupabaseClient(
      'http://127.0.0.1:1',
      'fixture-only',
      authOptions: const AuthClientOptions(autoRefreshToken: false),
      httpClient: MockClient(_handle),
    );
  }

  late final SupabaseClient client;
  final Completer<http.Response>? rpcReply, identityReply;
  final rpcStarted = Completer<void>();
  final identityStarted = Completer<void>();
  int identityReads = 0, rpcReads = 0;

  static http.Response response(Object body) => http.Response(
    jsonEncode(body),
    200,
    headers: {'content-type': 'application/json'},
    request: http.Request(
      'POST',
      Uri.parse('http://127.0.0.1:1/rest/v1/rpc/local_community_feed_v2'),
    ),
  );

  Future<http.Response> _handle(http.Request request) async {
    if (request.url.path == '/auth/v1/token') {
      final email = jsonDecode(request.body)['email'] as String;
      final user = email.startsWith('other') ? _other : _viewer;
      // Unit-only MockClient session. Real-signature/Auth acceptance is proved
      // separately against the owned GoTrue/PostgREST stack.
      final payload = base64Url
          .encode(utf8.encode(jsonEncode({'exp': 4000000000, 'sub': user})))
          .replaceAll('=', '');
      return response({
        'access_token': 'e30.$payload.fixture',
        'refresh_token': 'fixture',
        'expires_in': 3600,
        'token_type': 'bearer',
        'user': {
          'id': user,
          'email': email,
          'aud': 'authenticated',
          'created_at': '2026-12-01T00:00:00Z',
        },
      });
    }
    if (request.url.path == '/auth/v1/logout') {
      return http.Response('', 204);
    }
    if (request.url.path == '/rest/v1/rpc/local_community_feed_v2') {
      rpcReads++;
      if (!rpcStarted.isCompleted) rpcStarted.complete();
      if (rpcReply != null) return rpcReply!.future;
      return response([_row]);
    }
    if (request.url.path == '/rest/v1/card_prints') {
      identityReads++;
      if (!identityStarted.isCompleted) identityStarted.complete();
      if (identityReply != null) return identityReply!.future;
      return response([]);
    }
    throw StateError('Unexpected fixture request: ${request.url.path}');
  }

  Future<void> signIn({bool other = false}) async {
    await client.auth.signInWithPassword(
      email: other ? 'other@example.invalid' : 'viewer@example.invalid',
      password: 'fixture-only',
    );
  }
}

void main() {
  test(
    'Nearby retains its normal signed-in result and anonymous no-read guard',
    () async {
      final h = _Harness();
      addTearDown(h.client.dispose);
      final service = LocalCommunityFeedService(client: h.client);
      final anonymous = await service.fetchNearby();
      expect(anonymous.isAuthenticated, false);
      expect(anonymous.rows, isEmpty);
      expect(h.rpcReads, 0);
      await h.signIn();
      final page = await service.fetchNearby();
      expect(page.isAuthenticated, true);
      expect(page.rows.single.ownerSlug, 'public-collector');
      expect(page.rows.single.viewerWishlistMatch, true);
      expect(h.identityReads, 1);
    },
  );

  test(
    'sign-out during Nearby RPC discards rows before identity enrichment',
    () async {
      final response = Completer<http.Response>();
      final h = _Harness(rpcReply: response);
      addTearDown(h.client.dispose);
      await h.signIn();
      final pending = LocalCommunityFeedService(client: h.client).fetchNearby();
      await h.rpcStarted.future;
      await h.client.auth.signOut(scope: SignOutScope.local);
      response.complete(_Harness.response([_row]));
      final page = await pending;
      expect(page.isAuthenticated, false);
      expect(page.rows, isEmpty);
      expect(h.identityReads, 0);
    },
  );

  test(
    'another account during Nearby RPC cannot receive previous viewer rows',
    () async {
      final response = Completer<http.Response>();
      final h = _Harness(rpcReply: response);
      addTearDown(h.client.dispose);
      await h.signIn();
      final pending = LocalCommunityFeedService(client: h.client).fetchNearby();
      await h.rpcStarted.future;
      await h.signIn(other: true);
      response.complete(_Harness.response([_row]));
      final page = await pending;
      expect(h.client.auth.currentUser!.id, _other);
      expect(page.isAuthenticated, false);
      expect(page.rows, isEmpty);
      expect(h.identityReads, 0);
    },
  );

  test(
    'account change during identity enrichment discards the earlier feed',
    () async {
      final response = Completer<http.Response>();
      final h = _Harness(identityReply: response);
      addTearDown(h.client.dispose);
      await h.signIn();
      final pending = LocalCommunityFeedService(client: h.client).fetchNearby();
      await h.identityStarted.future;
      await h.signIn(other: true);
      response.complete(_Harness.response([]));
      final page = await pending;
      expect(page.isAuthenticated, false);
      expect(page.rows, isEmpty);
    },
  );
}

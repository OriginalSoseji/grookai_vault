import 'dart:convert';
import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/services/public/public_collector_service.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

const owner = '11111111-1111-4111-8111-111111111111';
const section = '22222222-2222-4222-8222-222222222222';
const other = '33333333-3333-4333-8333-333333333333';

class Fixture {
  Fixture() {
    client = SupabaseClient(
      'http://127.0.0.1:1',
      'local-only',
      authOptions: const AuthClientOptions(autoRefreshToken: false),
      httpClient: MockClient(handle),
    );
  }
  late SupabaseClient client;
  bool profilePublic = true, sharing = true;
  Map<String, dynamic> proof = {
    'id': section,
    'is_active': true,
    'is_public': true,
  };
  final requests = <http.Request>[];
  int projectionReads = 0, sectionReads = 0;
  Future<http.Response> handle(http.Request request) async {
    requests.add(request);
    Object body;
    switch (request.url.path) {
      case '/rest/v1/public_profiles':
        expect(request.url.queryParameters['slug'], 'eq.collector');
        body = {
          'user_id': owner,
          'public_profile_enabled': profilePublic,
          'vault_sharing_enabled': sharing,
        };
      case '/rest/v1/wall_sections':
        sectionReads++;
        expect(request.url.queryParameters['user_id'], 'eq.$owner');
        expect(request.url.queryParameters['is_active'], 'eq.true');
        expect(request.url.queryParameters['is_public'], 'eq.true');
        if (request.url.queryParameters['select']!.contains('name')) {
          body = [
            {
              'id': section,
              'name': 'Public',
              'position': 0,
              'is_active': true,
              'is_public': true,
            },
            {
              'id': other,
              'name': 'PRIVATE',
              'position': 1,
              'is_active': true,
              'is_public': false,
            },
            {
              'id': other,
              'name': 'INACTIVE',
              'position': 2,
              'is_active': false,
              'is_public': true,
            },
          ];
        } else {
          expect(request.url.queryParameters['id'], 'eq.$section');
          body = proof;
        }
      case '/rest/v1/v_section_cards_v1':
        projectionReads++;
        expect(request.url.queryParameters['owner_user_id'], 'eq.$owner');
        expect(request.url.queryParameters['owner_slug'], 'eq.collector');
        expect(request.url.queryParameters['section_id'], 'eq.$section');
        body = [
          {
            'section_id': section,
            'section_name': 'Public',
            'instance_id': other,
            'vault_item_id': other,
            'gv_vi_id': 'GVVI-LOCAL-PRIVATE-BOUNDARY',
            'card_print_id': other,
            'card_printing_id': section,
            'gv_id': 'GV-PK-FIXTURE-1',
            'name': 'Public card',
            'number': '1',
            'intent': 'showcase',
            'condition_label': 'NM',
            'is_graded': false,
            'display_image_url': 'https://example.invalid/card.jpg',
            'display_image_kind': 'exact',
            'image_display_mode': 'provider',
          },
        ];
      default:
        throw StateError('Unplanned request: ${request.url}');
    }
    return http.Response(
      jsonEncode(body),
      200,
      headers: {'content-type': 'application/json'},
      request: request,
    );
  }
}

void main() {
  test(
    'public rail honors explicit flags even for an overbroad table response',
    () async {
      final f = Fixture();
      addTearDown(f.client.dispose);
      final rows = await PublicCollectorService.loadPublicWallSectionsBySlug(
        client: f.client,
        slug: ' Collector ',
      );
      expect(rows.map((v) => v.name), ['Public']);
      expect(rows.single.itemCount, isNull);
      expect(
        f.requests.any((v) => v.url.path.endsWith('v_wall_sections_v1')),
        false,
      );
    },
  );
  test(
    'a populated public section never claims an unloaded zero count',
    () async {
      final f = Fixture();
      addTearDown(f.client.dispose);
      final summaries =
          await PublicCollectorService.loadPublicWallSectionsBySlug(
            client: f.client,
            slug: 'collector',
          );
      expect(f.projectionReads, 0);
      final cards = await PublicCollectorService.loadSectionCardsBySlug(
        client: f.client,
        slug: 'collector',
        sectionId: section,
      );
      expect(cards, hasLength(1));
      expect(summaries.single.itemCount, isNull);
      expect(f.projectionReads, 1);
      expect(
        f.requests.any((v) => v.url.path.endsWith('v_wall_sections_v1')),
        false,
      );
    },
  );
  for (final disabled in ['profile', 'sharing']) {
    test('$disabled disabled makes no section or projection request', () async {
      final f = Fixture();
      addTearDown(f.client.dispose);
      if (disabled == 'profile') {
        f.profilePublic = false;
      } else {
        f.sharing = false;
      }
      expect(
        await PublicCollectorService.loadPublicWallSectionsBySlug(
          client: f.client,
          slug: 'collector',
        ),
        isEmpty,
      );
      expect(
        await PublicCollectorService.loadSectionCardsBySlug(
          client: f.client,
          slug: 'collector',
          sectionId: section,
        ),
        isEmpty,
      );
      expect(f.sectionReads, 0);
      expect(f.projectionReads, 0);
    });
  }
  for (final state in ['private', 'inactive', 'other section']) {
    test('$state proof cannot reach the public card projection', () async {
      final f = Fixture();
      addTearDown(f.client.dispose);
      if (state == 'private') f.proof['is_public'] = false;
      if (state == 'inactive') f.proof['is_active'] = false;
      if (state == 'other section') f.proof['id'] = other;
      expect(
        await PublicCollectorService.loadSectionCardsBySlug(
          client: f.client,
          slug: 'collector',
          sectionId: section,
        ),
        isEmpty,
      );
      expect(f.sectionReads, 1);
      expect(f.projectionReads, 0);
    });
  }
  test(
    'public proof retains a real mapped card and exact-copy identity',
    () async {
      final f = Fixture();
      addTearDown(f.client.dispose);
      final rows = await PublicCollectorService.loadSectionCardsBySlug(
        client: f.client,
        slug: 'collector',
        sectionId: section,
      );
      expect(rows.single.name, 'Public card');
      expect(rows.single.gvId, 'GV-PK-FIXTURE-1');
      expect(rows.single.gvviId, 'GVVI-LOCAL-PRIVATE-BOUNDARY');
      expect(f.projectionReads, 1);
      expect(f.requests.any((v) => v.url.path.contains('/rpc/')), false);
    },
  );
}

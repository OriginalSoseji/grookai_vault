import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:grookai_vault/controllers/binders/binder_controllers.dart';
import 'package:grookai_vault/models/binders/binder_models.dart';
import 'package:grookai_vault/services/binders/binder_repository.dart';
import 'package:grookai_vault/services/binders/binder_private_cache.dart';
import 'package:shared_preferences/shared_preferences.dart';

BinderLibraryPage library(String id, {bool more = false}) => BinderLibraryPage(
  binders: [
    BinderSummary.fromJson({
      'id': id,
      'public_id': id,
      'title': id,
      'viewer_role': 'owner',
      'target_kind': 'species',
      'read_access': 'private',
    }),
  ],
  nextCursor: more
      ? BinderCursor(updatedAt: DateTime.utc(2026, 12, 1), id: 'cursor')
      : null,
  hasMore: more,
);

class DeferredRepository implements BinderRepository {
  @override
  String? currentUserId = 'account-a';
  final requests = <Completer<BinderLibraryPage>>[];
  @override
  Future<BinderLibraryPage> loadLibrary({
    BinderCursor? cursor,
    int limit = 20,
  }) {
    final request = Completer<BinderLibraryPage>();
    requests.add(request);
    return request.future;
  }

  @override
  Future<BinderPage<BinderInvitation>> loadInvitationInbox({
    BinderCursor? cursor,
    int limit = 50,
  }) async => const BinderPage(items: <BinderInvitation>[]);
  @override
  Future<BinderPage<BinderSuspendedAccess>> loadSuspendedBinders({
    BinderCursor? cursor,
    int limit = 20,
  }) async => const BinderPage(items: <BinderSuspendedAccess>[]);
  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

class DeferredDetailRepository extends DeferredRepository {
  final detailRequest = Completer<BinderDetail>();
  @override
  Future<BinderDetail> loadDetail(String publicId) => detailRequest.future;
  @override
  Future<BinderChecklistPage> loadChecklist({
    required String publicId,
    BinderChecklistFilter filter = BinderChecklistFilter.all,
    BinderCursor? cursor,
    int limit = 50,
  }) async => const BinderChecklistPage(items: <BinderChecklistItem>[]);
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  setUp(() => SharedPreferences.setMockInitialValues({}));

  test(
    'authentication failure clears a previously loaded private library and cache',
    () async {
      final repository = DeferredRepository();
      final controller = BinderLibraryController(repository: repository);
      final initial = controller.load(refresh: true);
      repository.requests[0].complete(library('private'));
      await initial;
      final refresh = controller.load(refresh: true);
      repository.requests[1].completeError(
        const BinderException(
          BinderFailureKind.authentication,
          'Session expired.',
        ),
      );
      await refresh;
      expect(controller.page.binders, isEmpty);
      expect(controller.status, BinderLoadStatus.failed);
      final prefs = await SharedPreferences.getInstance();
      expect(
        prefs.getKeys().where((key) => key.startsWith('binder_cache_library_')),
        isEmpty,
      );
      controller.dispose();
    },
  );

  test(
    'a cache write queued before sign-out cannot outlive the sign-out purge',
    () async {
      final write = BinderPrivateCache.writeLibrary(
        'account-a',
        library('private'),
      );
      final purge = BinderPrivateCache.purgeCurrent();
      await Future.wait([write, purge]);
      final prefs = await SharedPreferences.getInstance();
      expect(
        prefs.getKeys().where((key) => key.startsWith('binder_cache_')),
        isEmpty,
      );
    },
  );

  test(
    'a stale queued cache write cannot evict the new account cache',
    () async {
      await BinderPrivateCache.writeLibrary('account-b', library('account-b'));
      await BinderPrivateCache.writeLibrary(
        'account-a',
        library('account-a'),
        isCurrent: () => false,
      );
      expect(
        (await BinderPrivateCache.readLibrary(
          'account-b',
        ))?.binders.single.publicId,
        'account-b',
      );
    },
  );

  for (final dispose in [false, true]) {
    test(
      'private detail arriving after ${dispose ? "disposal" : "account switch"} is discarded',
      () async {
        final repository = DeferredDetailRepository();
        final controller = BinderDetailController(
          publicId: 'private',
          repository: repository,
        );
        final pending = controller.load();
        if (dispose) {
          controller.dispose();
        } else {
          repository.currentUserId = 'account-b';
        }
        repository.detailRequest.complete(
          BinderDetail(
            summary: library('account-a-private').binders.single,
            permissions: const BinderPermissions(),
          ),
        );
        await expectLater(pending, completes);
        expect(controller.detail, isNull);
        if (!dispose) controller.dispose();
      },
    );
  }

  test(
    'a dashboard response arriving after sign-out cannot restore private content or cache',
    () async {
      final repository = DeferredRepository();
      final controller = BinderLibraryController(repository: repository);
      final pending = controller.load(refresh: true);
      repository.currentUserId = null;
      repository.requests.single.complete(library('private-account-a'));
      await pending;
      expect(controller.page.binders, isEmpty);
      final prefs = await SharedPreferences.getInstance();
      expect(
        prefs.getKeys().where((key) => key.startsWith('binder_cache_library_')),
        isEmpty,
      );
      controller.dispose();
    },
  );

  test(
    'an older dashboard response cannot overwrite a newer refresh',
    () async {
      final repository = DeferredRepository();
      final controller = BinderLibraryController(repository: repository);
      final first = controller.load(refresh: true);
      final second = controller.load(refresh: true);
      repository.requests[1].complete(library('newer'));
      await second;
      repository.requests[0].complete(library('older'));
      await first;
      expect(controller.page.binders.single.publicId, 'newer');
      controller.dispose();
    },
  );

  test('old-account pagination cannot merge into a switched account', () async {
    final repository = DeferredRepository();
    final controller = BinderLibraryController(repository: repository);
    final initial = controller.load(refresh: true);
    repository.requests[0].complete(library('account-a', more: true));
    await initial;
    final more = controller.loadMore();
    repository.currentUserId = 'account-b';
    final changed = controller.load(refresh: true);
    repository.requests[2].complete(library('account-b'));
    await changed;
    repository.requests[1].complete(library('old-account-a-next-page'));
    await more;
    expect(controller.page.binders.map((item) => item.publicId), ['account-b']);
    controller.dispose();
  });

  test(
    'disposing during dashboard loading drops the response without notifying or caching',
    () async {
      final repository = DeferredRepository();
      final controller = BinderLibraryController(repository: repository);
      final pending = controller.load(refresh: true);
      controller.dispose();
      repository.requests.single.complete(library('disposed-private-response'));
      await expectLater(pending, completes);
      final prefs = await SharedPreferences.getInstance();
      expect(
        prefs.getKeys().where((key) => key.startsWith('binder_cache_library_')),
        isEmpty,
      );
    },
  );
}

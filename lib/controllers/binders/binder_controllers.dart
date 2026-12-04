import 'package:flutter/foundation.dart';

import '../../models/binders/binder_models.dart';
import '../../services/binders/binder_private_cache.dart';
import '../../services/binders/binder_repository.dart';

enum BinderLoadStatus { initial, loading, ready, failed }

class BinderLibraryController extends ChangeNotifier {
  BinderLibraryController({required this.repository})
    : _pageUserId = repository.currentUserId;

  final BinderRepository repository;

  BinderLoadStatus status = BinderLoadStatus.initial;
  BinderLibraryPage page = const BinderLibraryPage(binders: <BinderSummary>[]);
  BinderException? error;
  bool isStale = false;
  bool loadingMore = false;
  bool loadingMoreInvitations = false;
  bool loadingMoreSuspended = false;
  bool _disposed = false;
  int _loadGeneration = 0;
  String? _pageUserId;

  void _synchronizeAccount() {
    final current = repository.currentUserId;
    if (_pageUserId == current) return;
    _pageUserId = current;
    _loadGeneration++;
    page = const BinderLibraryPage(binders: <BinderSummary>[]);
    status = BinderLoadStatus.initial;
    error = null;
    isStale = false;
    loadingMore = false;
    loadingMoreInvitations = false;
    loadingMoreSuspended = false;
  }

  bool _isCurrent(String? userId, int generation) =>
      !_disposed &&
      repository.currentUserId == userId &&
      _pageUserId == userId &&
      _loadGeneration == generation;

  bool _acceptResult(String? userId, int generation) {
    if (_disposed) return false;
    if (_pageUserId != repository.currentUserId) {
      _synchronizeAccount();
      notifyListeners();
    }
    return _isCurrent(userId, generation);
  }

  @override
  void dispose() {
    _disposed = true;
    _loadGeneration++;
    super.dispose();
  }

  bool get hasSafeContent => page.binders.isNotEmpty;

  Future<void> load({bool refresh = false}) async {
    if (_disposed) return;
    _synchronizeAccount();
    final userId = repository.currentUserId;
    final generation = ++_loadGeneration;
    loadingMore = false;
    loadingMoreInvitations = false;
    loadingMoreSuspended = false;
    if (userId == null) {
      status = BinderLoadStatus.failed;
      error = const BinderException(
        BinderFailureKind.authentication,
        'Sign in to view Binders.',
      );
      notifyListeners();
      return;
    }

    if (!refresh && status == BinderLoadStatus.initial) {
      final cached = await BinderPrivateCache.readLibrary(
        userId,
        isCurrent: () => _isCurrent(userId, generation),
      );
      if (!_acceptResult(userId, generation)) return;
      if (cached != null) {
        page = cached;
        isStale = true;
        status = BinderLoadStatus.ready;
        notifyListeners();
      }
    }
    if (!hasSafeContent) {
      status = BinderLoadStatus.loading;
      notifyListeners();
    }

    try {
      Future<BinderPage<BinderInvitation>?> invitationPageSafe() async {
        try {
          return await repository.loadInvitationInbox();
        } on BinderException {
          // Dashboard invitations remain a safe, bounded fallback.
          return null;
        }
      }

      Future<BinderPage<BinderSuspendedAccess>?> suspendedPageSafe() async {
        try {
          return await repository.loadSuspendedBinders();
        } on BinderException {
          // A failed action-only surface must not hide authorized Binders.
          return null;
        }
      }

      final results = await Future.wait<Object?>([
        repository.loadLibrary(),
        invitationPageSafe(),
        suspendedPageSafe(),
      ]);
      if (!_acceptResult(userId, generation)) return;
      final dashboard = results[0] as BinderLibraryPage;
      final invitationPage = results[1] as BinderPage<BinderInvitation>?;
      final suspendedPage = results[2] as BinderPage<BinderSuspendedAccess>?;
      page = BinderLibraryPage(
        binders: dashboard.binders,
        invitations: invitationPage?.items ?? dashboard.invitations,
        suspendedBinders: suspendedPage?.items ?? dashboard.suspendedBinders,
        legacyCandidates: dashboard.legacyCandidates,
        nextCursor: dashboard.nextCursor,
        invitationNextCursor: invitationPage?.nextCursor,
        suspendedNextCursor: suspendedPage?.nextCursor,
        hasMore: dashboard.hasMore,
        invitationsHaveMore: invitationPage?.hasMore ?? false,
        suspendedHaveMore: suspendedPage?.hasMore ?? false,
        loadedAt: dashboard.loadedAt,
      );
      status = BinderLoadStatus.ready;
      isStale = false;
      error = null;
      await BinderPrivateCache.writeLibrary(
        userId,
        page,
        isCurrent: () => _isCurrent(userId, generation),
      );
    } on BinderException catch (failure) {
      if (!_acceptResult(userId, generation)) return;
      error = failure;
      if (failure.kind == BinderFailureKind.noAccess ||
          failure.kind == BinderFailureKind.revoked ||
          failure.kind == BinderFailureKind.authentication) {
        await BinderPrivateCache.purgeUser(userId);
        if (!_acceptResult(userId, generation)) return;
        page = const BinderLibraryPage(binders: <BinderSummary>[]);
      }
      isStale = hasSafeContent;
      status = hasSafeContent
          ? BinderLoadStatus.ready
          : BinderLoadStatus.failed;
    } finally {
      if (_acceptResult(userId, generation)) notifyListeners();
    }
  }

  Future<void> loadMore() async {
    if (_disposed) return;
    _synchronizeAccount();
    final userId = repository.currentUserId;
    final generation = _loadGeneration;
    if (userId == null) return;
    final cursor = page.nextCursor;
    if (cursor == null || loadingMore) return;
    loadingMore = true;
    notifyListeners();
    try {
      final next = await repository.loadLibrary(cursor: cursor);
      if (!_acceptResult(userId, generation)) return;
      final byId = <String, BinderSummary>{
        for (final binder in page.binders) binder.id: binder,
        for (final binder in next.binders) binder.id: binder,
      };
      page = BinderLibraryPage(
        binders: byId.values.toList(growable: false),
        // Invitations have their own independently paginated lane. Every
        // dashboard page repeats only its bounded fallback inbox, so replacing
        // this list here would discard invitation pages already loaded.
        invitations: page.invitations,
        suspendedBinders: page.suspendedBinders,
        legacyCandidates: next.legacyCandidates.isEmpty
            ? page.legacyCandidates
            : next.legacyCandidates,
        nextCursor: next.nextCursor,
        invitationNextCursor: page.invitationNextCursor,
        suspendedNextCursor: page.suspendedNextCursor,
        hasMore: next.hasMore,
        invitationsHaveMore: page.invitationsHaveMore,
        suspendedHaveMore: page.suspendedHaveMore,
        loadedAt: next.loadedAt,
      );
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(userId, generation)) return;
      error = failure;
    } finally {
      if (_acceptResult(userId, generation)) {
        loadingMore = false;
        notifyListeners();
      }
    }
  }

  Future<void> loadMoreInvitations() async {
    if (_disposed) return;
    _synchronizeAccount();
    final userId = repository.currentUserId;
    final generation = _loadGeneration;
    if (userId == null) return;
    final cursor = page.invitationNextCursor;
    if (cursor == null || loadingMoreInvitations) return;
    loadingMoreInvitations = true;
    notifyListeners();
    try {
      final next = await repository.loadInvitationInbox(cursor: cursor);
      if (!_acceptResult(userId, generation)) return;
      final byId = <String, BinderInvitation>{
        for (final item in page.invitations) item.id: item,
        for (final item in next.items) item.id: item,
      };
      page = BinderLibraryPage(
        binders: page.binders,
        invitations: byId.values.toList(growable: false),
        suspendedBinders: page.suspendedBinders,
        legacyCandidates: page.legacyCandidates,
        nextCursor: page.nextCursor,
        invitationNextCursor: next.nextCursor,
        suspendedNextCursor: page.suspendedNextCursor,
        hasMore: page.hasMore,
        invitationsHaveMore: next.hasMore,
        suspendedHaveMore: page.suspendedHaveMore,
        loadedAt: page.loadedAt,
      );
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(userId, generation)) return;
      error = failure;
    } finally {
      if (_acceptResult(userId, generation)) {
        loadingMoreInvitations = false;
        notifyListeners();
      }
    }
  }

  Future<void> loadMoreSuspended() async {
    if (_disposed) return;
    _synchronizeAccount();
    final userId = repository.currentUserId;
    final generation = _loadGeneration;
    if (userId == null) return;
    final cursor = page.suspendedNextCursor;
    if (cursor == null || loadingMoreSuspended) return;
    loadingMoreSuspended = true;
    notifyListeners();
    try {
      final next = await repository.loadSuspendedBinders(cursor: cursor);
      if (!_acceptResult(userId, generation)) return;
      final byId = <String, BinderSuspendedAccess>{
        for (final item in page.suspendedBinders) item.publicId: item,
        for (final item in next.items) item.publicId: item,
      };
      page = BinderLibraryPage(
        binders: page.binders,
        invitations: page.invitations,
        suspendedBinders: byId.values.toList(growable: false),
        legacyCandidates: page.legacyCandidates,
        nextCursor: page.nextCursor,
        invitationNextCursor: page.invitationNextCursor,
        suspendedNextCursor: next.nextCursor,
        hasMore: page.hasMore,
        invitationsHaveMore: page.invitationsHaveMore,
        suspendedHaveMore: next.hasMore,
        loadedAt: page.loadedAt,
      );
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(userId, generation)) return;
      error = failure;
    } finally {
      if (_acceptResult(userId, generation)) {
        loadingMoreSuspended = false;
        notifyListeners();
      }
    }
  }
}

class BinderDetailController extends ChangeNotifier {
  BinderDetailController({
    required this.publicId,
    required this.repository,
    this.external = false,
  }) : _actor = repository.currentUserId;

  final String publicId;
  final BinderRepository repository;
  final bool external;

  BinderLoadStatus status = BinderLoadStatus.initial;
  BinderDetail? detail;
  BinderChecklistPage checklist = const BinderChecklistPage(
    items: <BinderChecklistItem>[],
  );
  BinderPage<BinderActivityEvent> activity = const BinderPage(
    items: <BinderActivityEvent>[],
  );
  BinderPage<BinderMember> members = const BinderPage(items: <BinderMember>[]);
  BinderException? error;
  BinderChecklistFilter checklistFilter = BinderChecklistFilter.all;
  bool activityLoaded = false;
  bool membersLoaded = false;
  bool mutationBusy = false;
  bool loadingMoreActivity = false;
  bool loadingMoreMembers = false;
  bool _realtimeRefreshBusy = false;
  final String? _actor;
  bool _disposed = false;
  bool _accountInvalidated = false;
  int _loadGeneration = 0;
  int _checklistGeneration = 0;

  void _clearPrivateContent(BinderException failure) {
    _loadGeneration++;
    _checklistGeneration++;
    detail = null;
    checklist = const BinderChecklistPage(items: <BinderChecklistItem>[]);
    activity = const BinderPage(items: <BinderActivityEvent>[]);
    members = const BinderPage(items: <BinderMember>[]);
    activityLoaded = false;
    membersLoaded = false;
    loadingMoreActivity = false;
    loadingMoreMembers = false;
    mutationBusy = false;
    status = BinderLoadStatus.failed;
    error = failure;
    notifyListeners();
  }

  bool _acceptResult(int generation) {
    if (_disposed) return false;
    if (!external && repository.currentUserId != _actor) {
      if (!_accountInvalidated) {
        _accountInvalidated = true;
        _clearPrivateContent(
          const BinderException(
            BinderFailureKind.authentication,
            'Sign in again to view this Binder.',
          ),
        );
      }
      return false;
    }
    return !_accountInvalidated && generation == _loadGeneration;
  }

  void _recordFailure(BinderException failure) {
    if (failure.kind == BinderFailureKind.noAccess ||
        failure.kind == BinderFailureKind.revoked ||
        failure.kind == BinderFailureKind.authentication) {
      _clearPrivateContent(failure);
    } else {
      error = failure;
    }
  }

  @override
  void dispose() {
    _disposed = true;
    _loadGeneration++;
    super.dispose();
  }

  Future<void> load({bool preserveContent = false}) async {
    if (!_acceptResult(_loadGeneration)) return;
    final generation = ++_loadGeneration;
    final checklistGeneration = ++_checklistGeneration;
    loadingMoreActivity = false;
    loadingMoreMembers = false;
    if (!preserveContent || detail == null) {
      status = BinderLoadStatus.loading;
      notifyListeners();
    }
    try {
      if (external) {
        final response = await repository.loadPublicDetail(publicId);
        if (!_acceptResult(generation)) return;
        detail = response;
        checklist = detail!.externalChecklist;
      } else {
        final results = await Future.wait<Object>([
          repository.loadDetail(publicId),
          repository.loadChecklist(publicId: publicId, filter: checklistFilter),
        ]);
        if (!_acceptResult(generation)) return;
        detail = results[0] as BinderDetail;
        if (checklistGeneration == _checklistGeneration) {
          checklist = results[1] as BinderChecklistPage;
        }
      }
      status = BinderLoadStatus.ready;
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(generation)) return;
      _recordFailure(failure);
      if (detail == null || failure.kind == BinderFailureKind.noAccess) {
        status = BinderLoadStatus.failed;
        if (failure.kind == BinderFailureKind.noAccess) {
          detail = null;
          checklist = const BinderChecklistPage(items: <BinderChecklistItem>[]);
        }
      } else {
        status = BinderLoadStatus.ready;
      }
    } finally {
      if (_acceptResult(generation)) notifyListeners();
    }
  }

  Future<void> setChecklistFilter(BinderChecklistFilter filter) async {
    final generation = _loadGeneration;
    if (!_acceptResult(generation)) return;
    if (external) return;
    if (filter == checklistFilter) return;
    checklistFilter = filter;
    final checklistGeneration = ++_checklistGeneration;
    notifyListeners();
    try {
      final response = await repository.loadChecklist(
        publicId: publicId,
        filter: filter,
      );
      if (!_acceptResult(generation) ||
          checklistGeneration != _checklistGeneration) {
        return;
      }
      checklist = response;
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(generation) ||
          checklistGeneration != _checklistGeneration) {
        return;
      }
      _recordFailure(failure);
    } finally {
      if (_acceptResult(generation)) notifyListeners();
    }
  }

  Future<void> loadMoreChecklist() async {
    final generation = _loadGeneration;
    final checklistGeneration = _checklistGeneration;
    if (!_acceptResult(generation)) return;
    if (external) return;
    final cursor = checklist.nextCursor;
    if (cursor == null) return;
    try {
      final next = await repository.loadChecklist(
        publicId: publicId,
        filter: checklistFilter,
        cursor: cursor,
      );
      if (!_acceptResult(generation) ||
          checklistGeneration != _checklistGeneration) {
        return;
      }
      checklist = BinderChecklistPage(
        items: <BinderChecklistItem>[...checklist.items, ...next.items],
        nextCursor: next.nextCursor,
        hasMore: next.hasMore,
        memberCompletedSlots:
            next.memberCompletedSlots ?? checklist.memberCompletedSlots,
        externalCompletedSlots:
            next.externalCompletedSlots ?? checklist.externalCompletedSlots,
      );
    } on BinderException catch (failure) {
      if (!_acceptResult(generation) ||
          checklistGeneration != _checklistGeneration) {
        return;
      }
      _recordFailure(failure);
    } finally {
      if (_acceptResult(generation)) notifyListeners();
    }
  }

  Future<void> loadActivity({bool refresh = false}) async {
    final generation = _loadGeneration;
    if (!_acceptResult(generation)) return;
    if (external) return;
    if (activityLoaded && !refresh) return;
    try {
      final response = await repository.loadActivity(publicId: publicId);
      if (!_acceptResult(generation)) return;
      activity = response;
      activityLoaded = true;
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(generation)) return;
      _recordFailure(failure);
    } finally {
      if (_acceptResult(generation)) notifyListeners();
    }
  }

  Future<void> loadMembers({bool refresh = false}) async {
    final generation = _loadGeneration;
    if (!_acceptResult(generation)) return;
    if (external) return;
    if (membersLoaded && !refresh) return;
    try {
      final response = await repository.loadMembers(publicId: publicId);
      if (!_acceptResult(generation)) return;
      members = response;
      membersLoaded = true;
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(generation)) return;
      _recordFailure(failure);
    } finally {
      if (_acceptResult(generation)) notifyListeners();
    }
  }

  Future<void> loadMoreActivity() async {
    final generation = _loadGeneration;
    if (!_acceptResult(generation)) return;
    final cursor = activity.nextCursor;
    if (external || cursor == null || loadingMoreActivity) return;
    loadingMoreActivity = true;
    notifyListeners();
    try {
      final next = await repository.loadActivity(
        publicId: publicId,
        cursor: cursor,
      );
      if (!_acceptResult(generation)) return;
      final ids = activity.items.map((item) => item.id).toSet();
      activity = BinderPage<BinderActivityEvent>(
        items: <BinderActivityEvent>[
          ...activity.items,
          ...next.items.where((item) => ids.add(item.id)),
        ],
        nextCursor: next.nextCursor,
        hasMore: next.hasMore,
      );
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(generation)) return;
      _recordFailure(failure);
    } finally {
      if (_acceptResult(generation)) {
        loadingMoreActivity = false;
        notifyListeners();
      }
    }
  }

  Future<void> loadMoreMembers() async {
    final generation = _loadGeneration;
    if (!_acceptResult(generation)) return;
    final cursor = members.nextCursor;
    if (external || cursor == null || loadingMoreMembers) return;
    loadingMoreMembers = true;
    notifyListeners();
    try {
      final next = await repository.loadMembers(
        publicId: publicId,
        cursor: cursor,
      );
      if (!_acceptResult(generation)) return;
      final ids = members.items.map((item) => item.membershipId).toSet();
      members = BinderPage<BinderMember>(
        items: <BinderMember>[
          ...members.items,
          ...next.items.where((item) => ids.add(item.membershipId)),
        ],
        nextCursor: next.nextCursor,
        hasMore: next.hasMore,
      );
      error = null;
    } on BinderException catch (failure) {
      if (!_acceptResult(generation)) return;
      _recordFailure(failure);
    } finally {
      if (_acceptResult(generation)) {
        loadingMoreMembers = false;
        notifyListeners();
      }
    }
  }

  /// Guarded refresh target for sanitized Binder Realtime signals.
  ///
  /// Returns false when access disappeared so the subscription can stop.
  Future<bool> refreshFromSignal() async {
    if (!_acceptResult(_loadGeneration)) return false;
    if (external || _realtimeRefreshBusy) return detail != null;
    _realtimeRefreshBusy = true;
    try {
      await load(preserveContent: true);
      if (detail == null ||
          status == BinderLoadStatus.failed ||
          error?.kind == BinderFailureKind.noAccess) {
        return false;
      }
      if (activityLoaded) await loadActivity(refresh: true);
      if (membersLoaded) await loadMembers(refresh: true);
      return detail != null;
    } finally {
      _realtimeRefreshBusy = false;
    }
  }

  Future<bool> mutate(Future<void> Function() action) async {
    if (!_acceptResult(_loadGeneration)) return false;
    final generation = _loadGeneration;
    if (mutationBusy) return false;
    mutationBusy = true;
    notifyListeners();
    try {
      await action();
      if (!_acceptResult(generation)) return false;
      error = null;
      await load(preserveContent: true);
      return true;
    } on BinderException catch (failure) {
      if (!_acceptResult(generation)) return false;
      _recordFailure(failure);
      return false;
    } finally {
      if (_acceptResult(_loadGeneration)) {
        mutationBusy = false;
        notifyListeners();
      }
    }
  }
}

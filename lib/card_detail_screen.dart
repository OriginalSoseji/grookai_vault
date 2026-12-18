import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:share_plus/share_plus.dart';
import 'package:supabase_flutter/supabase_flutter.dart';
import 'package:url_launcher/url_launcher.dart';

import 'models/grookai_memory_card.dart';
import 'models/grookai_sale_listing.dart';
import 'models/ownership_state.dart';
import 'screens/auth/sign_in_continuation_screen.dart';
import 'screens/compare/compare_screen.dart';
import 'screens/gvvi/public_gvvi_screen.dart';
import 'screens/grookai_objects/for_sale_terms_screen.dart';
import 'screens/grookai_objects/memory_card_capture_screen.dart';
import 'screens/network/network_inbox_screen.dart';
import 'screens/sets/public_set_detail_screen.dart';
import 'screens/vault/vault_manage_card_screen.dart';
import 'services/identity/display_identity.dart';
import 'services/identity/canon_image_url_service.dart';
import 'services/identity/catalog_artwork_resolution.dart';
import 'services/identity/image_presentation.dart';
import 'services/identity/printing_image_presentation.dart';
import 'services/identity/variant_origin_public_copy.dart';
import 'services/navigation/grookai_web_route_service.dart';
import 'services/pricing/ebay_sold_search_uri.dart';
import 'widgets/pricing/ebay_listing_links.dart';
import 'widgets/pricing/card_marketplace_sheet.dart';
import 'widgets/cards/card_comments_sheet.dart';
import 'widgets/cards/card_printing_picker.dart';
import 'widgets/cards/pokemon_playable_badge.dart';
import 'widgets/vault/vault_add_review_sheet.dart';
import 'services/pricing/card_personal_sales_service.dart';
import 'services/sales/sales_card_reference.dart';
import 'services/navigation/copy_detail_navigation_policy.dart';
import 'services/navigation/pending_personal_card_action.dart';
import 'services/network/card_engagement_service.dart';
import 'services/network/card_journey_service.dart';
import 'services/notifications/grookai_push_notification_service.dart';
import 'services/onboarding/onboarding_ladder_service.dart';
import 'services/public/card_surface_pricing_service.dart';
import 'services/public/compare_service.dart';
import 'services/public/public_card_printing_options_service.dart';
import 'services/public/jungle_edition_resolution_service.dart';
import 'services/vault/collector_memory_service.dart';
import 'services/vault/vault_gvvi_service.dart';
import 'services/vault/ownership_resolver_adapter.dart';
import 'theme/gv_tokens.dart';
import 'utils/display_image_contract.dart';
import 'widgets/card_surface_artwork.dart';
import 'widgets/jungle_edition_choice_sheet.dart';
import 'widgets/contact_owner_button.dart';
import 'widgets/ownership/ownership_signal.dart';
import 'widgets/pricing/card_market_history_sheet.dart';

class CardDetailScreen extends StatefulWidget {
  final String cardPrintId;
  final String? gvId;
  final String? name;
  final String? setName;
  final String? setCode;
  final String? number;
  final String? rarity;
  final String? imageUrl;
  final String? fallbackImageUrl;
  final int? quantity;
  final String? condition;
  final String? contactVaultItemInstanceId;
  final String? contactVaultItemId;
  final String? contactOwnerDisplayName;
  final String? contactOwnerUserId;
  final String? contactIntent;
  final String? exactCopyGvviId;
  final String? exactCopyOwnerUserId;
  final String? entrySurface;
  final String? selectedPrintingGvId;
  final String? selectedFinishLabel;
  final bool openedFromCopyDetail;
  final PendingPersonalCardActionRequest? initialPersonalAction;

  const CardDetailScreen({
    super.key,
    required this.cardPrintId,
    this.gvId,
    this.name,
    this.setName,
    this.setCode,
    this.number,
    this.rarity,
    this.imageUrl,
    this.fallbackImageUrl,
    this.quantity,
    this.condition,
    this.contactVaultItemInstanceId,
    this.contactVaultItemId,
    this.contactOwnerDisplayName,
    this.contactOwnerUserId,
    this.contactIntent,
    this.exactCopyGvviId,
    this.exactCopyOwnerUserId,
    this.entrySurface,
    this.selectedPrintingGvId,
    this.selectedFinishLabel,
    this.openedFromCopyDetail = false,
    this.initialPersonalAction,
  });

  @override
  State<CardDetailScreen> createState() => _CardDetailScreenState();
}

class _CardDetailPrintingOption {
  const _CardDetailPrintingOption({
    required this.id,
    required this.finishName,
    required this.sortOrder,
    required this.imageFields,
    this.printingGvId,
    this.finishKey,
  });

  final String id;
  final String finishName;
  final int sortOrder;
  final Map<String, dynamic> imageFields;
  final String? printingGvId;
  final String? finishKey;
}

class _CardImageFace {
  const _CardImageFace({
    required this.index,
    required this.role,
    required this.imageUrl,
  });

  final int index;
  final String role;
  final String imageUrl;

  String get label {
    if (role == 'front') return 'Front';
    if (role == 'back') return 'Back';
    return 'Face ${index + 1}';
  }
}

enum _CardDetailTab { overview, collection, activity }

class _CardDetailScreenState extends State<CardDetailScreen> {
  final _marketAnchor = GlobalKey();
  static const double _sectionSpacing = 10;
  final supabase = Supabase.instance.client;
  final _ownershipAdapter = OwnershipResolverAdapter.instance;

  Map<String, dynamic>? _cardContextData;
  Map<String, dynamic>? _priceData;
  List<Map<String, dynamic>> _relatedVersions = const [];
  List<_CardDetailPrintingOption> _printingOptions =
      const <_CardDetailPrintingOption>[];
  List<_CardImageFace> _imageFaces = const <_CardImageFace>[];
  int _selectedImageFaceIndex = 0;
  String? _selectedCardPrintingId;
  bool _printingSelectionTouched = false;
  bool _printingOptionsLoading = true;
  int _cardContextRequestVersion = 0;
  bool _priceLoading = false;
  int _pricingRequestVersion = 0;
  String? _priceError;
  OwnershipState? _ownershipState;
  bool _ownershipLoading = false;
  String? _managedVaultItemId;
  int? _managedOwnedCount;
  bool _canOpenPublicPage = false;
  bool _addingToVault = false;
  bool _wantLoading = false;
  bool _didRecordOpenDetail = false;
  Map<String, OwnershipState> _relatedVersionOwnershipByCardPrintId =
      <String, OwnershipState>{};
  CardWantState _wantState = const CardWantState();
  late final CardJourneyService _journeyService = CardJourneyService(
    client: supabase,
  );
  CardJourneyOverview? _journeyOverview;
  bool _journeyLoading = false;
  String? _journeyError;
  _CardDetailTab _selectedTab = _CardDetailTab.overview;

  @override
  void initState() {
    super.initState();
    _loadCardContext();
    _loadPricing();
    _loadActionContext();
    _loadOwnershipState();
    _loadWantState();
    if (kCardJourneysEnabled) {
      unawaited(_loadJourneyOverview());
    }
    unawaited(_recordOpenDetailEvent());
    if (widget.initialPersonalAction != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        unawaited(_resumePersonalAction(widget.initialPersonalAction!));
      });
    }
  }

  Future<void> _resumePersonalAction(
    PendingPersonalCardActionRequest request,
  ) async {
    if (!mounted || supabase.auth.currentUser == null) {
      PendingPersonalCardActionCoordinator.complete(request.id);
      return;
    }
    try {
      switch (request.kind) {
        case PendingPersonalCardActionKind.addToVault:
          await _addToVault();
          return;
        case PendingPersonalCardActionKind.want:
          await _loadWantState();
          if (mounted && !_wantState.want) {
            await _toggleWant();
          }
          return;
      }
    } finally {
      PendingPersonalCardActionCoordinator.complete(request.id);
      if (supabase.auth.currentUser != null) {
        WidgetsBinding.instance.addPostFrameCallback((_) {
          if (supabase.auth.currentUser != null) {
            unawaited(
              GrookaiPushNotificationService.instance.registerForCurrentUser(
                reason: 'pending_personal_action_complete',
              ),
            );
          }
        });
      }
    }
  }

  Future<void> _loadJourneyOverview() async {
    if (supabase.auth.currentUser == null) {
      return;
    }

    setState(() {
      _journeyLoading = true;
      _journeyError = null;
    });

    try {
      final overview = await _journeyService.fetchOverview(widget.cardPrintId);
      if (!mounted) {
        return;
      }
      setState(() {
        _journeyOverview = overview;
      });
    } catch (_) {
      if (!mounted) {
        return;
      }
      setState(() {
        _journeyError = 'Card journey unavailable.';
      });
    } finally {
      if (mounted) {
        setState(() {
          _journeyLoading = false;
        });
      }
    }
  }

  Future<void> _loadOwnershipState({bool refresh = false}) async {
    setState(() {
      _ownershipLoading = true;
    });

    try {
      final state = refresh
          ? await _ownershipAdapter.refresh(widget.cardPrintId)
          : await _ownershipAdapter.get(widget.cardPrintId);
      if (!mounted) {
        return;
      }

      setState(() {
        _ownershipState = state;
        _ownershipLoading = false;
        if (_cleanText(_managedVaultItemId).isEmpty &&
            _cleanText(state.primaryVaultItemId).isNotEmpty) {
          _managedVaultItemId = state.primaryVaultItemId;
        }
        if ((_managedOwnedCount ?? 0) <= 0 && state.ownedCount > 0) {
          _managedOwnedCount = state.ownedCount;
        }
      });
    } catch (_) {
      if (!mounted) {
        return;
      }
      setState(() {
        _ownershipLoading = false;
      });
    }
  }

  Future<void> _loadWantState() async {
    try {
      final wantState = await CardEngagementService.loadWantState(
        client: supabase,
        cardPrintId: widget.cardPrintId,
      );
      if (!mounted) {
        return;
      }
      setState(() {
        _wantState = wantState;
      });
    } catch (_) {}
  }

  Future<void> _recordOpenDetailEvent() async {
    if (_didRecordOpenDetail) {
      return;
    }
    _didRecordOpenDetail = true;
    try {
      await CardEngagementService.recordFeedEvent(
        client: supabase,
        cardPrintId: widget.cardPrintId,
        eventType: 'open_detail',
        surface: _entrySurface,
        metadata: <String, dynamic>{
          if (_cleanText(widget.gvId).isNotEmpty)
            'gv_id': _cleanText(widget.gvId),
        },
      );
    } catch (_) {}
  }

  Future<void> _loadCardContext() async {
    final version = ++_cardContextRequestVersion;
    if (mounted) setState(() => _printingOptionsLoading = true);
    try {
      final rawDetailRow = await supabase
          .from('card_prints')
          .select(
            'id,gv_id,name,number,number_plain,rarity,artist,variant_key,printed_identity_modifier,set_code,tcgplayer_id,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,sets(name,printed_total,release_date,printed_set_abbrev,identity_model)',
          )
          .eq('id', widget.cardPrintId)
          .maybeSingle();

      final contextData = rawDetailRow == null
          ? null
          : (await CanonImageUrlService.enrichRows([
              Map<String, dynamic>.from(rawDetailRow),
            ])).first;
      final contextName = _cleanText(contextData?['name']);
      final resolvedName = contextName.isNotEmpty ? contextName : _displayName;
      final cardPrintId = _cleanText(contextData?['id']).isNotEmpty
          ? _cleanText(contextData?['id'])
          : widget.cardPrintId;
      final printingOptions = await _fetchPrintingOptions(cardPrintId);
      final selectedCardPrintingId = _resolveInitialPrintingSelection(
        printingOptions,
      );

      if (!mounted || version != _cardContextRequestVersion) {
        return;
      }

      setState(() {
        _cardContextData = contextData;
        _relatedVersions = const [];
        _printingOptions = printingOptions;
        _printingOptionsLoading = false;
        _imageFaces = const [];
        _selectedImageFaceIndex = 0;
        _setPriceScope(selectedCardPrintingId);
        _printingSelectionTouched = false;
        _relatedVersionOwnershipByCardPrintId = {};
      });
      unawaited(_loadPricing());
      unawaited(_loadRelatedCardVersions(resolvedName, version));
      final imageFaces = await _fetchImageFaces(cardPrintId);
      if (mounted && version == _cardContextRequestVersion) {
        setState(() => _imageFaces = imageFaces);
      }
    } catch (_) {
      if (!mounted || version != _cardContextRequestVersion) {
        return;
      }

      setState(() {
        _cardContextData = null;
        _relatedVersions = const [];
        _printingOptions = const <_CardDetailPrintingOption>[];
        _printingOptionsLoading = false;
        _imageFaces = const <_CardImageFace>[];
        _selectedImageFaceIndex = 0;
        _setPriceScope(null);
        _printingSelectionTouched = false;
        _relatedVersionOwnershipByCardPrintId = <String, OwnershipState>{};
      });
    }
  }

  Future<void> _loadRelatedCardVersions(String name, int version) async {
    // Related artwork and ownership are optional. Their latency or failure must
    // never remove an already verified finish or block its marketplace links.
    try {
      List<Map<String, dynamic>> relatedRows = const [];
      if (name.isNotEmpty) {
        final response = await supabase
            .from('card_prints')
            .select(
              'id,gv_id,name,set_code,number,number_plain,rarity,variant_key,printed_identity_modifier,image_url,image_alt_url,image_source,image_path,representative_image_url,image_status,image_note,sets(name,release_date,identity_model)',
            )
            .eq('name', name)
            .neq('id', widget.cardPrintId)
            .not('gv_id', 'is', null)
            .order('set_code', ascending: true)
            .order('number_plain', ascending: true, nullsFirst: false)
            .order('number', ascending: true)
            .limit(20);
        relatedRows = (await CanonImageUrlService.enrichRows(
          (response as List<dynamic>).map(
            (row) => Map<String, dynamic>.from(row as Map),
          ),
        )).where((row) => _cleanText(row['id']).isNotEmpty).toList();
      }
      final ownership = await _primeRelatedVersionOwnership(
        relatedRows.map((row) => _cleanText(row['id'])),
      );
      if (!mounted || version != _cardContextRequestVersion) return;
      setState(() {
        _relatedVersions = relatedRows;
        _relatedVersionOwnershipByCardPrintId = ownership;
      });
    } catch (_) {
      // Preserve the primary card/printing context during optional read failure.
    }
  }

  Future<List<_CardImageFace>> _fetchImageFaces(String cardPrintId) async {
    final normalizedCardPrintId = _cleanText(cardPrintId);
    if (normalizedCardPrintId.isEmpty) return const <_CardImageFace>[];

    try {
      final raw = await supabase.rpc(
        'get_card_print_image_faces_v1',
        params: <String, dynamic>{'p_card_print_id': normalizedCardPrintId},
      );
      if (raw is! List) return const <_CardImageFace>[];
      final faces =
          raw
              .whereType<Map>()
              .map((row) {
                final index = int.tryParse('${row['face_index'] ?? ''}');
                final role = _cleanText(row['face_role']).toLowerCase();
                final imageUrl = _cleanText(row['image_url']);
                if (index == null ||
                    index < 0 ||
                    role.isEmpty ||
                    imageUrl.isEmpty) {
                  return null;
                }
                return _CardImageFace(
                  index: index,
                  role: role,
                  imageUrl: imageUrl,
                );
              })
              .whereType<_CardImageFace>()
              .toList()
            ..sort((left, right) => left.index.compareTo(right.index));
      return faces;
    } catch (_) {
      return const <_CardImageFace>[];
    }
  }

  Future<List<_CardDetailPrintingOption>> _fetchPrintingOptions(
    String cardPrintId, {
    bool swallowErrors = true,
  }) async {
    final normalizedCardPrintId = _cleanText(cardPrintId);
    if (normalizedCardPrintId.isEmpty) {
      return const <_CardDetailPrintingOption>[];
    }

    debugPrint('card.detail.printings.fetch.begin: $normalizedCardPrintId');
    late final List<Map<String, dynamic>> rows;
    try {
      rows = await CanonImageUrlService.enrichRows(
        await PublicCardPrintingOptionsService.fetch(
          client: supabase,
          cardPrintIds: <String>[normalizedCardPrintId],
        ),
      );
      debugPrint(
        'card.detail.printings.fetch.complete: '
        '$normalizedCardPrintId (${rows.length})',
      );
    } catch (error) {
      debugPrint(
        'card.detail.printings.fetch.failed: $normalizedCardPrintId ($error)',
      );
      if (swallowErrors) {
        return const <_CardDetailPrintingOption>[];
      }
      rethrow;
    }

    final options = <_CardDetailPrintingOption>[];
    for (final raw in rows) {
      final row = raw;
      final id = _cleanText(row['id']);
      if (id.isEmpty) {
        continue;
      }

      final finishKey = _cleanText(row['finish_key']);
      final finishName =
          formatFinishLabel(
            finishKey: finishKey,
            finishLabel: _cleanText(row['finish_label']),
          ) ??
          'Standard';
      final sortOrderRaw = row['finish_sort_order'];
      final sortOrder = sortOrderRaw is num
          ? sortOrderRaw.toInt()
          : int.tryParse(_cleanText(sortOrderRaw?.toString())) ?? 9999;

      options.add(
        _CardDetailPrintingOption(
          id: id,
          printingGvId: _cleanText(row['printing_gv_id']).isEmpty
              ? null
              : _cleanText(row['printing_gv_id']),
          finishKey: finishKey.isEmpty ? null : finishKey,
          finishName: finishName,
          sortOrder: sortOrder,
          imageFields: Map<String, dynamic>.unmodifiable(row),
        ),
      );
    }

    options.sort((left, right) {
      if (left.sortOrder != right.sortOrder) {
        return left.sortOrder.compareTo(right.sortOrder);
      }
      return left.finishName.compareTo(right.finishName);
    });
    return options;
  }

  Future<_CardDetailPrintingOption?> _resolvePrintingOptionForVaultAdd() async {
    final selected = _selectedPrintingOption;
    if (selected != null && _hasExplicitPrintingContext) {
      return selected;
    }

    final contextCardPrintId = _cleanText(_cardContextData?['id']);
    final cardPrintId = contextCardPrintId.isNotEmpty
        ? contextCardPrintId
        : widget.cardPrintId;
    final options = _printingOptions.isNotEmpty
        ? _printingOptions
        : await _fetchPrintingOptions(cardPrintId, swallowErrors: false);
    debugPrint(
      'card.detail.printings.add.resolve: $cardPrintId (${options.length})',
    );
    if (options.isEmpty) {
      if (_hasExplicitPrintingContext) {
        throw StateError(
          'The selected variant is unavailable. Choose it again.',
        );
      }
      // Reviewed intake rechecks the successful empty lookup around explicit consent.
      return null;
    }
    if (options.length > 1 && !_hasExplicitPrintingContext) {
      if (mounted) {
        setState(() {
          _printingOptions = options;
        });
      }
      throw Exception('Choose the exact variant before adding this card.');
    }

    final selectedId = _resolveInitialPrintingSelection(options);
    final resolved = options
        .where((option) => option.id == selectedId)
        .firstOrNull;
    if (resolved == null) {
      throw Exception(
        'The selected variant is unavailable. Choose another variant.',
      );
    }
    if (mounted) {
      final changed = _selectedCardPrintingId != resolved.id;
      setState(() {
        _printingOptions = options;
        _setPriceScope(resolved.id);
      });
      if (changed) unawaited(_loadPricing());
    }
    return resolved;
  }

  String? _resolveInitialPrintingSelection(
    List<_CardDetailPrintingOption> options,
  ) {
    if (options.isEmpty) {
      return null;
    }

    final requested = _cleanText(widget.selectedPrintingGvId);
    if (requested.isNotEmpty) {
      // A stale copy link must never fall through to the only remaining finish.
      final matches = options.where(
        (option) =>
            _cleanText(option.printingGvId) == requested ||
            _cleanText(option.id) == requested,
      );
      return matches.length == 1 ? matches.single.id : null;
    }

    final requestedFinish = _cleanText(
      widget.selectedFinishLabel,
    ).toLowerCase();
    if (requestedFinish.isNotEmpty) {
      final matches = options.where(
        (option) =>
            _cleanText(option.finishName).toLowerCase() == requestedFinish,
      );
      return matches.length == 1 ? matches.single.id : null;
    }

    return options.length == 1 ? options.single.id : null;
  }

  Future<Map<String, OwnershipState>> _primeRelatedVersionOwnership(
    Iterable<String> cardPrintIds,
  ) async {
    final userId = (supabase.auth.currentUser?.id ?? '').trim();
    if (userId.isEmpty) {
      return <String, OwnershipState>{};
    }

    final normalizedIds = cardPrintIds
        .map((value) => value.trim())
        .where((value) => value.isNotEmpty)
        .toSet()
        .toList();
    if (normalizedIds.isEmpty) {
      return <String, OwnershipState>{};
    }

    // PERFORMANCE_P4_RELATED_VERSIONS_SYNC_OWNERSHIP
    // Related version cards render ownership from precomputed snapshot state.
    try {
      await _ownershipAdapter.primeBatch(normalizedIds);
    } catch (error) {
      debugPrint('Related version ownership prime failed: $error');
    }
    return _ownershipAdapter.snapshotForIds(normalizedIds);
  }

  OwnershipState? _relatedVersionOwnershipState(String cardPrintId) {
    final userId = (supabase.auth.currentUser?.id ?? '').trim();
    final normalizedCardPrintId = cardPrintId.trim();
    if (userId.isEmpty || normalizedCardPrintId.isEmpty) {
      return null;
    }
    return _relatedVersionOwnershipByCardPrintId[normalizedCardPrintId] ??
        _ownershipAdapter.peek(normalizedCardPrintId);
  }

  // Called inside the selection update so no frame can display the old
  // parent or finish while the next price request is pending.
  void _setPriceScope(String? id) {
    if (_selectedCardPrintingId == id) return;
    _selectedCardPrintingId = id;
    _pricingRequestVersion++;
    _priceLoading = false;
    _priceData = null;
    _priceError = null;
  }

  Future<Map<String, dynamic>?> _fetchPricingUi() async {
    if (supabase.auth.currentUser == null) {
      return null;
    }

    final selectedCardPrintingId = _cleanText(_selectedCardPrintingId);
    final selectedGvId = _cleanText(_selectedPrintingOption?.printingGvId);
    if (_hasExplicitPrintingContext && selectedCardPrintingId.isEmpty) {
      return null;
    }
    final response = await supabase.rpc(
      'get_market_pricing_read_model_v1',
      params: {
        'p_card_print_ids': [widget.cardPrintId],
        'p_card_printing_ids': selectedCardPrintingId.isEmpty
            ? null
            : [selectedCardPrintingId],
      },
    );
    // Match the requested scope and ID before validating payloads. A second
    // quote for that target makes this response ambiguous in either order.
    List<Map<String, dynamic>> matchingRows(Object? data) {
      if (data is! List) return const [];
      final exact = selectedCardPrintingId.isNotEmpty;
      final requested = exact ? selectedCardPrintingId : widget.cardPrintId;
      return data.whereType<Map<String, dynamic>>().where((row) {
        if (row['pricing_scope'] != (exact ? 'card_printing' : 'parent')) {
          return false;
        }
        final id = row[exact ? 'card_printing_id' : 'card_print_id'];
        return id is String && id.trim() == requested;
      }).toList();
    }

    Map<String, dynamic>? selectPricingRow(
      List<Map<String, dynamic>> candidates,
    ) {
      if (candidates.length != 1) return null;
      final record = candidates.single;
      final price = cardSurfacePricingDataFromReadModelRow(record);
      if (price == null ||
          price.primarySource != 'tcgplayer' ||
          price.cardPrintId != widget.cardPrintId) {
        return null;
      }
      if (selectedCardPrintingId.isNotEmpty &&
          (price.cardPrintingId != selectedCardPrintingId ||
              price.isFromPrice ||
              (selectedGvId.isNotEmpty &&
                  record['printing_gv_id'] != null &&
                  record['printing_gv_id'] != selectedGvId))) {
        return null;
      }
      return record;
    }

    // Only the market RPC can supply the headline. Its exact active ask,
    // when available, remains a separate supporting field.
    return selectPricingRow(matchingRows(response));
  }

  Future<void> _loadPricing() async {
    final version = ++_pricingRequestVersion;
    setState(() {
      _priceLoading = true;
      _priceError = null;
    });

    try {
      final response = await _fetchPricingUi();
      if (!mounted || version != _pricingRequestVersion) {
        return;
      }

      setState(() {
        _priceData = response;
      });
      // ignore: avoid_print
      print(
        '[pricing] _loadPricing data for ${widget.cardPrintId}: $_priceData',
      );
    } catch (e, st) {
      if (!mounted || version != _pricingRequestVersion) {
        return;
      }
      // Log the full error so we can diagnose it
      // ignore: avoid_print
      print('[pricing] _loadPricing error: $e');
      // ignore: avoid_print
      print(st);

      setState(() {
        _priceError = 'Failed to load pricing';
      });
    } finally {
      if (mounted && version == _pricingRequestVersion) {
        setState(() {
          _priceLoading = false;
        });
      }
    }
  }

  Future<void> _loadActionContext() async {
    final exactCopyGvviId = _cleanText(widget.exactCopyGvviId);
    final currentUserId = supabase.auth.currentUser?.id;

    String? managedVaultItemId;
    int? managedOwnedCount;
    var canOpenPublicPage = false;

    try {
      if (exactCopyGvviId.isNotEmpty) {
        final isOwner =
            currentUserId != null &&
            currentUserId == _cleanText(widget.exactCopyOwnerUserId);

        if (isOwner) {
          final data = await VaultGvviService.loadPrivate(
            client: supabase,
            gvviId: exactCopyGvviId,
          );
          managedVaultItemId = _cleanText(data?.vaultItemId);
          managedOwnedCount = data?.activeCopyCount;
          canOpenPublicPage = data?.canOpenPublicPage == true;
        }
      }
    } catch (_) {
      // Ignore action-context lookup failures and keep only statically known actions.
    }

    if (!mounted) {
      return;
    }

    setState(() {
      _managedVaultItemId =
          managedVaultItemId != null && managedVaultItemId.isNotEmpty
          ? managedVaultItemId
          : null;
      _managedOwnedCount = managedOwnedCount;
      _canOpenPublicPage = canOpenPublicPage;
    });
  }

  String _cleanText(String? value) => (value ?? '').trim();

  String _formatRarity(String? value) {
    final normalized = _cleanText(value);
    if (normalized.isEmpty) {
      return '';
    }

    return normalized
        .split(RegExp(r'\s+'))
        .where((part) => part.isNotEmpty)
        .map((part) {
          final lower = part.toLowerCase();
          return '${lower[0].toUpperCase()}${lower.substring(1)}';
        })
        .join(' ');
  }

  String get _displayName {
    final resolved = _cleanText(widget.name);
    final contextName = _cleanText(_cardContextData?['name']);
    if (contextName.isNotEmpty) {
      return contextName;
    }
    return resolved.isNotEmpty ? resolved : 'Card Detail';
  }

  ResolvedDisplayIdentity get _displayIdentity {
    final setRecord = _extractRecord(_cardContextData?['sets']);
    final selectedPrinting = _selectedPrintingForDisplay;
    return resolveDisplayIdentityFromFields(
      name: _displayName,
      variantKey: _cleanText(_cardContextData?['variant_key']),
      printedIdentityModifier: _cleanText(
        _cardContextData?['printed_identity_modifier'],
      ),
      finishKey: selectedPrinting?.finishKey,
      finishLabel: selectedPrinting?.finishName,
      displayDiscriminator: _cleanText(widget.selectedFinishLabel).isNotEmpty
          ? _cleanText(widget.selectedFinishLabel)
          : selectedPrinting?.finishName,
      searchObjectType:
          selectedPrinting != null ||
              _cleanText(widget.selectedPrintingGvId).isNotEmpty
          ? 'child_printing'
          : null,
      setIdentityModel: _cleanText(setRecord?['identity_model']),
      setCode: _resolvedSetCode,
      number: _resolvedCollectorNumber,
    );
  }

  String get _displayTitle => _displayIdentity.displayName;

  // Search keeps printed identity modifiers, with finish supplied separately.
  String get _marketSearchName => resolveDisplayIdentityFromFields(
    name: _displayName,
    variantKey: _cleanText(_cardContextData?['variant_key']),
    printedIdentityModifier: _cleanText(
      _cardContextData?['printed_identity_modifier'],
    ),
    setIdentityModel: _cleanText(
      _extractRecord(_cardContextData?['sets'])?['identity_model'],
    ),
    setCode: _resolvedSetCode,
    number: _resolvedCollectorNumber,
  ).displayName.replaceAll(' · ', ' ');

  bool get _hasExplicitPrintingContext =>
      _printingSelectionTouched ||
      _printingOptions.length == 1 ||
      _cleanText(widget.selectedPrintingGvId).isNotEmpty ||
      _cleanText(widget.selectedFinishLabel).isNotEmpty;

  _CardDetailPrintingOption? get _selectedPrintingForDisplay =>
      _hasExplicitPrintingContext ? _selectedPrintingOption : null;

  _CardDetailPrintingOption? get _selectedPrintingOption {
    final selectedId = _cleanText(_selectedCardPrintingId);
    if (selectedId.isEmpty) {
      return null;
    }
    for (final option in _printingOptions) {
      if (option.id == selectedId) {
        return option;
      }
    }
    return null;
  }

  VariantOriginPublicCopy? get _variantOriginCopy {
    final contextCardPrintId = _cleanText(_cardContextData?['id']);
    final contextGvId = _cleanText(_cardContextData?['gv_id']);
    return getVariantOriginPublicCopy(
      cardPrintId: contextCardPrintId.isNotEmpty
          ? contextCardPrintId
          : widget.cardPrintId,
      gvId: contextGvId.isNotEmpty ? contextGvId : widget.gvId,
    );
  }

  bool get _hasContactContext =>
      _cleanText(widget.contactVaultItemId).isNotEmpty &&
      _cleanText(widget.contactOwnerDisplayName).isNotEmpty;

  bool get _hasVaultContext =>
      _ownershipState?.owned == true ||
      widget.quantity != null ||
      _cleanText(widget.condition).isNotEmpty;

  bool get _hasExactCopyContext =>
      _cleanText(widget.exactCopyGvviId).isNotEmpty;

  bool get _canCompare => normalizeCompareCardId(widget.gvId ?? '').isNotEmpty;

  bool get _canOpenPublicExactCopy =>
      _canOpenPublicPage && _hasExactCopyContext;

  OwnershipAction get _detailOwnershipAction {
    final state = _ownershipState;
    if (state == null) {
      return _hasVaultContext
          ? OwnershipAction.openManageCard
          : OwnershipAction.addToVault;
    }
    if (state.bestAction != OwnershipAction.none) {
      return state.bestAction;
    }
    return state.owned
        ? OwnershipAction.openManageCard
        : OwnershipAction.addToVault;
  }

  Future<void> _openCompareWorkspace() async {
    final normalizedGvId = normalizeCompareCardId(widget.gvId ?? '');
    if (normalizedGvId.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('This card is missing a public GV-ID for compare.'),
        ),
      );
      return;
    }

    final controller = CompareCardSelectionController.instance;
    final selectedIds = controller.selectedIds;
    final isSelected = selectedIds.contains(normalizedGvId);
    if (!isSelected && selectedIds.length >= kMaxCompareCards) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            'Compare supports up to $kMaxCompareCards cards at a time.',
          ),
        ),
      );
      return;
    }

    controller.toggle(normalizedGvId);
    await Navigator.of(
      context,
    ).push(MaterialPageRoute<void>(builder: (_) => const CompareScreen()));
  }

  Future<void> _openSetDetail() async {
    final setCode = _resolvedSetCode;
    if (setCode.isEmpty) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PublicSetDetailScreen(setCode: setCode),
      ),
    );
  }

  Future<void> _openVariantOriginSource(String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null) {
      return;
    }

    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _openExactCopy() async {
    final gvviId = _cleanText(widget.exactCopyGvviId);
    if (gvviId.isEmpty) {
      return;
    }
    if (_returnToSourceCopyDetail(gvviId)) {
      return;
    }

    final currentUserId = supabase.auth.currentUser?.id;
    final isOwner =
        currentUserId != null &&
        currentUserId == _cleanText(widget.exactCopyOwnerUserId);

    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => isOwner
            ? VaultManageCardScreen(gvviId: gvviId, openedFromCardDetail: true)
            : PublicGvviScreen(gvviId: gvviId, openedFromCardDetail: true),
      ),
    );
  }

  bool _returnToSourceCopyDetail(String targetGvviId) {
    if (!Navigator.of(context).canPop() ||
        !CopyDetailNavigationPolicy.shouldReturnToSource(
          openedFromCopyDetail: widget.openedFromCopyDetail,
          sourceGvviId: widget.exactCopyGvviId,
          targetGvviId: targetGvviId,
        )) {
      return false;
    }

    Navigator.of(context).pop();
    return true;
  }

  Future<void> _openManageCard() async {
    final vaultItemId =
        _cleanText(_ownershipState?.primaryVaultItemId).isNotEmpty
        ? _cleanText(_ownershipState?.primaryVaultItemId)
        : _cleanText(_managedVaultItemId);
    if (vaultItemId.isEmpty) {
      final primaryGvviId = _cleanText(_ownershipState?.primaryGvviId);
      final gvviId = primaryGvviId.isNotEmpty
          ? primaryGvviId
          : _hasExactCopyContext
          ? _cleanText(widget.exactCopyGvviId)
          : '';
      if (gvviId.isNotEmpty) {
        if (_returnToSourceCopyDetail(gvviId)) {
          return;
        }
        await Navigator.of(context).push(
          MaterialPageRoute<void>(
            builder: (_) => VaultManageCardScreen(
              gvviId: gvviId,
              openedFromCardDetail: true,
            ),
          ),
        );
        if (mounted) {
          await _loadOwnershipState(refresh: true);
        }
      }
      return;
    }

    final ownedCount =
        _ownershipState?.ownedCount ??
        _managedOwnedCount ??
        widget.quantity ??
        1;
    final targetGvviId = _cleanText(_ownershipState?.primaryGvviId).isNotEmpty
        ? _cleanText(_ownershipState?.primaryGvviId)
        : _hasExactCopyContext
        ? _cleanText(widget.exactCopyGvviId)
        : '';
    if (_returnToSourceCopyDetail(targetGvviId)) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => VaultManageCardScreen(
          vaultItemId: vaultItemId,
          cardPrintId: widget.cardPrintId,
          ownedCount: ownedCount,
          gvviId: targetGvviId.isEmpty ? null : targetGvviId,
          gvId: _cleanText(widget.gvId).isEmpty ? null : widget.gvId,
          name: _displayName,
          setName: _resolvedSetName,
          number: _resolvedCollectorNumber.isEmpty
              ? _cleanText(widget.number).isEmpty
                    ? null
                    : widget.number
              : _resolvedCollectorNumber,
          imageUrl: _cleanText(widget.imageUrl).isEmpty
              ? null
              : widget.imageUrl,
          condition: _cleanText(widget.condition).isEmpty
              ? null
              : widget.condition,
          openedFromCardDetail: true,
        ),
      ),
    );
    if (mounted) {
      await _loadOwnershipState(refresh: true);
    }
  }

  Future<void> _openResolvedOwnedCopy() async {
    final gvviId = _cleanText(_ownershipState?.primaryGvviId);
    if (gvviId.isNotEmpty) {
      if (_returnToSourceCopyDetail(gvviId)) {
        return;
      }
      await Navigator.of(context).push(
        MaterialPageRoute<void>(
          builder: (_) =>
              VaultManageCardScreen(gvviId: gvviId, openedFromCardDetail: true),
        ),
      );
      if (mounted) {
        await _loadOwnershipState(refresh: true);
      }
      return;
    }

    await _openManageCard();
  }

  Future<void> _openPublicExactCopy() async {
    final gvviId = _cleanText(widget.exactCopyGvviId);
    if (gvviId.isEmpty) {
      return;
    }
    if (_returnToSourceCopyDetail(gvviId)) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) =>
            PublicGvviScreen(gvviId: gvviId, openedFromCardDetail: true),
      ),
    );
  }

  Future<void> _toggleWant() async {
    if (_wantLoading) {
      return;
    }

    if (!mounted) return;
    final userId = supabase.auth.currentUser?.id;
    if (userId == null || userId.isEmpty) {
      await _showSignedOutIntentSheet(
        title: 'Sign in to want this card',
        body:
            'Sign in to save this card to your want list. When you return, the app will finish that action.',
        actionLabel: 'Sign in to save',
        pendingAction: PendingPersonalCardActionKind.want,
      );
      return;
    }

    setState(() {
      _wantLoading = true;
    });

    try {
      final nextWantState = await CardEngagementService.setWant(
        client: supabase,
        cardPrintId: widget.cardPrintId,
        want: !_wantState.want,
        surface: _entrySurface,
        metadata: <String, dynamic>{
          if (_cleanText(widget.gvId).isNotEmpty)
            'gv_id': _cleanText(widget.gvId),
        },
      );
      if (!mounted) {
        return;
      }
      setState(() {
        _wantState = nextWantState;
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            nextWantState.want
                ? 'Saved to wanted cards.'
                : 'Removed from wanted cards.',
          ),
          duration: const Duration(milliseconds: 1400),
        ),
      );
    } catch (error) {
      if (!mounted) {
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(error.toString().replaceFirst('Exception: ', '')),
        ),
      );
    } finally {
      if (mounted) {
        setState(() {
          _wantLoading = false;
        });
      }
    }
  }

  Future<void> _shareCard() async {
    final gvId = _cleanText(widget.gvId);
    if (gvId.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Unable to share this card right now.')),
      );
      return;
    }

    final shareUri = GrookaiWebRouteService.buildUri(
      '/card/${Uri.encodeComponent(gvId)}',
    );

    try {
      await SharePlus.instance.share(
        ShareParams(uri: shareUri, subject: _displayTitle),
      );
      if (!mounted) {
        return;
      }
      await CardEngagementService.recordFeedEvent(
        client: supabase,
        cardPrintId: widget.cardPrintId,
        eventType: 'share',
        surface: _entrySurface,
        metadata: <String, dynamic>{'destination': 'system_share'},
      );
    } catch (_) {
      if (!mounted) {
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Unable to share this card right now.')),
      );
    }
  }

  String get _memoryCaptureGvviId {
    final ownedGvviId = _cleanText(_ownershipState?.primaryGvviId);
    if (ownedGvviId.isNotEmpty) {
      return ownedGvviId;
    }
    final exactCopyGvviId = _cleanText(widget.exactCopyGvviId);
    final currentUserId = _cleanText(supabase.auth.currentUser?.id);
    if (exactCopyGvviId.isNotEmpty &&
        currentUserId.isNotEmpty &&
        currentUserId == _cleanText(widget.exactCopyOwnerUserId)) {
      return exactCopyGvviId;
    }
    return '';
  }

  bool get _canOpenMemoryCapture {
    if (!kCollectorMemoriesEnabled) {
      return false;
    }
    final currentUserId = _cleanText(supabase.auth.currentUser?.id);
    if (currentUserId.isEmpty || _memoryCaptureGvviId.isEmpty) {
      return false;
    }
    return _ownershipState?.owned == true ||
        currentUserId == _cleanText(widget.exactCopyOwnerUserId);
  }

  bool get _canOpenSaleListing {
    final currentUserId = _cleanText(supabase.auth.currentUser?.id);
    if (currentUserId.isEmpty || _memoryCaptureGvviId.isEmpty) {
      return false;
    }
    return _ownershipState?.owned == true ||
        currentUserId == _cleanText(widget.exactCopyOwnerUserId);
  }

  Future<void> _openMemoryCapture() async {
    final gvviId = _memoryCaptureGvviId;
    if (gvviId.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Open your copy to share a memory.')),
      );
      return;
    }
    final printingIdentityLabel = await _resolveObjectPrintingIdentityLabel(
      gvviId,
    );
    if (!mounted) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => MemoryCardCaptureScreen(
          gvviId: gvviId,
          cardPrintId: widget.cardPrintId,
          source: GrookaiMemoryCardSource(
            cardName: _marketSearchName,
            setLine: _collectorIdentityLine ?? _resolvedSetName,
            printingIdentityLabel: printingIdentityLabel,
            cardImageUrl: _cardImagePresentation.displayImageUrl,
          ),
        ),
      ),
    );
  }

  Future<void> _openSaleTerms() async {
    final gvviId = _memoryCaptureGvviId;
    if (gvviId.isEmpty) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Open your copy to list it for sale.')),
      );
      return;
    }
    final printingIdentityLabel = await _resolveObjectPrintingIdentityLabel(
      gvviId,
    );
    if (!mounted) {
      return;
    }

    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ForSaleTermsScreen(
          gvviId: gvviId,
          source: GrookaiSaleListingSource(
            cardName: _marketSearchName,
            setLine: _collectorIdentityLine ?? _resolvedSetName,
            printingIdentityLabel: printingIdentityLabel,
            cardImageUrl: _cardImagePresentation.displayImageUrl,
            sellerHandle: _saleSellerHandle,
          ),
        ),
      ),
    );
  }

  String get _saleSellerHandle {
    final metadata = supabase.auth.currentUser?.userMetadata ?? const {};
    for (final key in const ['display_name', 'full_name', 'name', 'username']) {
      final value = _cleanText(metadata[key]?.toString());
      if (value.isNotEmpty) {
        return value;
      }
    }
    final email = _cleanText(supabase.auth.currentUser?.email);
    if (email.contains('@')) {
      return email.split('@').first;
    }
    return 'Collector';
  }

  Future<String> _resolveObjectPrintingIdentityLabel(String gvviId) async {
    try {
      final copy = await VaultGvviService.loadPrivate(
        client: supabase,
        gvviId: gvviId,
      );
      if (copy == null) {
        return 'Variant not recorded';
      }
      final cardPrintingId = _cleanText(copy.cardPrintingId);
      if (cardPrintingId.isEmpty) {
        return 'Variant needed';
      }

      var options = _printingOptions;
      if (options.isEmpty) {
        options = await _fetchPrintingOptions(copy.cardPrintId);
      }
      for (final option in options) {
        if (option.id == cardPrintingId) {
          return option.finishName;
        }
      }
      return 'Variant assigned';
    } catch (_) {
      return 'Variant not recorded';
    }
  }

  Future<void> _openCommentsSheet() async {
    await showModalBottomSheet<void>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (_) => CardCommentsSheet(
        cardPrintId: widget.cardPrintId,
        cardName: _marketSearchName,
      ),
    );
  }

  Future<void> _showSignedOutIntentSheet({
    required String title,
    required String body,
    required String actionLabel,
    required PendingPersonalCardActionKind pendingAction,
    _CardDetailPrintingOption? pendingPrinting,
  }) async {
    if (!mounted) {
      return;
    }

    await showModalBottomSheet<void>(
      context: context,
      useSafeArea: true,
      showDragHandle: true,
      builder: (sheetContext) {
        return Padding(
          padding: EdgeInsets.fromLTRB(
            24,
            8,
            24,
            24 +
                MediaQuery.viewPaddingOf(sheetContext).bottom +
                MediaQuery.viewInsetsOf(sheetContext).bottom,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                title,
                style: Theme.of(
                  sheetContext,
                ).textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 10),
              Text(
                body,
                style: Theme.of(
                  sheetContext,
                ).textTheme.bodyMedium?.copyWith(height: 1.35),
              ),
              const SizedBox(height: 20),
              Row(
                mainAxisAlignment: MainAxisAlignment.end,
                children: [
                  TextButton(
                    onPressed: () => Navigator.of(sheetContext).pop(),
                    child: const Text('Not now'),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    onPressed: () async {
                      final request =
                          PendingPersonalCardActionCoordinator.stage(
                            kind: pendingAction,
                            cardPrintId: widget.cardPrintId,
                            gvId: _cleanText(widget.gvId),
                            cardPrintingId: pendingPrinting?.id,
                            printingGvId: pendingPrinting?.printingGvId,
                            finishLabel: pendingPrinting?.finishName,
                          );
                      final navigator = Navigator.of(context);
                      Navigator.of(sheetContext).pop();
                      final signedIn = await navigator.push<bool>(
                        MaterialPageRoute<bool>(
                          builder: (_) => SignInContinuationScreen(
                            destinationLabel: title.replaceFirst(
                              'Sign in to ',
                              '',
                            ),
                          ),
                        ),
                      );
                      if (!mounted) {
                        return;
                      }
                      final userId = supabase.auth.currentUser?.id;
                      if (signedIn != true ||
                          userId == null ||
                          userId.isEmpty) {
                        PendingPersonalCardActionCoordinator.cancel(request.id);
                      }
                    },
                    icon: const Icon(Icons.login_rounded),
                    label: Text(actionLabel),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  Future<void> _addToVault() async {
    if (_addingToVault) {
      return;
    }

    final messenger = ScaffoldMessenger.of(context);
    final navigator = Navigator.of(context);
    late final _CardDetailPrintingOption? printingOption;
    try {
      final edition = await getJungleEditionResolution(
        supabase,
        widget.cardPrintId,
      );
      if (!mounted) return;
      if (edition.requiresSelection) {
        await showModalBottomSheet<void>(
          context: context,
          builder: (sheetContext) => JungleEditionChoiceSheet(
            resolution: edition,
            onSelect: (option) {
              Navigator.of(sheetContext).pop();
              navigator.push(
                MaterialPageRoute<void>(
                  builder: (_) => CardDetailScreen(
                    cardPrintId: option.cardPrintId,
                    gvId: option.gvId,
                    name: _displayName,
                    setName: _resolvedSetName,
                    setCode: _resolvedSetCode,
                    number: _resolvedCollectorNumber,
                    selectedPrintingGvId: option.printingGvId,
                    selectedFinishLabel: option.finishKey == 'holo'
                        ? 'Holo'
                        : 'Normal',
                  ),
                ),
              );
            },
          ),
        );
        return;
      }
      printingOption = await _resolvePrintingOptionForVaultAdd();
    } catch (error) {
      if (!mounted) {
        return;
      }
      messenger.showSnackBar(
        SnackBar(
          content: Text(error.toString().replaceFirst('Exception: ', '')),
        ),
      );
      return;
    }

    final userId = supabase.auth.currentUser?.id;
    if (userId == null) {
      await _showSignedOutIntentSheet(
        title: 'Sign in to add to Vault',
        body:
            'Sign in to add this card to your vault. When you return, the app will finish that action.',
        actionLabel: 'Sign in to add',
        pendingAction: PendingPersonalCardActionKind.addToVault,
        pendingPrinting: printingOption,
      );
      return;
    }

    if (!mounted) return;
    setState(() {
      _addingToVault = true;
    });

    try {
      final gvviId = await showVaultAddReview(
        context: context,
        cardPrintId: widget.cardPrintId,
        gvId: widget.gvId ?? '',
        name: _displayName,
        setName: _resolvedSetName,
        imageUrl: widget.imageUrl,
        printingId: printingOption?.id,
      );
      if (gvviId == null) return;

      if (!mounted) {
        return;
      }

      if (gvviId.isEmpty) {
        throw Exception('Copy could not be created.');
      }
      unawaited(
        OnboardingLadderService.recordOwnedBestEffort(
          client: supabase,
          cardPrintId: widget.cardPrintId,
          source: _entrySurface == 'scan' ? 'scan' : 'search',
        ),
      );

      try {
        await CardEngagementService.recordFeedEvent(
          client: supabase,
          cardPrintId: widget.cardPrintId,
          eventType: 'add_to_vault',
          surface: _entrySurface,
          metadata: <String, dynamic>{
            if (_cleanText(widget.gvId).isNotEmpty)
              'gv_id': _cleanText(widget.gvId),
          },
        );
      } catch (_) {}

      if (!mounted) {
        return;
      }

      unawaited(
        navigator.pushReplacement(
          MaterialPageRoute<void>(
            builder: (_) => VaultManageCardScreen(gvviId: gvviId),
          ),
        ),
      );
    } catch (error) {
      debugPrint('vault.mobile.add.failed: ${widget.cardPrintId} ($error)');
      if (!mounted) {
        return;
      }
      messenger.showSnackBar(
        SnackBar(
          content: Text(error.toString().replaceFirst('Exception: ', '')),
        ),
      );
    } finally {
      if (mounted) {
        setState(() {
          _addingToVault = false;
        });
      }
    }
  }

  Map<String, dynamic>? _extractRecord(dynamic rawValue) {
    if (rawValue is List && rawValue.isNotEmpty && rawValue.first is Map) {
      return Map<String, dynamic>.from(rawValue.first as Map);
    }

    if (rawValue is Map) {
      return Map<String, dynamic>.from(rawValue);
    }

    return null;
  }

  String _bestImageUrl({dynamic primary, dynamic fallback}) {
    final primaryText = _cleanText(primary?.toString());
    if (primaryText.isNotEmpty) {
      return primaryText;
    }
    return _cleanText(fallback?.toString());
  }

  ResolvedImagePresentation _resolveImagePresentationFromRecord(
    Map<String, dynamic>? row,
  ) {
    final imageStatus = _cleanText(row?['image_status']?.toString());
    final exactImageUrl = _bestImageUrl(
      primary: row?['display_image_url'],
      fallback: _bestImageUrl(
        primary: row?['image_url'],
        fallback: row?['image_alt_url'],
      ),
    );
    return resolveImagePresentationFromFields(
      imageUrl: exactImageUrl,
      representativeImageUrl: _cleanText(
        row?['representative_image_url']?.toString(),
      ),
      displayImageUrl: CanonImageUrlService.displayImageUrlFromRow(row),
      displayImageKind: imageStatus.toLowerCase().startsWith('representative_')
          ? 'representative'
          : null,
      imageStatus: imageStatus,
      imageNote: _cleanText(row?['image_note']?.toString()),
    );
  }

  ResolvedImagePresentation get _parentImagePresentation {
    final presentation = _resolveImagePresentationFromRecord(_cardContextData);
    if (presentation.isBlocked ||
        (presentation.displayImageUrl ?? '').isNotEmpty) {
      return presentation;
    }
    return resolveImagePresentationFromFields(
      imageUrl: _cleanText(widget.imageUrl),
      displayImageKind: presentation.isRepresentative
          ? presentation.displayImageKind
          : null,
      imageStatus: presentation.imageStatus,
      imageNote: presentation.imageNote,
    );
  }

  ResolvedImagePresentation get _cardImagePresentation {
    final selected = _selectedPrintingForDisplay;
    return resolvePrintingImagePresentation(
      parent: _parentImagePresentation,
      printing: selected?.imageFields,
      printingDisplayImageUrl: CanonImageUrlService.displayImageUrlFromRow(
        selected?.imageFields,
      ),
      showingParentFace: _imageFaces.isNotEmpty,
    );
  }

  String? _providerImageUrlFromRecord(Map<String, dynamic>? row) {
    if (row == null) {
      return null;
    }
    return resolveDisplayImageUrl(
      imageUrl: row['image_url'],
      imageAltUrl: row['image_alt_url'],
      representativeImageUrl: row['representative_image_url'],
    );
  }

  String? _providerImageUrlForPrinting(_CardDetailPrintingOption? printing) {
    if (printing == null) {
      return null;
    }
    final url = CanonImageUrlService.displayImageUrlFromRow(
      printing.imageFields,
    );
    final presentation = resolveImagePresentationFromFields(
      imageUrl: url,
      imageStatus: printing.imageFields['image_status']?.toString(),
    );
    return presentation.isBlocked ? null : url;
  }

  CatalogArtworkResolution get _cardArtworkResolution {
    if (_parentImagePresentation.isBlocked &&
        _cardImagePresentation.isBlocked) {
      final supplied = normalizeDisplayImageUrl(widget.imageUrl);
      return CatalogArtworkResolution(
        primaryImageUrl: isCollectorUploadedCardImage(supplied)
            ? supplied
            : null,
        fallbackImageUrl: null,
      );
    }
    final selectedPrinting = _selectedPrintingForDisplay;
    final selectedPrintingGvId = _cardImagePresentation.isBlocked
        ? ''
        : _cleanText(selectedPrinting?.printingGvId);
    final contextGvId = _cleanText(_cardContextData?['gv_id']);
    final gvId = selectedPrintingGvId.isNotEmpty
        ? selectedPrintingGvId
        : contextGvId.isNotEmpty
        ? contextGvId
        : _cleanText(widget.gvId);
    final selectedProviderImageUrl = selectedPrintingGvId.isNotEmpty
        ? _providerImageUrlForPrinting(selectedPrinting)
        : null;
    var catalogArtwork = resolveCatalogArtwork(
      gvId: gvId,
      providerImageUrl: selectedPrintingGvId.isNotEmpty
          ? selectedProviderImageUrl
          : _providerImageUrlFromRecord(_cardContextData) ??
                normalizeDisplayImageUrl(widget.fallbackImageUrl) ??
                normalizeDisplayImageUrl(widget.imageUrl),
    );
    if (selectedPrintingGvId.isNotEmpty &&
        catalogArtwork.fallbackImageUrl == null) {
      final parentGvId = contextGvId.isNotEmpty
          ? contextGvId
          : _cleanText(widget.gvId);
      if (parentGvId.isNotEmpty && parentGvId != selectedPrintingGvId) {
        final parentArtwork = resolveCatalogArtwork(
          gvId: parentGvId,
          providerImageUrl:
              _providerImageUrlFromRecord(_cardContextData) ??
              normalizeDisplayImageUrl(widget.fallbackImageUrl),
        );
        catalogArtwork = CatalogArtworkResolution(
          primaryImageUrl: catalogArtwork.primaryImageUrl,
          fallbackImageUrl:
              parentArtwork.primaryImageUrl ?? parentArtwork.fallbackImageUrl,
        );
      }
    }
    final suppliedImageUrl = normalizeDisplayImageUrl(widget.imageUrl);
    if (isCollectorUploadedCardImage(suppliedImageUrl)) {
      return CatalogArtworkResolution(
        primaryImageUrl: suppliedImageUrl,
        fallbackImageUrl:
            catalogArtwork.primaryImageUrl ?? catalogArtwork.fallbackImageUrl,
      );
    }
    return catalogArtwork;
  }

  String get _resolvedSetName {
    final contextSet = _extractRecord(_cardContextData?['sets']);
    final fromContext = _cleanText(contextSet?['name']);
    if (fromContext.isNotEmpty) {
      return fromContext;
    }
    return _cleanText(widget.setName);
  }

  String get _resolvedSetCode {
    final fromContext = _cleanText(_cardContextData?['set_code']);
    if (fromContext.isNotEmpty) {
      return fromContext;
    }
    return _cleanText(widget.setCode);
  }

  String get _resolvedCollectorNumber {
    final fromPlain = _cleanText(_cardContextData?['number_plain']);
    if (fromPlain.isNotEmpty) {
      return fromPlain;
    }

    final fromWidget = _cleanText(widget.number);
    if (fromWidget.isNotEmpty) {
      return fromWidget;
    }

    return _cleanText(_cardContextData?['number']);
  }

  String get _entrySurface {
    final value = _cleanText(widget.entrySurface);
    return value.isEmpty ? 'card_detail' : value;
  }

  String? get _collectorIdentityLine {
    final setRecord = _extractRecord(_cardContextData?['sets']);
    final printedTotal = setRecord?['printed_total'] is num
        ? (setRecord!['printed_total'] as num).toInt()
        : null;
    final printedSetAbbrev = _cleanText(
      setRecord?['printed_set_abbrev'],
    ).toUpperCase();
    final setPrefix = printedSetAbbrev.isNotEmpty
        ? printedSetAbbrev
        : _resolvedSetCode.toUpperCase();
    final collectorNumber = _resolvedCollectorNumber;

    final identityParts = <String>[
      if (setPrefix.isNotEmpty) setPrefix,
      if (collectorNumber.isNotEmpty)
        printedTotal != null
            ? '$collectorNumber/$printedTotal'
            : '#$collectorNumber',
    ];
    if (identityParts.isEmpty) {
      return null;
    }
    return identityParts.join(' ');
  }

  int get _relatedVersionDisplayCount {
    final fromPricing = (_priceData?['variant_count'] as num?)?.toInt();
    final fromLoaded = _relatedVersions.isEmpty
        ? 0
        : _relatedVersions.length + 1;
    if (fromPricing == null) {
      return fromLoaded;
    }
    return fromLoaded > fromPricing ? fromLoaded : fromPricing;
  }

  String? _formatReleaseDateLabel(dynamic rawValue) {
    final rawText = _cleanText(rawValue?.toString());
    if (rawText.isEmpty) {
      return null;
    }

    final parsed = DateTime.tryParse(rawText);
    if (parsed == null) {
      return rawText;
    }

    const months = <String>[
      'Jan',
      'Feb',
      'Mar',
      'Apr',
      'May',
      'Jun',
      'Jul',
      'Aug',
      'Sep',
      'Oct',
      'Nov',
      'Dec',
    ];
    final month = months[parsed.month - 1];
    return '$month ${parsed.day}, ${parsed.year}';
  }

  List<MapEntry<String, String>> _buildDetailEntries() {
    final entries = <MapEntry<String, String>>[];
    final illustrator = _cleanText(_cardContextData?['artist']);
    final variantKey = _cleanText(_cardContextData?['variant_key']);
    final variantLabel = formatVariantKey(variantKey);
    final printedIdentityModifier = _cleanText(
      _cardContextData?['printed_identity_modifier'],
    );
    final setRecord = _extractRecord(_cardContextData?['sets']);
    final printedTotal = setRecord?['printed_total'] is num
        ? (setRecord!['printed_total'] as num).toInt()
        : null;
    final releaseDate = _formatReleaseDateLabel(setRecord?['release_date']);

    if (illustrator.isNotEmpty) {
      entries.add(MapEntry('Illustrator', illustrator));
    }
    if (variantLabel != null) {
      entries.add(MapEntry('Variant', variantLabel));
    }
    if (printedIdentityModifier.isNotEmpty) {
      entries.add(
        MapEntry(
          'Printed Identity',
          formatPrintedIdentityModifier(printedIdentityModifier) ??
              printedIdentityModifier,
        ),
      );
    }
    if (printedTotal != null) {
      entries.add(MapEntry('Printed Total', '$printedTotal cards'));
    }
    if (releaseDate != null) {
      entries.add(MapEntry('Release Date', releaseDate));
    }

    return entries;
  }

  Future<void> _openOtherVersions() async {
    if (_relatedVersions.isEmpty) {
      return;
    }

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) {
        final theme = Theme.of(context);
        final colorScheme = theme.colorScheme;
        final versionsLabel = _relatedVersionDisplayCount.toString();

        return SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'Other Versions',
                  style: theme.textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w800,
                    letterSpacing: 0,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  '$versionsLabel total prints with this card name.',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colorScheme.onSurface.withValues(alpha: 0.72),
                  ),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  height: MediaQuery.sizeOf(context).height * 0.58,
                  child: ListView.separated(
                    shrinkWrap: true,
                    itemCount: _relatedVersions.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (context, index) {
                      final row = _relatedVersions[index];
                      final cardPrintId = _cleanText(row['id']);
                      final setRecord = _extractRecord(row['sets']);
                      final displayIdentity = resolveDisplayIdentityFromFields(
                        name: _cleanText(row['name']),
                        variantKey: _cleanText(row['variant_key']),
                        printedIdentityModifier: _cleanText(
                          row['printed_identity_modifier'],
                        ),
                        setIdentityModel: _cleanText(
                          setRecord?['identity_model'],
                        ),
                        setCode: _cleanText(row['set_code']),
                        number: _cleanText(row['number']),
                      );
                      final setName = _cleanText(setRecord?['name']);
                      final setCode = _cleanText(row['set_code']).toUpperCase();
                      final number = _cleanText(row['number_plain']).isNotEmpty
                          ? _cleanText(row['number_plain'])
                          : _cleanText(row['number']);
                      final rarity = _formatRarity(row['rarity']?.toString());
                      final imagePresentation =
                          _resolveImagePresentationFromRecord(row);
                      final artwork = resolveCatalogArtwork(
                        gvId: row['gv_id'],
                        providerImageUrl: _providerImageUrlFromRecord(row),
                      );
                      final ownershipState = _relatedVersionOwnershipState(
                        cardPrintId,
                      );
                      void openRelatedVersion() {
                        Navigator.of(context).pop();
                        Future<void>.delayed(
                          const Duration(milliseconds: 180),
                          () {
                            if (!mounted) {
                              return;
                            }
                            Navigator.of(this.context).push(
                              MaterialPageRoute<void>(
                                builder: (_) => CardDetailScreen(
                                  cardPrintId: _cleanText(row['id']),
                                  gvId: _cleanText(row['gv_id']),
                                  name: _cleanText(row['name']),
                                  setName: setName,
                                  setCode: setCode,
                                  number: number,
                                  rarity: rarity,
                                  imageUrl: artwork.primaryImageUrl,
                                  fallbackImageUrl: artwork.fallbackImageUrl,
                                ),
                              ),
                            );
                          },
                        );
                      }

                      return Material(
                        color: colorScheme.surface,
                        borderRadius: BorderRadius.circular(18),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(18),
                          onTap: openRelatedVersion,
                          child: Padding(
                            padding: const EdgeInsets.all(10),
                            child: Row(
                              children: [
                                SizedBox(
                                  width: 58,
                                  child: AspectRatio(
                                    aspectRatio: 2.5 / 3.5,
                                    child: CardSurfaceArtwork(
                                      label: displayIdentity.displayName,
                                      imageUrl: artwork.primaryImageUrl,
                                      fallbackImageUrl:
                                          artwork.fallbackImageUrl,
                                      borderRadius: 12,
                                      padding: const EdgeInsets.all(4),
                                      showZoomAffordance:
                                          artwork.primaryImageUrl != null,
                                      onViewDetails: openRelatedVersion,
                                      detailsLabel: 'View version',
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        displayIdentity.displayName,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: theme.textTheme.titleSmall
                                            ?.copyWith(
                                              fontWeight: FontWeight.w700,
                                            ),
                                      ),
                                      if ((displayIdentity.printedName ?? '')
                                          .isNotEmpty) ...[
                                        const SizedBox(height: 2),
                                        Text(
                                          displayIdentity.printedName!,
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: theme.textTheme.labelSmall
                                              ?.copyWith(
                                                color: colorScheme.onSurface
                                                    .withValues(alpha: 0.62),
                                                fontWeight: FontWeight.w600,
                                              ),
                                        ),
                                      ],
                                      const SizedBox(height: 3),
                                      Text(
                                        [
                                          if (setName.isNotEmpty) setName,
                                          if (setCode.isNotEmpty) setCode,
                                          if (number.isNotEmpty) '#$number',
                                          if (rarity.isNotEmpty) rarity,
                                        ].join(' • '),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: theme.textTheme.bodySmall
                                            ?.copyWith(
                                              color: colorScheme.onSurface
                                                  .withValues(alpha: 0.68),
                                            ),
                                      ),
                                      if (imagePresentation.compactBadgeLabel !=
                                          null) ...[
                                        const SizedBox(height: 6),
                                        _buildImageStatusBadge(
                                          theme: theme,
                                          colorScheme: colorScheme,
                                          label: imagePresentation
                                              .compactBadgeLabel!,
                                          strong: imagePresentation
                                              .isCollisionRepresentative,
                                        ),
                                      ],
                                    ],
                                  ),
                                ),
                                Column(
                                  mainAxisAlignment: MainAxisAlignment.center,
                                  crossAxisAlignment: CrossAxisAlignment.end,
                                  children: [
                                    SizedBox(
                                      height: 16,
                                      child: OwnershipSignal(
                                        ownershipState: ownershipState,
                                        textStyle: theme.textTheme.labelSmall
                                            ?.copyWith(
                                              color: colorScheme.onSurface
                                                  .withValues(alpha: 0.56),
                                              fontWeight: FontWeight.w700,
                                            ),
                                        labelBuilder: (state) =>
                                            state.ownedCount > 1
                                            ? '${state.ownedCount} copies'
                                            : 'In Vault',
                                      ),
                                    ),
                                    const SizedBox(height: 6),
                                    Icon(
                                      Icons.chevron_right_rounded,
                                      color: colorScheme.onSurface.withValues(
                                        alpha: 0.42,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: gvSystemUiStyle(Theme.of(context).brightness),
      child: Theme(
        data: buildGvRedesignV2Theme(brightness: Theme.of(context).brightness),
        child: Builder(
          builder: (context) {
            final theme = Theme.of(context);
            final colorScheme = theme.colorScheme;
            final collectionSections = <Widget>[
              _buildPrintingOptionsSection(theme, colorScheme),
              if (_variantOriginCopy != null)
                _buildVariantOriginSection(theme, colorScheme),
            ];
            final activitySections = <Widget>[
              _buildCommentsEntry(theme, colorScheme),
              if (kCardJourneysEnabled)
                _buildCardJourneySection(theme, colorScheme),
              if (_hasContactContext)
                _buildCollectorNetworkSection(theme, colorScheme),
            ];
            final overviewSections = <Widget>[
              _buildTrustRows(theme, colorScheme),
              if (_relatedVersions.isNotEmpty)
                _buildCardFamilySummary(theme, colorScheme),
              if (_buildDetailEntries().isNotEmpty)
                _buildCardDetailsSection(theme, colorScheme),
            ];
            final sections = switch (_selectedTab) {
              _CardDetailTab.overview => overviewSections,
              _CardDetailTab.collection => collectionSections,
              _CardDetailTab.activity => activitySections,
            };
            return Scaffold(
              body: SafeArea(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.fromLTRB(20, 6, 20, 28),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 840),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          _buildPageChrome(theme, colorScheme),
                          const SizedBox(height: 12),
                          _buildHeroPanel(theme, colorScheme),
                          const SizedBox(height: 18),
                          _buildDetailTabRail(theme, colorScheme),
                          const SizedBox(height: _sectionSpacing),
                          if (_selectedTab != _CardDetailTab.overview)
                            for (final section in sections) ...[
                              section,
                              const SizedBox(height: _sectionSpacing),
                            ],
                          Column(
                            key: _marketAnchor,
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              _buildPricingSection(theme, colorScheme),
                              const SizedBox(height: 12),
                              _buildPriceHistoryAction(theme, colorScheme),
                            ],
                          ),
                          const SizedBox(height: 18),
                          if (_selectedTab == _CardDetailTab.overview)
                            for (
                              var index = 0;
                              index < sections.length;
                              index++
                            ) ...[
                              if (index > 0)
                                const SizedBox(height: _sectionSpacing),
                              sections[index],
                            ],
                        ],
                      ),
                    ),
                  ),
                ),
              ),
              bottomNavigationBar: _buildActions(context, theme),
            );
          },
        ),
      ),
    );
  }

  Widget _buildDetailTabRail(ThemeData theme, ColorScheme colorScheme) {
    final reduceMotion = MediaQuery.disableAnimationsOf(context);
    return Row(
      children: [
        for (final tab in _CardDetailTab.values)
          Expanded(
            child: Semantics(
              button: true,
              selected: _selectedTab == tab,
              child: InkWell(
                onTap: () => setState(() => _selectedTab = tab),
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 44),
                  child: AnimatedContainer(
                    duration: reduceMotion
                        ? Duration.zero
                        : const Duration(milliseconds: 160),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      border: Border(
                        bottom: BorderSide(
                          width: _selectedTab == tab ? 2 : 1,
                          color: _selectedTab == tab
                              ? colorScheme.primary
                              : colorScheme.outlineVariant.withValues(
                                  alpha: 0.26,
                                ),
                        ),
                      ),
                    ),
                    child: Text(
                      switch (tab) {
                        _CardDetailTab.overview => 'Overview',
                        _CardDetailTab.collection => 'Collection',
                        _CardDetailTab.activity => 'Activity',
                      },
                      style: theme.textTheme.labelLarge?.copyWith(
                        color: _selectedTab == tab
                            ? colorScheme.primary
                            : colorScheme.onSurface.withValues(alpha: 0.62),
                        fontWeight: _selectedTab == tab
                            ? FontWeight.w800
                            : FontWeight.w600,
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }

  Widget _buildCommentsEntry(ThemeData theme, ColorScheme colorScheme) {
    return _buildSurface(
      colorScheme: colorScheme,
      padding: EdgeInsets.zero,
      child: ListTile(
        minTileHeight: 52,
        contentPadding: const EdgeInsets.symmetric(horizontal: 2),
        leading: const Icon(Icons.mode_comment_outlined),
        title: Text(
          'Comments',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        subtitle: const Text('Read or join the conversation'),
        trailing: const Icon(Icons.chevron_right_rounded),
        onTap: () => unawaited(_openCommentsSheet()),
      ),
    );
  }

  Widget _buildPageChrome(ThemeData theme, ColorScheme colorScheme) {
    return Row(
      children: [
        IconButton(
          tooltip: 'Back',
          onPressed: () => Navigator.of(context).maybePop(),
          icon: const Icon(Icons.chevron_left_rounded, size: 30),
        ),
        Expanded(
          child: Text(
            'Card details',
            textAlign: TextAlign.center,
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        PopupMenuButton<String>(
          tooltip: 'More card actions',
          onSelected: (value) {
            switch (value) {
              case 'comments':
                unawaited(_openCommentsSheet());
                break;
              case 'compare':
                _openCompareWorkspace();
                break;
              case 'share':
                unawaited(_shareCard());
                break;
              case 'tcgplayer':
                unawaited(_openTcgplayerSearch());
                break;
              case 'memory':
                unawaited(_openMemoryCapture());
                break;
              case 'sale':
                unawaited(_openSaleTerms());
                break;
              case 'want':
                unawaited(_toggleWant());
                break;
            }
          },
          itemBuilder: (_) => [
            const PopupMenuItem(
              value: 'comments',
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(Icons.mode_comment_outlined),
                title: Text('Comments'),
              ),
            ),
            if (_canCompare)
              const PopupMenuItem(
                value: 'compare',
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.compare_arrows_rounded),
                  title: Text('Compare'),
                ),
              ),
            const PopupMenuItem(
              value: 'share',
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(Icons.ios_share_outlined),
                title: Text('Share'),
              ),
            ),
            const PopupMenuItem(
              value: 'tcgplayer',
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(Icons.open_in_new_rounded),
                title: Text('Search TCGplayer'),
              ),
            ),
            if (_canOpenMemoryCapture)
              const PopupMenuItem(
                value: 'memory',
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.auto_awesome_motion_outlined),
                  title: Text('Share Memory'),
                ),
              ),
            if (_canOpenSaleListing)
              const PopupMenuItem(
                value: 'sale',
                child: ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(Icons.sell_outlined),
                  title: Text('Create sale card'),
                ),
              ),
            PopupMenuItem(
              value: 'want',
              enabled: !_wantLoading,
              child: ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(
                  _wantState.want
                      ? Icons.favorite_rounded
                      : Icons.favorite_border_rounded,
                ),
                title: Text(_wantState.want ? 'Remove from Wants' : 'Want'),
              ),
            ),
          ],
          icon: const Icon(Icons.more_vert_rounded),
        ),
      ],
    );
  }

  Widget _buildHeroPanel(ThemeData theme, ColorScheme colorScheme) {
    final presentation = _cardImagePresentation;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LayoutBuilder(
          builder: (context, constraints) {
            final artwork = SizedBox(width: 112, child: _buildHeroImage());
            final identity = _buildIdentitySection(theme, colorScheme);
            if (constraints.maxWidth < 320 ||
                MediaQuery.textScalerOf(context).scale(14) > 20) {
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [artwork, const SizedBox(height: 16), identity],
              );
            }
            return Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                artwork,
                const SizedBox(width: 16),
                Expanded(child: identity),
              ],
            );
          },
        ),
        if (presentation.compactBadgeLabel != null) ...[
          const SizedBox(height: 12),
          Align(
            alignment: Alignment.centerLeft,
            child: _buildImageStatusBadge(
              theme: theme,
              colorScheme: colorScheme,
              label:
                  presentation.detailBadgeLabel ??
                  presentation.compactBadgeLabel!,
              strong: presentation.isCollisionRepresentative,
            ),
          ),
        ],
        if (presentation.detailNote != null) ...[
          const SizedBox(height: 8),
          Text(
            presentation.detailNote!,
            style: theme.textTheme.bodySmall?.copyWith(
              color: colorScheme.onSurfaceVariant,
              height: 1.35,
            ),
          ),
        ],
      ],
    );
  }

  Widget _buildHeroImage() {
    final artwork = _cardArtworkResolution;
    final selectedFace = _imageFaces.isEmpty
        ? null
        : _imageFaces[_selectedImageFaceIndex.clamp(0, _imageFaces.length - 1)];
    final url = selectedFace?.imageUrl ?? artwork.primaryImageUrl ?? '';
    final fallbackUrl = selectedFace?.role == 'back'
        ? null
        : artwork.fallbackImageUrl;

    return LayoutBuilder(
      builder: (context, constraints) {
        final maxWidth = constraints.maxWidth;
        return Center(
          child: ConstrainedBox(
            constraints: BoxConstraints(maxWidth: maxWidth),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                AspectRatio(
                  aspectRatio: 2.5 / 3.5,
                  child: CardSurfaceArtwork(
                    label: selectedFace == null
                        ? _displayTitle
                        : '$_displayTitle, ${selectedFace.label}',
                    imageUrl: url,
                    fallbackImageUrl: fallbackUrl,
                    borderRadius: GvRadii.artwork,
                    padding: EdgeInsets.zero,
                    frame: CardArtworkFrame.none,
                    showShadow: false,
                    showZoomAffordance: url.isNotEmpty,
                  ),
                ),
                if (_imageFaces.length > 1) ...[
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: Wrap(
                      spacing: 4,
                      runSpacing: 4,
                      children: [
                        for (var index = 0; index < _imageFaces.length; index++)
                          Semantics(
                            selected: index == _selectedImageFaceIndex,
                            child: TextButton(
                              style: TextButton.styleFrom(
                                minimumSize: const Size(44, 44),
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 6,
                                ),
                              ),
                              onPressed: () => setState(
                                () => _selectedImageFaceIndex = index,
                              ),
                              child: Text(_imageFaces[index].label),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
          ),
        );
      },
    );
  }

  Widget _buildImageStatusBadge({
    required ThemeData theme,
    required ColorScheme colorScheme,
    required String label,
    required bool strong,
  }) {
    final backgroundColor = strong
        ? colorScheme.tertiaryContainer.withValues(alpha: 0.94)
        : colorScheme.surface.withValues(alpha: 0.96);
    final borderColor = strong
        ? colorScheme.tertiary.withValues(alpha: 0.22)
        : colorScheme.outline.withValues(alpha: 0.12);
    final textColor = strong
        ? colorScheme.onTertiaryContainer
        : colorScheme.onSurface.withValues(alpha: 0.78);

    return DecoratedBox(
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: borderColor),
      ),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
        child: Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: textColor,
            fontWeight: FontWeight.w800,
            letterSpacing: 0.2,
          ),
        ),
      ),
    );
  }

  Widget _buildIdentitySection(ThemeData theme, ColorScheme colorScheme) {
    final setName = _resolvedSetName;
    final setCode = _resolvedSetCode.toUpperCase();
    final collectorIdentity = _collectorIdentityLine;
    final resolvedRarity = _cleanText(
      (_cardContextData == null ? null : _cardContextData!['rarity'])
          ?.toString(),
    );
    final rarity = _formatRarity(
      resolvedRarity.isNotEmpty ? resolvedRarity : widget.rarity,
    );
    final metaParts = <String>[
      if (setName.isNotEmpty) setName,
      if (_resolvedCollectorNumber.isNotEmpty) '#$_resolvedCollectorNumber',
      if (rarity.isNotEmpty) rarity,
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          _displayTitle,
          style: theme.textTheme.headlineMedium?.copyWith(
            fontWeight: FontWeight.w800,
            height: 1.04,
          ),
        ),
        if ((_displayIdentity.printedName ?? '').isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            _displayIdentity.printedName!,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.titleSmall?.copyWith(
              color: colorScheme.primary.withValues(alpha: 0.82),
              fontWeight: FontWeight.w600,
            ),
          ),
        ],
        if (metaParts.isNotEmpty || collectorIdentity != null) ...[
          const SizedBox(height: 5),
          Text(
            metaParts.isNotEmpty
                ? metaParts.join(' · ')
                : collectorIdentity ?? '',
            style: theme.textTheme.bodyMedium?.copyWith(
              fontWeight: FontWeight.w500,
              color: colorScheme.onSurface.withValues(alpha: 0.74),
              height: 1.25,
            ),
          ),
        ],
        if (collectorIdentity != null && metaParts.isNotEmpty) ...[
          const SizedBox(height: 3),
          Text(
            collectorIdentity,
            style: theme.textTheme.bodySmall?.copyWith(
              fontWeight: FontWeight.w500,
              color: colorScheme.onSurface.withValues(alpha: 0.58),
              height: 1.2,
            ),
          ),
        ],
        if (setName.isNotEmpty || _hasExactCopyContext) ...[
          const SizedBox(height: 13),
          Wrap(
            spacing: 18,
            runSpacing: 8,
            children: [
              if (setName.isNotEmpty)
                _buildTextNavCue(
                  label: 'Set',
                  onTap: setCode.isNotEmpty ? _openSetDetail : null,
                  theme: theme,
                  colorScheme: colorScheme,
                ),
              if (_hasExactCopyContext)
                _buildTextNavCue(
                  label: 'Copy',
                  onTap: _openExactCopy,
                  theme: theme,
                  colorScheme: colorScheme,
                ),
            ],
          ),
        ],
        PokemonPlayableBadge(
          cardPrintId: widget.cardPrintId,
          padding: const EdgeInsets.only(top: 6),
        ),
      ],
    );
  }

  Widget _buildTextNavCue({
    required String label,
    required VoidCallback? onTap,
    required ThemeData theme,
    required ColorScheme colorScheme,
  }) {
    final child = Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(
          label,
          style: theme.textTheme.labelLarge?.copyWith(
            color: onTap == null
                ? colorScheme.onSurface.withValues(alpha: 0.46)
                : colorScheme.onSurface,
            fontWeight: FontWeight.w700,
          ),
        ),
        const SizedBox(width: 3),
        Icon(
          Icons.chevron_right_rounded,
          size: 17,
          color: colorScheme.onSurface.withValues(alpha: 0.54),
        ),
      ],
    );

    if (onTap == null) {
      return child;
    }

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 4),
        child: child,
      ),
    );
  }

  Widget _buildSurface({
    required ColorScheme colorScheme,
    required Widget child,
    EdgeInsetsGeometry padding = const EdgeInsets.all(14),
    bool soft = false,
  }) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Divider(
          height: 1,
          thickness: 1,
          color: colorScheme.outlineVariant.withValues(alpha: 0.24),
        ),
        Padding(padding: padding, child: child),
      ],
    );
  }

  Widget _buildSectionLabel(
    String label,
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    return Text(
      label.toUpperCase(),
      style: theme.textTheme.labelMedium?.copyWith(
        fontWeight: FontWeight.w700,
        letterSpacing: 0.8,
        color: colorScheme.onSurface.withValues(alpha: 0.58),
      ),
    );
  }

  Widget _buildInfoChip({
    required String label,
    required Color tint,
    required ThemeData theme,
    IconData? icon,
  }) {
    return Container(
      constraints: const BoxConstraints(minHeight: 28),
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: tint.withValues(alpha: 0.11),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: tint.withValues(alpha: 0.24)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: tint),
            const SizedBox(width: 6),
          ],
          Text(
            label,
            style: theme.textTheme.labelSmall?.copyWith(
              fontWeight: FontWeight.w600,
              color: tint,
              height: 1.0,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildMetadataRow({
    required String label,
    required String value,
    required ThemeData theme,
    required ColorScheme colorScheme,
  }) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SizedBox(
          width: 104,
          child: Text(
            label,
            style: theme.textTheme.labelMedium?.copyWith(
              color: colorScheme.onSurface.withValues(alpha: 0.58),
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: label == 'Illustrator'
              ? Semantics(
                  link: true,
                  child: TextButton(
                    style: TextButton.styleFrom(
                      alignment: Alignment.centerLeft,
                      padding: EdgeInsets.zero,
                    ),
                    onPressed: () => Navigator.of(
                      context,
                    ).pushNamed('/search', arguments: value),
                    child: Text(
                      value,
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: colorScheme.primary,
                        decoration: TextDecoration.underline,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                )
              : Text(
                  value,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: FontWeight.w700,
                    height: 1.2,
                  ),
                ),
        ),
      ],
    );
  }

  Widget _buildFlowDivider(ColorScheme colorScheme) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Divider(
        height: 1,
        thickness: 1,
        color: colorScheme.outlineVariant.withValues(alpha: 0.24),
      ),
    );
  }

  Widget _buildCollectorNetworkSection(
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    if (!_hasContactContext) {
      return const SizedBox.shrink();
    }

    return _buildSurface(
      colorScheme: colorScheme,
      soft: true,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionLabel('Collector', theme, colorScheme),
          const SizedBox(height: 6),
          Text(
            _cleanText(widget.contactOwnerDisplayName),
            style: theme.textTheme.titleSmall?.copyWith(
              fontWeight: FontWeight.w700,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            'Message this collector about this card.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: colorScheme.onSurface.withValues(alpha: 0.68),
            ),
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: ContactOwnerButton(
                  vaultItemInstanceId: _cleanText(
                    widget.contactVaultItemInstanceId,
                  ),
                  vaultItemId: _cleanText(widget.contactVaultItemId),
                  cardPrintId: widget.cardPrintId,
                  ownerUserId: widget.contactOwnerUserId,
                  ownerDisplayName: _cleanText(widget.contactOwnerDisplayName),
                  cardName: _marketSearchName,
                  intent: widget.contactIntent,
                ),
              ),
              const SizedBox(width: 8),
              TextButton(
                onPressed: () {
                  Navigator.of(context).push(
                    MaterialPageRoute<void>(
                      builder: (_) => const NetworkInboxScreen(),
                    ),
                  );
                },
                child: const Text('Messages'),
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildCardJourneySection(ThemeData theme, ColorScheme colorScheme) {
    final overview = _journeyOverview;

    if (supabase.auth.currentUser == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionLabel('Around this card', theme, colorScheme),
          const SizedBox(height: 8),
          Text(
            'Sign in to see collector activity.',
            style: theme.textTheme.bodyMedium?.copyWith(
              color: colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 4),
          TextButton.icon(
            onPressed: () async {
              await Navigator.of(context).push<bool>(
                MaterialPageRoute(
                  builder: (_) => const SignInContinuationScreen(
                    destinationLabel: 'see collector activity',
                  ),
                ),
              );
              if (mounted) {
                setState(() {});
                if (supabase.auth.currentUser != null) {
                  unawaited(_loadJourneyOverview());
                }
              }
            },
            icon: const Icon(Icons.login_rounded, size: 18),
            label: const Text('Sign in to view activity'),
          ),
        ],
      );
    }

    if (_journeyLoading && overview == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionLabel('Around this card', theme, colorScheme),
          const SizedBox(height: 9),
          const _CardDetailSkeletonBlock(width: 232, height: 12),
          const SizedBox(height: 8),
          const _CardDetailSkeletonBlock(width: 164, height: 10),
        ],
      );
    }

    if (_journeyError != null && overview == null) {
      return const SizedBox.shrink();
    }

    if (overview == null || overview.snapshot.isEmpty) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionLabel('Around this card', theme, colorScheme),
          const SizedBox(height: 10),
          Row(
            children: [
              Icon(
                Icons.explore_outlined,
                size: 18,
                color: colorScheme.onSurface.withValues(alpha: 0.40),
              ),
              const SizedBox(width: 9),
              Expanded(
                child: Text(
                  'You could be the first to vault this card.',
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colorScheme.onSurface.withValues(alpha: 0.55),
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                    height: 1.25,
                  ),
                ),
              ),
            ],
          ),
        ],
      );
    }

    final moments = overview.moments.take(5).toList(growable: false);

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildSectionLabel('Around this card', theme, colorScheme),
        const SizedBox(height: 11),
        _buildJourneySnapshotRow(overview, theme, colorScheme),
        if (moments.isNotEmpty) ...[
          const SizedBox(height: 13),
          for (var index = 0; index < moments.length; index++) ...[
            if (index > 0) _buildJourneyHairline(colorScheme),
            _buildJourneyMomentRow(moments[index], theme, colorScheme),
          ],
          if (overview.snapshot.momentCount > moments.length) ...[
            const SizedBox(height: 8),
            TextButton(
              onPressed: () => _openJourneyMomentsSheet(overview),
              style: TextButton.styleFrom(
                padding: EdgeInsets.zero,
                minimumSize: const Size(0, 32),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                alignment: Alignment.centerLeft,
              ),
              child: Text(
                'See all ${overview.snapshot.momentCount} moments >',
                style: theme.textTheme.labelMedium?.copyWith(
                  color: const Color(0xFF82B4EE),
                  fontSize: 12.5,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ),
          ],
        ],
        if (overview.geography.length >= 2) ...[
          const SizedBox(height: 14),
          _buildJourneyGeography(overview.geography, theme, colorScheme),
        ],
      ],
    );
  }

  Widget _buildJourneySnapshotRow(
    CardJourneyOverview overview,
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    final snapshot = overview.snapshot;
    final snapshotLine = _buildJourneySnapshotLine(snapshot);
    return Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: () => _openJourneyCollectorsSheet(snapshot),
        borderRadius: BorderRadius.circular(12),
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: Row(
            children: [
              _buildJourneyAvatarStack(
                overview.collectorPreview,
                theme,
                colorScheme,
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(
                        text: snapshotLine.ownerSegment,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      for (final segment in snapshotLine.trailingSegments)
                        TextSpan(text: ' · $segment'),
                    ],
                  ),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: colorScheme.onSurface.withValues(alpha: 0.84),
                    fontSize: 13.5,
                    fontWeight: FontWeight.w500,
                    height: 1.24,
                  ),
                ),
              ),
              const SizedBox(width: 7),
              Icon(
                Icons.chevron_right_rounded,
                size: 20,
                color: colorScheme.onSurface.withValues(alpha: 0.42),
              ),
            ],
          ),
        ),
      ),
    );
  }

  _JourneySnapshotLine _buildJourneySnapshotLine(CardJourneySnapshot snapshot) {
    final ownerSegment =
        '${snapshot.ownerCollectorCount} '
        '${snapshot.ownerCollectorCount == 1 ? 'collector' : 'collectors'} '
        '${snapshot.ownerCollectorCount == 1 ? 'owns' : 'own'} this';
    final trailingSegments = <String>[
      if (snapshot.tradeCollectorCount > 0)
        '${snapshot.tradeCollectorCount} for trade',
      if (snapshot.saleCollectorCount > 0)
        '${snapshot.saleCollectorCount} for sale',
      if (snapshot.wantCollectorCount == 1)
        '1 collector wants a copy'
      else if (snapshot.wantCollectorCount > 1)
        '${snapshot.wantCollectorCount} want a copy',
    ];
    return _JourneySnapshotLine(
      ownerSegment: ownerSegment,
      trailingSegments: trailingSegments,
    );
  }

  Widget _buildJourneyAvatarStack(
    List<CardJourneyCollector> collectors,
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    const avatarSize = 26.0;
    const overlap = 8.0;
    final visible = collectors.take(3).toList(growable: false);
    final width = visible.isEmpty
        ? avatarSize
        : avatarSize + ((visible.length - 1) * (avatarSize - overlap));

    if (visible.isEmpty) {
      return _JourneyAvatar(
        size: avatarSize,
        initials: '?',
        imageUrl: '',
        ringColor: colorScheme.surface,
      );
    }

    return SizedBox(
      width: width,
      height: avatarSize,
      child: Stack(
        children: [
          for (var index = 0; index < visible.length; index++)
            Positioned(
              left: index * (avatarSize - overlap),
              child: _JourneyAvatar(
                size: avatarSize,
                initials: _initialsFor(visible[index].ownerDisplayName),
                imageUrl: visible[index].ownerAvatarPath,
                ringColor: colorScheme.surface,
              ),
            ),
        ],
      ),
    );
  }

  Widget _buildJourneyMomentRow(
    CardJourneyMoment moment,
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    final isCompletion = moment.isCompletion;
    final iconColor = isCompletion
        ? const Color(0xFF8FCBA0)
        : colorScheme.onSurface.withValues(alpha: 0.50);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Padding(
            padding: const EdgeInsets.only(top: 1),
            child: Icon(
              isCompletion
                  ? Icons.flag_rounded
                  : Icons.add_circle_outline_rounded,
              size: 15,
              color: iconColor,
            ),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Text(
              moment.momentLine,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurface.withValues(alpha: 0.78),
                fontSize: 13,
                fontWeight: FontWeight.w500,
                height: 1.28,
              ),
            ),
          ),
          const SizedBox(width: 10),
          Text(
            CardEngagementService.formatRelativeTime(moment.createdAt),
            textAlign: TextAlign.right,
            style: theme.textTheme.labelSmall?.copyWith(
              color: colorScheme.onSurface.withValues(alpha: 0.40),
              fontSize: 11.5,
              fontWeight: FontWeight.w600,
              height: 1.1,
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildJourneyGeography(
    List<CardJourneyGeographyArea> areas,
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'RECENT PUBLIC ACTIVITY',
          style: theme.textTheme.labelSmall?.copyWith(
            color: colorScheme.onSurface.withValues(alpha: 0.50),
            fontSize: 10.5,
            fontWeight: FontWeight.w700,
            letterSpacing: 0.8,
          ),
        ),
        const SizedBox(height: 8),
        Wrap(
          spacing: 7,
          runSpacing: 7,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Icon(
              Icons.location_on_outlined,
              size: 16,
              color: colorScheme.onSurface.withValues(alpha: 0.50),
            ),
            for (final area in areas)
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 6,
                ),
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.055),
                  borderRadius: BorderRadius.circular(999),
                ),
                child: Text(
                  '${area.areaLabel} · ${area.collectorCount}',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: colorScheme.onSurface.withValues(alpha: 0.72),
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    height: 1.0,
                  ),
                ),
              ),
          ],
        ),
      ],
    );
  }

  Widget _buildJourneyHairline(ColorScheme colorScheme) {
    return Divider(
      height: 1,
      thickness: 0.5,
      color: Colors.white.withValues(alpha: 0.10),
    );
  }

  Future<void> _openJourneyCollectorsSheet(CardJourneySnapshot snapshot) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) => _CardJourneyCollectorsSheet(
        service: _journeyService,
        cardPrintId: widget.cardPrintId,
        cardName: _marketSearchName,
        snapshot: snapshot,
      ),
    );
  }

  Future<void> _openJourneyMomentsSheet(CardJourneyOverview overview) async {
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: Colors.transparent,
      builder: (sheetContext) => _CardJourneyMomentsSheet(
        service: _journeyService,
        cardPrintId: widget.cardPrintId,
        cardName: _marketSearchName,
        initialMoments: overview.moments,
      ),
    );
  }

  void _viewSelectedMarket() {
    final target = _marketAnchor.currentContext;
    if (target == null) return;
    Scrollable.ensureVisible(
      target,
      alignment: .05,
      duration: MediaQuery.disableAnimationsOf(context)
          ? Duration.zero
          : const Duration(milliseconds: 240),
    );
  }

  Widget _buildPrintingOptionsSection(
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    final picker = CardPrintingPicker(
      choices: [
        for (final option in _printingOptions)
          CardPrintingChoice(
            id: option.id,
            label: option.finishName,
            publicId: option.printingGvId,
          ),
      ],
      selectedId: _hasExplicitPrintingContext ? _selectedCardPrintingId : null,
      loading: _printingOptionsLoading,
      onRetry: () => unawaited(_loadCardContext()),
      onSelected: (id) => _selectPrinting(
        _printingOptions.firstWhere((option) => option.id == id),
      ),
      onViewMarket: _viewSelectedMarket,
    );
    final ownedCount = _ownershipState?.ownedCount ?? _managedOwnedCount ?? 0;
    if (ownedCount < 1) return picker;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        picker,
        const SizedBox(height: 8),
        FilledButton.tonalIcon(
          onPressed: _addingToVault || _printingOptionsLoading
              ? null
              : _addToVault,
          icon: _buildPrimaryActionIcon(Icons.add_rounded),
          label: Text(_addingToVault ? 'Opening review…' : 'Add another copy'),
        ),
      ],
    );
  }

  Widget _buildVariantOriginSection(ThemeData theme, ColorScheme colorScheme) {
    final copy = _variantOriginCopy;
    if (copy == null) {
      return const SizedBox.shrink();
    }

    final sourceUrls = copy.sourceUrls.take(4).toList(growable: false);

    return _buildSurface(
      colorScheme: colorScheme,
      soft: true,
      padding: const EdgeInsets.all(14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _buildSectionLabel('Variant Origin', theme, colorScheme),
                    const SizedBox(height: 5),
                    Text(
                      copy.familyLabel,
                      style: theme.textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 10),
              _buildInfoChip(
                label: copy.confidence.isEmpty
                    ? 'Source backed'
                    : '${copy.confidence[0].toUpperCase()}${copy.confidence.substring(1)} confidence',
                icon: Icons.verified_outlined,
                tint: colorScheme.primary,
                theme: theme,
              ),
            ],
          ),
          const SizedBox(height: 12),
          _buildVariantOriginTextBlock(
            title: 'Why it exists',
            body: copy.whyItExists,
            theme: theme,
            colorScheme: colorScheme,
          ),
          const SizedBox(height: 10),
          _buildVariantOriginTextBlock(
            title: 'Why collectors care',
            body: copy.whyCollectorsCare,
            theme: theme,
            colorScheme: colorScheme,
          ),
          if (copy.howToIdentify.isNotEmpty) ...[
            const SizedBox(height: 10),
            _buildVariantOriginTextBlock(
              title: 'How to identify it',
              body: copy.howToIdentify,
              theme: theme,
              colorScheme: colorScheme,
            ),
          ],
          const SizedBox(height: 8),
          Theme(
            data: theme.copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              tilePadding: EdgeInsets.zero,
              childrenPadding: EdgeInsets.zero,
              dense: true,
              title: Text(
                'Source-backed modeling',
                style: theme.textTheme.labelLarge?.copyWith(
                  fontWeight: FontWeight.w800,
                  color: colorScheme.onSurface.withValues(alpha: 0.78),
                ),
              ),
              children: [
                Align(
                  alignment: Alignment.centerLeft,
                  child: Text(
                    copy.grookaiRule,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: colorScheme.onSurface.withValues(alpha: 0.72),
                      height: 1.35,
                    ),
                  ),
                ),
                if (sourceUrls.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  for (var index = 0; index < sourceUrls.length; index++) ...[
                    if (index > 0) const SizedBox(height: 6),
                    _buildVariantOriginSourceLink(
                      url: sourceUrls[index],
                      theme: theme,
                      colorScheme: colorScheme,
                    ),
                  ],
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildVariantOriginTextBlock({
    required String title,
    required String body,
    required ThemeData theme,
    required ColorScheme colorScheme,
  }) {
    if (body.isEmpty) {
      return const SizedBox.shrink();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          title,
          style: theme.textTheme.labelMedium?.copyWith(
            color: colorScheme.onSurface.withValues(alpha: 0.62),
            fontWeight: FontWeight.w800,
          ),
        ),
        const SizedBox(height: 3),
        Text(
          body,
          style: theme.textTheme.bodyMedium?.copyWith(
            color: colorScheme.onSurface.withValues(alpha: 0.84),
            height: 1.35,
            fontWeight: FontWeight.w500,
          ),
        ),
      ],
    );
  }

  Widget _buildVariantOriginSourceLink({
    required String url,
    required ThemeData theme,
    required ColorScheme colorScheme,
  }) {
    final uri = Uri.tryParse(url);
    final label = uri != null && uri.host.isNotEmpty ? uri.host : url;

    return Align(
      alignment: Alignment.centerLeft,
      child: TextButton.icon(
        onPressed: () => _openVariantOriginSource(url),
        style: TextButton.styleFrom(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
          minimumSize: const Size(0, 32),
          tapTargetSize: MaterialTapTargetSize.shrinkWrap,
        ),
        icon: const Icon(Icons.open_in_new_rounded, size: 15),
        label: Text(
          label,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: theme.textTheme.labelMedium?.copyWith(
            color: colorScheme.primary,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
    );
  }

  Widget _buildTrustRows(ThemeData theme, ColorScheme colorScheme) {
    final rows = <Widget>[];
    final ownershipState = _ownershipState;

    if (_ownershipLoading && ownershipState == null) {
      rows.add(
        _buildTrustRow(
          icon: Icons.inventory_2_outlined,
          label: 'Checking your vault',
          actionLabel: null,
          onAction: null,
          theme: theme,
          colorScheme: colorScheme,
        ),
      );
    } else if (ownershipState?.owned == true || _hasVaultContext) {
      final ownedCount = ownershipState?.ownedCount ?? widget.quantity ?? 1;
      rows.add(
        _buildTrustRow(
          icon: Icons.inventory_2_outlined,
          label: 'Your collection',
          actionLabel: ownedCount > 1 ? '$ownedCount copies' : '1 copy',
          onAction: _openResolvedOwnedCopy,
          theme: theme,
          colorScheme: colorScheme,
        ),
      );
    }

    if (_canOpenPublicExactCopy || _hasExactCopyContext) {
      rows.add(
        _buildTrustRow(
          icon: Icons.verified_outlined,
          label: 'Copy on file',
          actionLabel: 'Open copy',
          onAction: _canOpenPublicExactCopy
              ? _openPublicExactCopy
              : _openExactCopy,
          theme: theme,
          colorScheme: colorScheme,
        ),
      );
    }

    if (rows.isEmpty) {
      return const SizedBox.shrink();
    }

    return Column(
      children: [
        for (var index = 0; index < rows.length; index++) ...[
          if (index > 0) _buildFlowDivider(colorScheme),
          rows[index],
        ],
      ],
    );
  }

  Widget _buildCardFamilySummary(ThemeData theme, ColorScheme colorScheme) {
    return Column(
      children: [
        _buildFlowDivider(colorScheme),
        InkWell(
          onTap: _openOtherVersions,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 12),
            child: Row(
              children: [
                Icon(
                  Icons.style_outlined,
                  size: 19,
                  color: colorScheme.onSurface.withValues(alpha: 0.74),
                ),
                const SizedBox(width: 11),
                Expanded(
                  child: Text(
                    'Card family',
                    style: theme.textTheme.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                Text(
                  '$_relatedVersionDisplayCount versions',
                  style: theme.textTheme.labelLarge?.copyWith(
                    color: colorScheme.onSurface.withValues(alpha: 0.64),
                  ),
                ),
                const SizedBox(width: 2),
                Icon(
                  Icons.chevron_right_rounded,
                  color: colorScheme.onSurface.withValues(alpha: 0.42),
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildTrustRow({
    required IconData icon,
    required String label,
    required String? actionLabel,
    required VoidCallback? onAction,
    required ThemeData theme,
    required ColorScheme colorScheme,
  }) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 9),
      child: Row(
        children: [
          Icon(
            icon,
            size: 19,
            color: colorScheme.onSurface.withValues(alpha: 0.74),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Text(
              label,
              style: theme.textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: colorScheme.onSurface.withValues(alpha: 0.9),
              ),
            ),
          ),
          if (actionLabel != null && onAction != null)
            TextButton(
              onPressed: onAction,
              style: TextButton.styleFrom(
                padding: const EdgeInsets.symmetric(horizontal: 4),
                minimumSize: const Size(0, 32),
                tapTargetSize: MaterialTapTargetSize.shrinkWrap,
              ),
              child: Text('$actionLabel  >'),
            ),
        ],
      ),
    );
  }

  Widget _buildCardDetailsSection(ThemeData theme, ColorScheme colorScheme) {
    final detailEntries = _buildDetailEntries();
    if (detailEntries.isEmpty) {
      return const SizedBox.shrink();
    }

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _buildSectionLabel('Details', theme, colorScheme),
        const SizedBox(height: 7),
        for (var index = 0; index < detailEntries.length; index++) ...[
          if (index > 0) _buildFlowDivider(colorScheme),
          _buildMetadataRow(
            label: detailEntries[index].key,
            value: detailEntries[index].value,
            theme: theme,
            colorScheme: colorScheme,
          ),
        ],
      ],
    );
  }

  Future<void> _openMarketHistory() async {
    final printing = _selectedPrintingOption;
    final printingId = _cleanText(printing?.id);
    if (printing == null ||
        printingId.isEmpty ||
        !_hasExplicitPrintingContext ||
        supabase.auth.currentUser == null) {
      return;
    }
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      backgroundColor: Colors.transparent,
      builder: (_) => CardMarketHistorySheet(
        cardName: _marketSearchName,
        printingLabel: printing.finishName,
        cardPrintingId: printingId,
        loadPersonalSales: (cardPrintingId) =>
            CardPersonalSalesService(supabase).loadForPrinting(cardPrintingId),
        openSoldSearch: () => _openEbaySoldSearch(printing),
      ),
    );
  }

  Future<void> _openEbaySoldSearch(_CardDetailPrintingOption? printing) async {
    final uri = buildEbaySoldSearchUri(
      cardName: _marketSearchName,
      setName: _resolvedSetName,
      collectorNumber: _resolvedCollectorNumber,
      finish: printing?.finishName,
    );
    await launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  Future<void> _openTcgplayerSearch() async {
    final reference = SalesCardReference(
      name: _displayTitle,
      setName: _resolvedSetName,
      number: _resolvedCollectorNumber,
      productId: _cleanText(_cardContextData?['tcgplayer_id']).isEmpty
          ? null
          : _cleanText(_cardContextData?['tcgplayer_id']),
    );
    await launchUrl(reference.uri, mode: LaunchMode.externalApplication);
  }

  void _selectPrinting(_CardDetailPrintingOption option) {
    if (_selectedCardPrintingId == option.id && _hasExplicitPrintingContext) {
      return;
    }
    setState(() {
      _setPriceScope(option.id);
      _printingSelectionTouched = true;
    });
    unawaited(_loadPricing());
  }

  Future<void> _chooseMarketFinish() async {
    final selected = await showModalBottomSheet<_CardDetailPrintingOption>(
      context: context,
      showDragHandle: true,
      isScrollControlled: true,
      builder: (sheetContext) => SafeArea(
        top: false,
        child: ListView(
          shrinkWrap: true,
          children: [
            ListTile(
              title: Text(_displayTitle),
              subtitle: const Text('Choose the printing on your copy'),
            ),
            for (final option in _printingOptions)
              ListTile(
                title: Text(option.finishName),
                selected:
                    _hasExplicitPrintingContext &&
                    option.id == _selectedCardPrintingId,
                trailing: option.id == _selectedCardPrintingId
                    ? const Icon(Icons.check_rounded)
                    : null,
                onTap: () => Navigator.pop(sheetContext, option),
              ),
          ],
        ),
      ),
    );
    if (!mounted || selected == null) return;
    _selectPrinting(selected);
  }

  Widget _buildPriceHistoryAction(ThemeData theme, ColorScheme colorScheme) {
    final printing = _selectedPrintingForDisplay;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_printingOptions.length > 1 ||
            (_printingOptions.isNotEmpty && printing == null))
          Align(
            alignment: Alignment.centerLeft,
            child: OutlinedButton.icon(
              onPressed: _chooseMarketFinish,
              icon: const Icon(Icons.tune_rounded, size: 18),
              label: Text(
                printing == null
                    ? 'Choose finish'
                    : 'Finish · ${printing.finishName}',
              ),
            ),
          ),
        if (printing == null)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Text(
              _printingOptionsLoading
                  ? 'Loading verified finishes…'
                  : _printingOptions.isEmpty
                  ? 'Exact printing is unavailable. Marketplace links need a verified finish.'
                  : 'Choose a finish to open marketplace listings.',
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurfaceVariant,
              ),
            ),
          )
        else ...[
          CardMarketplaceSheet(
            key: ValueKey('market-${widget.cardPrintId}-${printing.id}'),
            inline: true,
            cardPrintId: widget.cardPrintId,
            cardPrintingId: printing.id,
            identity: _displayTitle,
            imageUrl: _cardImagePresentation.displayImageUrl,
            contextLabel: '$_resolvedSetName · $_resolvedCollectorNumber',
            condition: widget.condition,
          ),
          const SizedBox(height: 16),
          EbayListingLinks(
            outlined: true,
            cardName: _marketSearchName,
            setName: _resolvedSetName,
            collectorNumber: _resolvedCollectorNumber,
            finish: printing.finishName,
          ),
          if (supabase.auth.currentUser != null)
            Align(
              alignment: Alignment.centerLeft,
              child: TextButton.icon(
                onPressed: _openMarketHistory,
                icon: const Icon(Icons.show_chart_rounded, size: 18),
                label: const Text('View price history'),
              ),
            ),
        ],
      ],
    );
  }

  Widget _buildPricingSection(ThemeData theme, ColorScheme colorScheme) {
    if (_priceLoading && _priceData == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionLabel('TCGPlayer Market', theme, colorScheme),
          const SizedBox(height: 7),
          Row(
            children: [
              const _CardDetailSkeletonBlock(width: 132, height: 24),
              const SizedBox(width: 10),
              const _CardDetailSkeletonBlock(width: 82, height: 12),
            ],
          ),
          const SizedBox(height: 7),
          const _CardDetailSkeletonBlock(width: 192, height: 10),
        ],
      );
    }

    if (_priceError != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionLabel('TCGPlayer Market', theme, colorScheme),
          const SizedBox(height: 5),
          Text(
            _priceError!,
            style: theme.textTheme.bodySmall?.copyWith(
              color: colorScheme.error,
            ),
          ),
          const SizedBox(height: 4),
          TextButton.icon(
            onPressed: _priceLoading ? null : _loadPricing,
            style: TextButton.styleFrom(
              padding: EdgeInsets.zero,
              minimumSize: const Size(0, 30),
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            icon: const Icon(Icons.refresh, size: 16),
            label: const Text('Retry'),
          ),
        ],
      );
    }

    if (_priceData == null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _buildSectionLabel('TCGPlayer Market', theme, colorScheme),
          const SizedBox(height: 5),
          Text(
            'No pricing data available',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            _hasExplicitPrintingContext && _selectedPrintingOption == null
                ? 'The linked printing is unavailable. Choose a confirmed variant.'
                : 'Pricing for this card is not available yet.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: colorScheme.onSurface.withValues(alpha: 0.58),
            ),
          ),
        ],
      );
    }

    final data = _priceData!;
    final marketClose = (data['market_close'] as num?)?.toDouble();
    final lowPrice = (data['low_price'] as num?)?.toDouble();
    final midPrice = (data['mid_price'] as num?)?.toDouble();
    final highPrice = (data['high_price'] as num?)?.toDouble();
    final directLowPrice = (data['direct_low_price'] as num?)?.toDouble();
    final lowestActiveAsk = (data['lowest_active_ask'] as num?)?.toDouble();
    final sourceLabel = _cleanText(data['source_label']).isEmpty
        ? 'TCGPlayer Market'
        : _cleanText(data['source_label']);
    final isFromPrice = data['is_from_price'] == true;
    final eligiblePrintingCount = (data['eligible_printing_count'] as num?)
        ?.toInt();
    final observedAt = DateTime.tryParse(_cleanText(data['observed_at']));
    final pricingFooterParts = <String>[];
    if (data['freshness'] == 'stale') {
      pricingFooterParts.add('Last known price');
    }
    if (observedAt != null) {
      pricingFooterParts.add(
        'Last updated ${observedAt.toLocal().year}/'
        '${observedAt.toLocal().month}/${observedAt.toLocal().day} '
        '${observedAt.toLocal().hour.toString().padLeft(2, '0')}:'
        '${observedAt.toLocal().minute.toString().padLeft(2, '0')} '
        '${observedAt.toLocal().timeZoneName}',
      );
    }
    if (_hasVaultContext) {
      pricingFooterParts.add('In your vault');
    }
    final pricingContext = <String>[
      if (lowPrice != null) 'Low ${_formatMoney(lowPrice)}',
      if (midPrice != null) 'Mid ${_formatMoney(midPrice)}',
      if (highPrice != null) 'High ${_formatMoney(highPrice)}',
      if (directLowPrice != null) 'Direct low ${_formatMoney(directLowPrice)}',
      if (lowestActiveAsk != null) 'eBay ask ${_formatMoney(lowestActiveAsk)}',
    ];

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (marketClose == null) ...[
          _buildSectionLabel('TCGPlayer Market', theme, colorScheme),
          const SizedBox(height: 5),
          Text(
            'No pricing data available',
            style: theme.textTheme.titleMedium?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            'Pricing for this card is not available yet.',
            style: theme.textTheme.bodySmall?.copyWith(
              color: colorScheme.onSurface.withValues(alpha: 0.58),
            ),
          ),
        ] else ...[
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    _buildSectionLabel(sourceLabel, theme, colorScheme),
                    const SizedBox(height: 4),
                    Text(
                      '${isFromPrice ? 'From ' : ''}${_formatMoney(marketClose)}',
                      style: theme.textTheme.headlineSmall?.copyWith(
                        fontWeight: FontWeight.w800,
                        height: 1.0,
                      ),
                    ),
                    if (pricingFooterParts.isNotEmpty) ...[
                      const SizedBox(height: 3),
                      Text(
                        pricingFooterParts.join(' · '),
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: colorScheme.onSurface.withValues(alpha: 0.58),
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ],
                    if (eligiblePrintingCount != null &&
                        eligiblePrintingCount > 1) ...[
                      const SizedBox(height: 3),
                      Text(
                        '$eligiblePrintingCount exact variants',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: colorScheme.onSurface.withValues(alpha: 0.58),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              if (_priceLoading)
                Padding(
                  padding: const EdgeInsets.only(left: 8, bottom: 4),
                  child: SizedBox(
                    width: 16,
                    height: 16,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: colorScheme.primary,
                    ),
                  ),
                ),
            ],
          ),
          if (pricingContext.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              pricingContext.join(' · '),
              style: theme.textTheme.bodySmall?.copyWith(
                color: colorScheme.onSurface.withValues(alpha: 0.54),
                fontWeight: FontWeight.w600,
              ),
            ),
          ],
        ],
      ],
    );
  }

  String _formatMoney(double value) {
    return '\$${value.toStringAsFixed(2)}';
  }

  ButtonStyle _primaryActionButtonStyle(ThemeData theme) {
    return FilledButton.styleFrom(
      minimumSize: const Size(44, 44),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(GvRadii.control),
      ),
      textStyle: theme.textTheme.labelLarge?.copyWith(
        fontWeight: FontWeight.w700,
      ),
    );
  }

  Widget _buildActions(BuildContext context, ThemeData theme) {
    final ownershipAction = _detailOwnershipAction;
    final isOwnedAction =
        ownershipAction == OwnershipAction.viewYourCopy ||
        ownershipAction == OwnershipAction.openManageCard ||
        ownershipAction == OwnershipAction.addAnotherCopy;
    final ownedCount =
        _ownershipState?.ownedCount ?? _managedOwnedCount ?? widget.quantity;
    final primaryOwnershipAction = !isOwnedAction
        ? FilledButton.icon(
            onPressed: _addingToVault ? null : _addToVault,
            style: _primaryActionButtonStyle(theme),
            icon: _buildPrimaryActionIcon(Icons.add_rounded),
            label: Text(_addingToVault ? 'Adding…' : 'Add to Vault'),
          )
        : FilledButton.icon(
            onPressed: ownershipAction == OwnershipAction.viewYourCopy
                ? _openResolvedOwnedCopy
                : _openManageCard,
            style: _primaryActionButtonStyle(theme),
            icon: const Icon(Icons.collections_bookmark_outlined),
            label: Text(
              (ownedCount ?? 0) > 1 ? 'Manage copies' : 'Manage copy',
            ),
          );

    return SafeArea(
      top: false,
      minimum: const EdgeInsets.fromLTRB(20, 8, 20, 16),
      child: Row(
        children: [
          Expanded(child: SizedBox(height: 52, child: primaryOwnershipAction)),
          const SizedBox(width: 10),
          SizedBox(
            width: 52,
            height: 52,
            child: Tooltip(
              message: _wantState.want
                  ? 'Remove from wishlist'
                  : 'Add to wishlist',
              child: OutlinedButton(
                onPressed: _wantLoading ? null : _toggleWant,
                style: OutlinedButton.styleFrom(
                  padding: EdgeInsets.zero,
                  shape: RoundedRectangleBorder(
                    borderRadius: BorderRadius.circular(GvRadii.control),
                  ),
                ),
                child: _wantLoading
                    ? const SizedBox.square(
                        dimension: 18,
                        child: CircularProgressIndicator(strokeWidth: 2),
                      )
                    : Icon(
                        _wantState.want
                            ? Icons.bookmark_rounded
                            : Icons.bookmark_border_rounded,
                      ),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildPrimaryActionIcon(IconData icon) {
    if (!_addingToVault) {
      return Icon(icon);
    }

    return const SizedBox(
      width: 16,
      height: 16,
      child: CircularProgressIndicator(strokeWidth: 2),
    );
  }
}

class _JourneySnapshotLine {
  const _JourneySnapshotLine({
    required this.ownerSegment,
    required this.trailingSegments,
  });

  final String ownerSegment;
  final List<String> trailingSegments;
}

class _CardDetailSkeletonBlock extends StatelessWidget {
  const _CardDetailSkeletonBlock({required this.width, required this.height});

  final double width;
  final double height;

  @override
  Widget build(BuildContext context) {
    final colorScheme = Theme.of(context).colorScheme;
    return Semantics(
      label: 'Loading card details',
      liveRegion: true,
      child: ExcludeSemantics(
        child: SizedBox(
          width: width,
          height: height,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: colorScheme.surfaceContainerHighest.withValues(
                alpha: 0.52,
              ),
              borderRadius: BorderRadius.circular(height / 2),
            ),
          ),
        ),
      ),
    );
  }
}

class _CardJourneyCollectorsSheet extends StatefulWidget {
  const _CardJourneyCollectorsSheet({
    required this.service,
    required this.cardPrintId,
    required this.cardName,
    required this.snapshot,
  });

  final CardJourneyService service;
  final String cardPrintId;
  final String cardName;
  final CardJourneySnapshot snapshot;

  @override
  State<_CardJourneyCollectorsSheet> createState() =>
      _CardJourneyCollectorsSheetState();
}

class _CardJourneyCollectorsSheetState
    extends State<_CardJourneyCollectorsSheet> {
  CardJourneyCollectorFilter _filter = CardJourneyCollectorFilter.owners;
  List<CardJourneyCollector> _collectors = const <CardJourneyCollector>[];
  DateTime? _nextCursorCreatedAt;
  String? _nextCursorUserId;
  bool _loading = true;
  bool _loadingMore = false;
  String? _error;
  final Set<String> _contactLoadingUserIds = <String>{};

  @override
  void initState() {
    super.initState();
    unawaited(_load(reset: true));
  }

  Future<void> _load({required bool reset}) async {
    if (reset) {
      setState(() {
        _loading = true;
        _error = null;
        _collectors = const <CardJourneyCollector>[];
        _nextCursorCreatedAt = null;
        _nextCursorUserId = null;
      });
    } else {
      setState(() {
        _loadingMore = true;
        _error = null;
      });
    }

    try {
      final page = await widget.service.fetchCollectors(
        cardPrintId: widget.cardPrintId,
        filter: _filter,
        afterCreatedAt: reset ? null : _nextCursorCreatedAt,
        afterUserId: reset ? null : _nextCursorUserId,
      );
      if (!mounted) {
        return;
      }
      setState(() {
        _collectors = reset
            ? page.collectors
            : <CardJourneyCollector>[..._collectors, ...page.collectors];
        _nextCursorCreatedAt = page.nextCursorCreatedAt;
        _nextCursorUserId = page.nextCursorUserId;
      });
    } catch (_) {
      if (!mounted) {
        return;
      }
      setState(() {
        _error = 'Unable to load public collectors.';
      });
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _loadingMore = false;
        });
      }
    }
  }

  Future<void> _setFilter(CardJourneyCollectorFilter filter) async {
    if (_filter == filter) {
      return;
    }
    setState(() {
      _filter = filter;
    });
    await _load(reset: true);
  }

  Future<void> _messageCollector(CardJourneyCollector collector) async {
    if (!collector.canMessage) {
      return;
    }

    setState(() {
      _contactLoadingUserIds.add(collector.ownerUserId);
    });

    try {
      final vaultItemId = await widget.service.fetchContactVaultItemId(
        cardPrintId: widget.cardPrintId,
        ownerUserId: collector.ownerUserId,
      );
      if (!mounted) {
        return;
      }

      if ((vaultItemId ?? '').trim().isEmpty) {
        ScaffoldMessenger.of(context).showSnackBar(
          const SnackBar(
            content: Text('That card is no longer available for contact.'),
          ),
        );
        return;
      }

      await showContactOwnerComposerSheet(
        context: context,
        vaultItemId: vaultItemId!,
        cardPrintId: widget.cardPrintId,
        ownerDisplayName: collector.ownerDisplayName,
        cardName: widget.cardName,
        intent: collector.intent,
      );
    } catch (_) {
      if (!mounted) {
        return;
      }
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Unable to open messaging right now.')),
      );
    } finally {
      if (mounted) {
        setState(() {
          _contactLoadingUserIds.remove(collector.ownerUserId);
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final height = MediaQuery.sizeOf(context).height * 0.68;

    return SafeArea(
      top: false,
      child: Align(
        alignment: Alignment.bottomCenter,
        child: ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
          child: Container(
            height: height,
            color: const Color(0xFF16181C),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SizedBox(height: 9),
                Center(
                  child: Container(
                    width: 38,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.18),
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 18, 20, 8),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Collectors · ${widget.cardName}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: const Color(0xFFE9EBED),
                          fontWeight: FontWeight.w700,
                          height: 1.1,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Public collections only',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: const Color(
                            0xFFE9EBED,
                          ).withValues(alpha: 0.50),
                          fontWeight: FontWeight.w500,
                        ),
                      ),
                      const SizedBox(height: 13),
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            _buildFilterChip(
                              label:
                                  'All · ${widget.snapshot.ownerCollectorCount}',
                              filter: CardJourneyCollectorFilter.owners,
                              theme: theme,
                            ),
                            const SizedBox(width: 8),
                            _buildFilterChip(
                              label:
                                  'For trade · ${widget.snapshot.tradeCollectorCount}',
                              filter: CardJourneyCollectorFilter.trade,
                              theme: theme,
                            ),
                            const SizedBox(width: 8),
                            _buildFilterChip(
                              label:
                                  'For sale · ${widget.snapshot.saleCollectorCount}',
                              filter: CardJourneyCollectorFilter.sale,
                              theme: theme,
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: _loading
                      ? const Center(
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      : _error != null
                      ? Center(
                          child: Text(
                            _error!,
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: colorScheme.error,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        )
                      : _collectors.isEmpty
                      ? Center(
                          child: Text(
                            'No public collectors in this filter.',
                            style: theme.textTheme.bodyMedium?.copyWith(
                              color: const Color(
                                0xFFE9EBED,
                              ).withValues(alpha: 0.55),
                            ),
                          ),
                        )
                      : ListView.separated(
                          padding: const EdgeInsets.fromLTRB(20, 4, 20, 8),
                          itemCount:
                              _collectors.length +
                              (_hasNextCursor || _loadingMore ? 1 : 0),
                          separatorBuilder: (_, _) => Divider(
                            color: Colors.white.withValues(alpha: 0.06),
                          ),
                          itemBuilder: (context, index) {
                            if (index >= _collectors.length) {
                              return Center(
                                child: TextButton(
                                  onPressed: _loadingMore
                                      ? null
                                      : () => _load(reset: false),
                                  child: Text(
                                    _loadingMore ? 'Loading...' : 'Load more',
                                  ),
                                ),
                              );
                            }
                            return _buildCollectorRow(
                              _collectors[index],
                              theme,
                              colorScheme,
                            );
                          },
                        ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 18),
                  child: Text(
                    '${widget.snapshot.wantCollectorCount} collectors want a copy - wants stay private',
                    textAlign: TextAlign.center,
                    style: theme.textTheme.bodySmall?.copyWith(
                      color: const Color(0xFFE9EBED).withValues(alpha: 0.40),
                      fontSize: 11.5,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  bool get _hasNextCursor =>
      _nextCursorCreatedAt != null && (_nextCursorUserId ?? '').isNotEmpty;

  Widget _buildFilterChip({
    required String label,
    required CardJourneyCollectorFilter filter,
    required ThemeData theme,
  }) {
    final selected = _filter == filter;
    return InkWell(
      onTap: () => _setFilter(filter),
      borderRadius: BorderRadius.circular(999),
      child: Container(
        constraints: const BoxConstraints(minHeight: 34),
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 8),
        decoration: BoxDecoration(
          color: selected
              ? const Color(0xFF82B4EE)
              : Colors.white.withValues(alpha: 0.055),
          borderRadius: BorderRadius.circular(999),
          border: Border.all(
            color: selected
                ? const Color(0xFF82B4EE)
                : Colors.white.withValues(alpha: 0.10),
          ),
        ),
        child: Text(
          label,
          style: theme.textTheme.labelSmall?.copyWith(
            color: selected ? const Color(0xFF0A0B0C) : const Color(0xFFE9EBED),
            fontWeight: FontWeight.w700,
            height: 1.0,
          ),
        ),
      ),
    );
  }

  Widget _buildCollectorRow(
    CardJourneyCollector collector,
    ThemeData theme,
    ColorScheme colorScheme,
  ) {
    final loadingContact = _contactLoadingUserIds.contains(
      collector.ownerUserId,
    );
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 9),
      child: Row(
        children: [
          _JourneyAvatar(
            size: 34,
            initials: _initialsFor(collector.ownerDisplayName),
            imageUrl: collector.ownerAvatarPath,
            ringColor: const Color(0xFF16181C),
          ),
          const SizedBox(width: 11),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  collector.ownerDisplayName,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    color: const Color(0xFFE9EBED),
                    fontSize: 13.5,
                    fontWeight: FontWeight.w700,
                    height: 1.1,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  '${collector.copyCount} ${collector.copyCount == 1 ? 'copy' : 'copies'}',
                  style: theme.textTheme.labelSmall?.copyWith(
                    color: const Color(0xFFE9EBED).withValues(alpha: 0.50),
                    fontSize: 11.5,
                    fontWeight: FontWeight.w500,
                    height: 1.1,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          _JourneyIntentChip(intent: collector.intent),
          if (collector.canMessage) ...[
            const SizedBox(width: 8),
            ConstrainedBox(
              constraints: const BoxConstraints(minHeight: 44),
              child: TextButton(
                onPressed: loadingContact
                    ? null
                    : () => _messageCollector(collector),
                style: TextButton.styleFrom(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  minimumSize: const Size(0, 44),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                ),
                child: Text(loadingContact ? '...' : 'Message'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _CardJourneyMomentsSheet extends StatefulWidget {
  const _CardJourneyMomentsSheet({
    required this.service,
    required this.cardPrintId,
    required this.cardName,
    required this.initialMoments,
  });

  final CardJourneyService service;
  final String cardPrintId;
  final String cardName;
  final List<CardJourneyMoment> initialMoments;

  @override
  State<_CardJourneyMomentsSheet> createState() =>
      _CardJourneyMomentsSheetState();
}

class _CardJourneyMomentsSheetState extends State<_CardJourneyMomentsSheet> {
  late List<CardJourneyMoment> _moments;
  DateTime? _nextCursorCreatedAt;
  String? _nextCursorEventId;
  bool _loadingMore = false;

  @override
  void initState() {
    super.initState();
    _moments = widget.initialMoments;
    if (_moments.isNotEmpty) {
      final tail = _moments.last;
      _nextCursorCreatedAt = tail.nextCursorCreatedAt;
      _nextCursorEventId = tail.nextCursorEventId;
    }
  }

  Future<void> _loadMore() async {
    setState(() {
      _loadingMore = true;
    });

    try {
      final page = await widget.service.fetchMoments(
        cardPrintId: widget.cardPrintId,
        limit: 20,
        afterCreatedAt: _nextCursorCreatedAt,
        afterEventId: _nextCursorEventId,
      );
      if (!mounted) {
        return;
      }
      setState(() {
        _moments = <CardJourneyMoment>[..._moments, ...page.moments];
        _nextCursorCreatedAt = page.nextCursorCreatedAt;
        _nextCursorEventId = page.nextCursorEventId;
      });
    } finally {
      if (mounted) {
        setState(() {
          _loadingMore = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final height = MediaQuery.sizeOf(context).height * 0.68;
    return SafeArea(
      top: false,
      child: Align(
        alignment: Alignment.bottomCenter,
        child: ClipRRect(
          borderRadius: const BorderRadius.vertical(top: Radius.circular(22)),
          child: Container(
            height: height,
            color: const Color(0xFF16181C),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SizedBox(height: 9),
                Center(
                  child: Container(
                    width: 38,
                    height: 4,
                    decoration: BoxDecoration(
                      color: Colors.white.withValues(alpha: 0.18),
                      borderRadius: BorderRadius.circular(999),
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 18, 20, 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'Moments · ${widget.cardName}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: theme.textTheme.titleMedium?.copyWith(
                          color: const Color(0xFFE9EBED),
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        'Public activity only',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: const Color(
                            0xFFE9EBED,
                          ).withValues(alpha: 0.50),
                        ),
                      ),
                    ],
                  ),
                ),
                Expanded(
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
                    itemCount: _moments.length + (_hasNextCursor ? 1 : 0),
                    separatorBuilder: (_, _) =>
                        Divider(color: Colors.white.withValues(alpha: 0.10)),
                    itemBuilder: (context, index) {
                      if (index >= _moments.length) {
                        return Center(
                          child: TextButton(
                            onPressed: _loadingMore ? null : _loadMore,
                            child: Text(
                              _loadingMore ? 'Loading...' : 'Load more',
                            ),
                          ),
                        );
                      }
                      final moment = _moments[index];
                      final isCompletion = moment.isCompletion;
                      return Padding(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              isCompletion
                                  ? Icons.flag_rounded
                                  : Icons.add_circle_outline_rounded,
                              size: 16,
                              color: isCompletion
                                  ? const Color(0xFF8FCBA0)
                                  : colorScheme.onSurface.withValues(
                                      alpha: 0.50,
                                    ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                moment.momentLine,
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: const Color(
                                    0xFFE9EBED,
                                  ).withValues(alpha: 0.78),
                                  fontSize: 13,
                                  height: 1.28,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Text(
                              CardEngagementService.formatRelativeTime(
                                moment.createdAt,
                              ),
                              style: theme.textTheme.labelSmall?.copyWith(
                                color: const Color(
                                  0xFFE9EBED,
                                ).withValues(alpha: 0.40),
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  bool get _hasNextCursor =>
      _nextCursorCreatedAt != null && (_nextCursorEventId ?? '').isNotEmpty;
}

class _JourneyAvatar extends StatelessWidget {
  const _JourneyAvatar({
    required this.size,
    required this.initials,
    required this.imageUrl,
    required this.ringColor,
  });

  final double size;
  final String initials;
  final String imageUrl;
  final Color ringColor;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final image = imageUrl.trim().startsWith('http')
        ? Image.network(
            imageUrl.trim(),
            fit: BoxFit.cover,
            cacheWidth: 900,
            errorBuilder: (_, _, _) => _fallback(theme),
          )
        : _fallback(theme);

    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(color: ringColor, width: 1.5),
      ),
      child: ClipOval(child: image),
    );
  }

  Widget _fallback(ThemeData theme) {
    return Container(
      color: const Color(0xFF1D2024),
      alignment: Alignment.center,
      child: Text(
        initials,
        style: theme.textTheme.labelSmall?.copyWith(
          color: const Color(0xFFE9EBED).withValues(alpha: 0.78),
          fontSize: size <= 28 ? 10 : 12,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _JourneyIntentChip extends StatelessWidget {
  const _JourneyIntentChip({required this.intent});

  final String intent;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final normalized = intent.trim().toLowerCase();
    final (label, color) = switch (normalized) {
      'trade' => ('For trade', const Color(0xFF8FCBA0)),
      'sell' => ('For sale', const Color(0xFFE3C578)),
      _ => ('Showcase', const Color(0xFFE9EBED)),
    };

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.08),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.35)),
      ),
      child: Text(
        label,
        style: theme.textTheme.labelSmall?.copyWith(
          color: color.withValues(alpha: normalized == 'showcase' ? 0.62 : 1),
          fontSize: 11,
          fontWeight: FontWeight.w700,
          height: 1.0,
        ),
      ),
    );
  }
}

String _initialsFor(String value) {
  final words = value
      .trim()
      .split(RegExp(r'\s+'))
      .where((word) => word.isNotEmpty)
      .toList(growable: false);
  if (words.isEmpty) {
    return '?';
  }
  if (words.length == 1) {
    return words.first.characters.take(2).toString().toUpperCase();
  }
  return '${words.first.characters.first}${words.last.characters.first}'
      .toUpperCase();
}

class _CardCommentsSheet extends StatefulWidget {
  const _CardCommentsSheet({required this.cardPrintId, required this.cardName});

  final String cardPrintId;
  final String cardName;

  @override
  State<_CardCommentsSheet> createState() => _CardCommentsSheetState();
}

class _CardCommentsSheetState extends State<_CardCommentsSheet> {
  final SupabaseClient _supabase = Supabase.instance.client;
  final TextEditingController _bodyController = TextEditingController();

  List<CardCommentEntry> _comments = const <CardCommentEntry>[];
  bool _loading = true;
  bool _submitting = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    unawaited(_loadComments());
  }

  @override
  void dispose() {
    _bodyController.dispose();
    super.dispose();
  }

  Future<void> _loadComments() async {
    setState(() {
      _loading = true;
      _error = null;
    });

    try {
      final comments = await CardEngagementService.fetchComments(
        client: _supabase,
        cardPrintId: widget.cardPrintId,
      );
      if (!mounted) {
        return;
      }
      setState(() {
        _comments = comments;
        _loading = false;
      });
    } catch (error) {
      if (!mounted) {
        return;
      }
      setState(() {
        _loading = false;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  Future<void> _submitComment() async {
    final message = _bodyController.text.trim();
    if (_submitting || message.isEmpty) {
      return;
    }

    setState(() {
      _submitting = true;
      _error = null;
    });

    try {
      final entry = await CardEngagementService.addComment(
        client: _supabase,
        cardPrintId: widget.cardPrintId,
        body: message,
      );
      if (!mounted) {
        return;
      }
      _bodyController.clear();
      setState(() {
        _comments = <CardCommentEntry>[entry, ..._comments];
        _submitting = false;
      });
    } catch (error) {
      if (!mounted) {
        return;
      }
      setState(() {
        _submitting = false;
        _error = error.toString().replaceFirst('Exception: ', '');
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final colorScheme = theme.colorScheme;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;
    final currentUserId = _supabase.auth.currentUser?.id;
    final canComment = (currentUserId ?? '').trim().isNotEmpty;

    return Padding(
      padding: EdgeInsets.only(bottom: bottomInset),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.72,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Comments',
                    style: theme.textTheme.headlineSmall?.copyWith(
                      fontWeight: FontWeight.w800,
                      letterSpacing: 0,
                    ),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    widget.cardName,
                    style: theme.textTheme.bodyMedium?.copyWith(
                      color: colorScheme.onSurface.withValues(alpha: 0.66),
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: _loading
                  ? const Center(
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : _error != null
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 24),
                        child: Text(
                          _error!,
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: colorScheme.error,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    )
                  : _comments.isEmpty
                  ? Center(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 28),
                        child: Text(
                          'Start the first comment on this card.',
                          textAlign: TextAlign.center,
                          style: theme.textTheme.bodyMedium?.copyWith(
                            color: colorScheme.onSurface.withValues(
                              alpha: 0.62,
                            ),
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ),
                    )
                  : ListView.separated(
                      padding: const EdgeInsets.fromLTRB(20, 4, 20, 16),
                      itemCount: _comments.length,
                      separatorBuilder: (context, index) =>
                          const SizedBox(height: 10),
                      itemBuilder: (context, index) {
                        final entry = _comments[index];
                        final ownedByViewer = entry.isOwnedBy(currentUserId);
                        final accent = ownedByViewer
                            ? colorScheme.primary
                            : colorScheme.secondary;
                        return Container(
                          decoration: BoxDecoration(
                            color: colorScheme.surfaceContainerLowest,
                            borderRadius: BorderRadius.circular(16),
                            border: Border.all(
                              color: colorScheme.outlineVariant.withValues(
                                alpha: 0.34,
                              ),
                            ),
                          ),
                          padding: const EdgeInsets.all(14),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Row(
                                children: [
                                  Text(
                                    ownedByViewer ? 'You' : 'Collector',
                                    style: theme.textTheme.labelLarge?.copyWith(
                                      fontWeight: FontWeight.w700,
                                      color: accent,
                                    ),
                                  ),
                                  const SizedBox(width: 8),
                                  Text(
                                    CardEngagementService.formatRelativeTime(
                                      entry.createdAt,
                                    ),
                                    style: theme.textTheme.labelMedium
                                        ?.copyWith(
                                          color: colorScheme.onSurface
                                              .withValues(alpha: 0.54),
                                          fontWeight: FontWeight.w600,
                                        ),
                                  ),
                                  if ((entry.intentType ?? '').isNotEmpty) ...[
                                    const SizedBox(width: 8),
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 4,
                                      ),
                                      decoration: BoxDecoration(
                                        color: accent.withValues(alpha: 0.1),
                                        borderRadius: BorderRadius.circular(
                                          999,
                                        ),
                                      ),
                                      child: Text(
                                        entry.intentType!.toUpperCase(),
                                        style: theme.textTheme.labelSmall
                                            ?.copyWith(
                                              color: accent,
                                              fontWeight: FontWeight.w700,
                                            ),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                              const SizedBox(height: 8),
                              Text(
                                entry.body,
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  height: 1.35,
                                  color: colorScheme.onSurface,
                                ),
                              ),
                            ],
                          ),
                        );
                      },
                    ),
            ),
            Container(
              decoration: BoxDecoration(
                border: Border(
                  top: BorderSide(
                    color: colorScheme.outlineVariant.withValues(alpha: 0.24),
                  ),
                ),
              ),
              padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  TextField(
                    controller: _bodyController,
                    minLines: 1,
                    maxLines: 4,
                    enabled: canComment && !_submitting,
                    textInputAction: TextInputAction.newline,
                    decoration: InputDecoration(
                      hintText: canComment
                          ? 'Comment on this card'
                          : 'Sign in to comment',
                    ),
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Comments stay attached to this card.',
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: colorScheme.onSurface.withValues(
                              alpha: 0.58,
                            ),
                            height: 1.3,
                          ),
                        ),
                      ),
                      const SizedBox(width: 12),
                      FilledButton.icon(
                        onPressed: canComment && !_submitting
                            ? _submitComment
                            : null,
                        icon: _submitting
                            ? const SizedBox(
                                width: 14,
                                height: 14,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.send_rounded),
                        label: Text(_submitting ? 'Posting...' : 'Post'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';

void main() {
  test('card detail Add to Vault is wired to unified ownership flow', () {
    final screen = File('lib/card_detail_screen.dart').readAsStringSync();
    final service = File(
      'lib/services/vault/vault_card_service.dart',
    ).readAsStringSync();

    expect(screen, contains('Future<void> _addToVault() async'));
    expect(screen, contains('showVaultAddReview'));
    expect(screen, contains('_resolvePrintingOptionForVaultAdd'));
    expect(screen, contains('swallowErrors: false'));
    expect(screen, contains('printingId: printingOption?.id'));
    expect(screen, contains("eventType: 'add_to_vault'"));
    expect(screen, contains('VaultManageCardScreen(gvviId: gvviId)'));
    expect(screen, contains("throw Exception('Copy could not be created.')"));
    expect(screen, contains('Future<void> _showSignedOutIntentSheet'));
    expect(screen, contains('Sign in to add this card to your vault.'));
    expect(screen, contains('Sign in to save this card to your want list.'));
    expect(screen, isNot(contains('Sign in to add cards to your vault.')));

    expect(service, contains("'vault-add-card-instance-v1'"));
    expect(service, contains("'card_print_id': cardId"));
    expect(service, contains('requireVaultPrintingSelection(cardPrintingId)'));
    expect(service, contains("'card_printing_id': exactCardPrintingId"));
    expect(service, contains("result['gv_vi_id']"));
  });

  test(
    'scanner sign-in opens authentication before the account profile hub',
    () {
      final shell = File('lib/main_shell.dart').readAsStringSync();
      final start = shell.indexOf('Future<void> _openAccountHub()');
      final end = shell.indexOf('Future<void> _openOwnRelationships(', start);
      expect(start, greaterThanOrEqualTo(0));
      expect(end, greaterThan(start));
      final accountFlow = shell.substring(start, end);

      expect(
        accountFlow,
        contains('Supabase.instance.client.auth.currentUser == null'),
      );
      expect(accountFlow, contains('SignInContinuationScreen('));
      expect(
        accountFlow,
        contains("destinationLabel: 'save this card to your Vault'"),
      );
      expect(
        accountFlow.indexOf('SignInContinuationScreen('),
        lessThan(accountFlow.indexOf('AccountScreen()')),
      );
      expect(shell, contains('onOpenAccountHub: _openAccountHub'));
    },
  );

  test(
    'card detail keeps ownership primary and secondary actions discoverable',
    () {
      final screen = File('lib/card_detail_screen.dart').readAsStringSync();

      expect(screen, contains('if (_canCompare)'));
      expect(screen, contains("title: Text('Compare')"));
      expect(screen, contains("tooltip: 'More card actions'"));
      expect(
        screen,
        contains('bottomNavigationBar: _buildActions(context, theme)'),
      );
      expect(screen, contains('height: 52'));
      expect(
        screen,
        contains("(ownedCount ?? 0) > 1 ? 'Manage copies' : 'Manage copy'"),
      );
      expect(
        screen,
        contains(
          'label: Text(_addingToVault ? \'Adding…\' : \'Add to Vault\')',
        ),
      );
      expect(screen, isNot(contains('Colors.red.shade400')));
    },
  );

  test('card detail uses text tabs and layout-matched partial-load skeletons', () {
    final screen = File('lib/card_detail_screen.dart').readAsStringSync();
    final pricingLoading = RegExp(
      r'if \(_priceLoading && _priceData == null\) \{[\s\S]*?\n    \}\n\n    if \(_priceError != null\)',
    ).firstMatch(screen)?.group(0);
    final journeyLoading = RegExp(
      r'if \(_journeyLoading && overview == null\) \{[\s\S]*?\n    \}\n\n    if \(_journeyError != null',
    ).firstMatch(screen)?.group(0);

    expect(
      screen,
      contains('enum _CardDetailTab { overview, collection, activity }'),
    );
    expect(screen, contains("'Overview'"));
    expect(screen, contains("'Collection'"));
    expect(screen, contains("'Activity'"));
    expect(pricingLoading, contains('_CardDetailSkeletonBlock'));
    expect(pricingLoading, isNot(contains('CircularProgressIndicator')));
    expect(journeyLoading, contains('_CardDetailSkeletonBlock'));
    expect(journeyLoading, isNot(contains('CircularProgressIndicator')));
  });

  test(
    'production Scan entry uses Scanner V5 without construction placeholder',
    () {
      final main = File('lib/main.dart').readAsStringSync();
      final shell = File('lib/main_shell.dart').readAsStringSync();
      final placeholder = File(
        'lib/screens/scanner/scanner_build_placeholder_screen.dart',
      ).readAsStringSync();
      final scanner = File(
        'lib/screens/scanner_v5/scan_capture_v5_screen.dart',
      ).readAsStringSync();
      final chrome = File(
        'lib/screens/scanner_v5/widgets/scanner_viewfinder_chrome.dart',
      ).readAsStringSync();

      expect(
        RegExp(
          r"const bool kScannerV5Enabled = bool\.fromEnvironment\(\s*'SCANNER_V5',\s*defaultValue: true,\s*\);",
          multiLine: true,
        ).hasMatch(main),
        isTrue,
      );
      expect(
        RegExp(
          r"const bool kScannerConstructionPlaceholderEnabled = bool\.fromEnvironment\(\s*'SCANNER_CONSTRUCTION_PLACEHOLDER',\s*defaultValue: false,\s*\);",
          multiLine: true,
        ).hasMatch(main),
        isTrue,
      );
      expect(shell, contains('Future<void> _startScanFlow() async'));
      expect(shell, contains('if (_scannerFlowInFlight)'));
      expect(shell, contains('_scannerFlowInFlight = true'));
      expect(shell, contains('_scannerFlowInFlight = false'));
      expect(shell, contains('Future<void> _runScanFlow() async'));
      expect(shell, contains('if (!await _confirmScannerStateNotice())'));
      expect(shell, contains("'scanner_state_notice_dismissed_v1'"));
      expect(shell, contains('SharedPreferences.getInstance()'));
      expect(shell, contains('preferences.getBool('));
      expect(shell, contains('preferences.setBool('));
      expect(
        shell.indexOf('if (!await _confirmScannerStateNotice())'),
        lessThan(shell.indexOf('if (kScannerV5Enabled)')),
      );
      expect(shell, contains('if (kScannerConstructionPlaceholderEnabled)'));
      expect(shell, contains('ScannerBuildPlaceholderScreen'));
      expect(placeholder, contains('Scanner is being built'));
      expect(placeholder, contains('Search cards instead'));
      expect(placeholder, contains('Open vault'));
      expect(scanner, isNot(contains('History coming soon')));
      expect(scanner, isNot(contains('_showHistoryStub')));
      expect(chrome, isNot(contains("tooltip: 'Scan history'")));
      expect(chrome, isNot(contains('Icons.history_rounded')));
    },
  );

  test(
    'legacy scanner identify placeholder is not routed as the scan entry',
    () {
      final shell = File('lib/main_shell.dart').readAsStringSync();
      final legacy = File(
        'lib/screens/scanner/scan_identify_screen.dart',
      ).readAsStringSync();

      expect(legacy, contains("'card-identify'"));
      expect(legacy, contains("body: {'note': 'placeholder v1'}"));
      expect(shell, isNot(contains('ScanIdentifyScreen')));
    },
  );

  test('identity scan uses real queue and result pipeline', () {
    final screen = File(
      'lib/screens/identity_scan/identity_scan_screen.dart',
    ).readAsStringSync();
    final service = File(
      'lib/services/identity/identity_scan_service.dart',
    ).readAsStringSync();

    expect(screen, contains('IdentityScanService'));
    expect(screen, contains('showVaultAddReview'));
    expect(screen, contains("Selected card is missing card_print_id."));
    expect(screen, contains("Add to Vault failed:"));

    expect(service, contains("'identity-scans'"));
    expect(service, contains("'identity_scan_enqueue_v1'"));
    expect(service, contains("'identity_scan_get_v1?event_id=\$eventId'"));
    expect(service, contains("'identity_scan_event_results'"));
  });

  test('Dex is drawer-only and not a bottom navigation destination', () {
    final shell = File('lib/main_shell.dart').readAsStringSync();
    final bottomNavBlock = RegExp(
      r'Widget _buildMobileBottomDock\([\s\S]*?\n\s*Widget _buildDockButton',
    ).firstMatch(shell)!.group(0)!;

    expect(bottomNavBlock, contains("label: 'Search'"));
    expect(bottomNavBlock, contains("label: 'Pulse'"));
    expect(bottomNavBlock, contains("label: 'Scan'"));
    expect(bottomNavBlock, contains("label: 'Wall'"));
    expect(bottomNavBlock, contains('Icons.collections_bookmark_rounded'));
    expect(bottomNavBlock, contains("label: 'Vault'"));
    expect(bottomNavBlock, isNot(contains("label: 'Dex'")));
    expect(bottomNavBlock, isNot(contains('_openDex()')));
    expect(shell, contains("label: 'grookai Dex'"));
    expect(shell, contains('onTap: () => _closeThenAsync(context, onOpenDex)'));
  });

  test('Dex uses progressive loading instead of previous-next paging', () {
    final dex = File(
      'lib/screens/dex/grookai_dex_screen.dart',
    ).readAsStringSync();

    expect(dex, contains('bool _loadingMore = false'));
    expect(dex, contains('Future<void> _load({bool append = false}) async'));
    expect(dex, contains('GrookaiDexSpeciesPage('));
    expect(dex, contains("'Loading more'"));
    expect(dex, contains("'Load more'"));
    expect(dex, contains('() => _load(append: true)'));
    expect(dex, isNot(contains("label: const Text('Previous')")));
    expect(dex, isNot(contains("label: const Text('Next')")));
  });

  test('primary shell destinations are dock-only and drawer stays secondary', () {
    final shell = File('lib/main_shell.dart').readAsStringSync();
    final bottomNavBlock = RegExp(
      r'Widget _buildMobileBottomDock\([\s\S]*?\n\s*Widget _buildDockButton',
    ).firstMatch(shell)!.group(0)!;
    final drawerBlock = RegExp(
      r'class _GrookaiAppDrawer extends StatelessWidget[\s\S]*?class _GrookaiDrawerTile',
    ).firstMatch(shell)!.group(0)!;

    for (final label in ['Search', 'Pulse', 'Wall', 'Vault']) {
      expect(bottomNavBlock, contains("label: '$label'"));
      expect(drawerBlock, isNot(contains("label: '$label'")));
    }
    final dockLabels = RegExp(
      r"label: '([^']+)'",
    ).allMatches(bottomNavBlock).map((match) => match.group(1)).toList();
    expect(dockLabels, ['Pulse', 'Wall', 'Scan', 'Vault', 'Search']);
    expect(bottomNavBlock, isNot(contains("label: 'Vendor'")));
    expect(drawerBlock, contains("label: 'Vendor Mode'"));

    expect(drawerBlock, isNot(contains("label: 'My Wall'")));
    expect(drawerBlock, isNot(contains("label: 'Messages'")));
    expect(drawerBlock, contains("label: 'grookai Dex'"));
    expect(drawerBlock, contains("label: 'Sets'"));
    expect(drawerBlock, contains("label: 'Compare'"));
    expect(drawerBlock, contains("label: 'grookai Objects'"));
    expect(drawerBlock, contains("label: 'Vendor Mode'"));
    expect(
      drawerBlock.indexOf("label: 'Vendor Mode'"),
      greaterThan(drawerBlock.indexOf("label: 'grookai Objects'")),
    );
    expect(drawerBlock, contains('onOpenVendorMode'));
    expect(drawerBlock, contains('if (signedIn)'));
    expect(drawerBlock, contains("label: 'Followers'"));
    expect(drawerBlock, contains("label: 'Following'"));
    expect(drawerBlock, contains('Icons.group_outlined'));
    expect(drawerBlock, contains('Icons.people_alt_outlined'));
    expect(drawerBlock, contains("label: 'Account'"));
    expect(shell, contains('PublicCollectorRelationshipScreen('));
    expect(shell, contains('PublicCollectorRelationshipMode.followers'));
    expect(shell, contains('PublicCollectorRelationshipMode.following'));
    expect(shell, contains('PublicCollectorService.resolveOwnEntry'));
    expect(shell, contains('PublicCollectorService.loadPublicProfileBySlug'));
    expect(shell, contains('VendorPricingWorkspaceScreen()'));
    expect(shell, contains("label: 'Vendor Mode'"));
    expect(shell, contains('onOpenVendorMode: _openVendorMode'));
    expect(shell, contains('Icons.collections_bookmark_rounded'));
    expect(
      shell,
      contains(
        "if (isDesktopShell && _destination != _ShellDestination.search)",
      ),
    );
  });

  test('card artwork uses disk-backed cached image rendering', () {
    final artwork = File(
      'lib/widgets/card_surface_artwork.dart',
    ).readAsStringSync();
    final zoomViewer = File(
      'lib/widgets/card_zoom_viewer.dart',
    ).readAsStringSync();
    final main = File('lib/main.dart').readAsStringSync();

    expect(artwork, contains('CachedNetworkImage'));
    expect(artwork, contains('memCacheWidth'));
    expect(artwork, contains('maxWidthDiskCache'));
    expect(zoomViewer, contains('CachedNetworkImageProvider'));
    expect(main, contains('_configureAppImageCache'));
  });

  test('vault grid uses normalized images and shows variant line', () {
    final vault = File('lib/main_vault.dart').readAsStringSync();

    expect(vault, contains('final artwork = _vaultArtwork(row);'));
    expect(vault, contains('imageUrl: artwork.primaryImageUrl'));
    expect(vault, contains('fallbackImageUrl: artwork.fallbackImageUrl'));
    expect(
      vault,
      contains("if ((displayIdentity.suffix ?? '').trim().isNotEmpty)"),
    );
    expect(vault, contains('displayIdentity.suffix!.trim()'));
    expect(vault, contains('displayIdentity.baseName'));
    expect(vault, isNot(contains("final imageUrl = (row['photo_url']")));
  });

  test('Vault selected density and loading state share lazy grid geometry', () {
    final vault = File('lib/main_vault.dart').readAsStringSync();
    final tile = RegExp(
      r'class _VaultGridTile extends StatelessWidget[\s\S]*?class _VaultGridArtwork',
    ).firstMatch(vault)!.group(0)!;

    expect(vault, contains('_gridPreferences.value.clamp('));
    expect(vault, contains('_buildVaultLoadingSliver(columns: columns)'));
    expect(vault, contains('childCount: columns * 2'));
    expect(vault, contains('crossAxisCount: columns'));
    expect(tile, contains('AspectRatio('));
    expect(tile, contains('if (selectionMode)'));
    expect(tile, contains('onTap: selectionMode ? onSelectionTap : onTap'));
    expect(tile, contains('onLongPress: onLongPress'));
    expect(
      tile.indexOf('AspectRatio('),
      lessThan(tile.indexOf('if (selectionMode)')),
    );
  });

  test('mobile Japanese display mirrors web English primary contract', () {
    final identity = File(
      'lib/services/identity/display_identity.dart',
    ).readAsStringSync();
    final japaneseNameMap = File(
      'lib/services/identity/pokemon_japanese_name_map.dart',
    ).readAsStringSync();
    final search = File('lib/main.dart').readAsStringSync();
    final cardDetail = File('lib/card_detail_screen.dart').readAsStringSync();
    final setDetail = File(
      'lib/screens/sets/public_set_detail_screen.dart',
    ).readAsStringSync();

    expect(identity, contains('japanesePokemonNameToEnglish'));
    expect(
      identity,
      contains('_resolveEnglishPrimaryNameForJapanesePrintedName'),
    );
    expect(identity, contains('printedName'));
    expect(japaneseNameMap, contains("'ピカチュウ': 'Pikachu'"));
    expect(japaneseNameMap, contains("'コイル': 'Magnemite'"));
    expect(search, contains('displayIdentity.printedName'));
    expect(cardDetail, contains('_displayIdentity.printedName'));
    expect(setDetail, contains('displayIdentity.printedName'));
  });

  test('set card image zoom is not a details dead end', () {
    final setDetail = File(
      'lib/screens/sets/public_set_detail_screen.dart',
    ).readAsStringSync();
    final zoomViewer = File(
      'lib/widgets/card_zoom_viewer.dart',
    ).readAsStringSync();
    final cardArtwork = File(
      'lib/widgets/card_surface_artwork.dart',
    ).readAsStringSync();
    final publicCollector = File(
      'lib/screens/public_collector/public_collector_screen.dart',
    ).readAsStringSync();
    final dexSpecies = File(
      'lib/screens/dex/grookai_dex_species_screen.dart',
    ).readAsStringSync();
    final networkNearby = File(
      'lib/screens/network/network_nearby_screen.dart',
    ).readAsStringSync();
    final networkInbox = File(
      'lib/screens/network/network_inbox_screen.dart',
    ).readAsStringSync();
    final networkThread = File(
      'lib/screens/network/network_thread_screen.dart',
    ).readAsStringSync();
    final cardDetail = File('lib/card_detail_screen.dart').readAsStringSync();
    final search = File('lib/main.dart').readAsStringSync();
    final vault = File('lib/main_vault.dart').readAsStringSync();

    expect(setDetail, contains('void _openCardDetails(PublicSetCard card)'));
    expect(setDetail, contains('onViewDetails: () => _openCardDetails(card)'));
    expect(setDetail, contains("'Details'"));

    expect(zoomViewer, contains('final VoidCallback? onViewDetails;'));
    expect(zoomViewer, contains("this.detailsLabel = 'View details'"));
    expect(zoomViewer, contains('FilledButton.icon'));
    expect(zoomViewer, contains('_handleViewDetails(currentItem)'));

    expect(cardArtwork, contains('final VoidCallback? onViewDetails;'));
    expect(cardArtwork, contains('onViewDetails: onViewDetails'));

    expect(publicCollector, contains('void openCardDetails()'));
    expect(publicCollector, contains('onViewDetails: openCardDetails'));
    expect(dexSpecies, contains('onViewDetails: onTap'));
    expect(networkNearby, contains('onViewDetails: onOpenCard'));
    expect(networkInbox, contains('onViewDetails: () {'));
    expect(networkInbox, contains('onOpenThread();'));
    expect(networkThread, contains("detailsLabel: 'View card'"));
    expect(cardDetail, contains('void openRelatedVersion()'));
    expect(cardDetail, contains('onViewDetails: openRelatedVersion'));
    expect(
      search,
      contains('onViewDetails: interactionLocked ? null : onViewCard'),
    );
    expect(vault, contains("detailsLabel: 'Your copies'"));
  });

  test('Pulse inventory cards stay card-first and avoid FOMO hook copy', () {
    final networkCard = File(
      'lib/widgets/network/network_interaction_card.dart',
    ).readAsStringSync();
    final networkScreen = File(
      'lib/screens/network/network_screen.dart',
    ).readAsStringSync();

    expect(networkScreen, contains('_buildInventoryContext'));
    expect(networkScreen, contains("'Listed \$listedAge'"));
    expect(networkScreen, contains("'Graded \$summary'"));
    expect(networkScreen, contains("'Listed for sale'"));
    expect(networkScreen, isNot(contains('Just listed')));
    expect(networkScreen, isNot(contains('Available now')));
    expect(networkScreen, isNot(contains('High-end pick')));
    expect(networkScreen, isNot(contains('local_fire_department')));
    expect(networkScreen, isNot(contains('heroHook:')));

    final artworkIndex = networkCard.indexOf('_NetworkPosterArtwork');
    final topContextIndex = networkCard.indexOf('if (topContext != null)');
    expect(artworkIndex, greaterThanOrEqualTo(0));
    expect(topContextIndex, greaterThan(artworkIndex));
  });

  test('Vault header promotes estimated value without fake trend math', () {
    final vault = File('lib/main_vault.dart').readAsStringSync();

    expect(vault, contains('estimatedValue'));
    expect(vault, contains('_formatVaultValue'));
    expect(vault, contains("'v_vault_mobile_pricing_targets_v1'"));
    expect(vault, contains('fetchByCardPrintingIds'));
    expect(vault, contains('summarizeVaultExactPricing'));
    expect(vault, contains('estimatedValue += visiblePrice'));
    expect(vault, isNot(contains('visiblePrice * ownedCount')));
    expect(vault, contains("\${derivedData.pricedCopyCount} valued"));
    expect(vault, isNot(contains('30d trend pending')));
  });

  test('bottom dock collapse pauses while modal routes are active', () {
    final shell = File('lib/main_shell.dart').readAsStringSync();

    expect(shell, contains("ModalRoute.of(context)?.isCurrent == false"));
    expect(
      shell,
      contains(
        'final collapsed = routeIsCurrent && _bottomNavCollapsed && !keyboardVisible',
      ),
    );
  });

  test('bottom dock uses stable slots with persistent labels', () {
    final shell = File('lib/main_shell.dart').readAsStringSync();
    final bottomNavBlock = RegExp(
      r'Widget _buildMobileBottomDock\([\s\S]*?\n\s*Widget _buildDockButton',
    ).firstMatch(shell)!.group(0)!;
    final dockButtonBlock = RegExp(
      r'Widget _buildDockButton\([\s\S]*?\n\}',
    ).firstMatch(shell)!.group(0)!;

    expect(bottomNavBlock, contains('textScale >= 1.5 ? viewportWidth : 390'));
    expect(bottomNavBlock, contains('mainAxisSize: MainAxisSize.max'));
    expect(bottomNavBlock, contains('Expanded('));
    expect(bottomNavBlock, contains('isPrimaryAction: true'));
    expect(dockButtonBlock, isNot(contains('selected ? 86 : 52')));
    expect(dockButtonBlock, isNot(contains('if (!collapsed && selected)')));
    expect(
      dockButtonBlock,
      contains('constraints: BoxConstraints(minHeight: collapsed ? 50 : 54)'),
    );
    expect(dockButtonBlock, isNot(contains('height: collapsed ? 50 : 54')));
    expect(dockButtonBlock, contains('Text('));
    expect(shell, contains('class _DockUnreadBadge'));
    expect(shell, contains('shape: BoxShape.circle'));
  });

  test('search controls do not hide secondary navigation shortcuts', () {
    final search = File('lib/main.dart').readAsStringSync();
    final shell = File('lib/main_shell.dart').readAsStringSync();

    expect(search, isNot(contains('Browse sets')));
    expect(search, isNot(contains('Open collector wall')));
    expect(search, isNot(contains('Future<void> _openSetsScreen()')));
    expect(
      search,
      isNot(contains('Future<void> _openPublicCollectorBySlug()')),
    );
    expect(search, isNot(contains('class _SearchHeaderIconButton')));
    expect(search, isNot(contains('Icons.grid_view_rounded')));
    expect(shell, contains('_ExploreHeaderAction.sets'));
    expect(shell, contains("label: 'Sets'"));
  });

  test('search secondary filters are collapsed behind a sheet', () {
    final search = File('lib/main.dart').readAsStringSync();

    expect(search, contains('int get _activeSearchFilterCount'));
    expect(search, contains('Future<void> _openSearchFiltersSheet'));
    expect(search, contains('showModalBottomSheet<void>'));
    expect(search, contains("? 'Search filters'"));
    expect(search, contains("'Search filters, \$activeFilterCount active'"));
    expect(search, contains('onFilterPressed: () => _openSearchFiltersSheet'));
    expect(search, contains('Icons.tune_rounded'));
    expect(search, isNot(contains('Widget _buildRarityChip(')));
    expect(search, isNot(contains('Widget _buildIdentityChip(')));
  });

  test('app copy avoids internal vault jargon in visible labels', () {
    final files = [
      'lib/main.dart',
      'lib/main_vault.dart',
      'lib/screens/vault/vault_manage_card_screen.dart',
      'lib/screens/vault/vault_gvvi_screen.dart',
      'lib/screens/gvvi/public_gvvi_screen.dart',
    ].map((path) => File(path).readAsStringSync()).join('\n');

    for (final copy in [
      'Dupes',
      'structural vault shell',
      'No cards found in your vault',
      'No cards surfaced yet',
      'No copies surfaced yet',
      'Trending cards will surface here',
      'This GVVI could not be loaded.',
      "label: 'GVVI'",
    ]) {
      expect(files, isNot(contains(copy)));
    }

    expect(files, contains('Duplicates'));
    expect(files, contains('Copy ID'));
  });

  test('vault filters are collapsed and search field stays stable', () {
    final vault = File('lib/main_vault.dart').readAsStringSync();

    expect(vault, contains('Future<void> _openVaultFiltersSheet()'));
    expect(vault, contains('int get _activeVaultFilterCount'));
    expect(vault, contains("hintText: 'Search by card, set, or Pokémon…'"));
    expect(vault, contains("label: 'Search your Vault'"));
    expect(vault, isNot(contains('Search Pokemon')));
    expect(vault, isNot(contains('Widget _buildVaultViewChip(')));
    expect(vault, isNot(contains('_activeSearchValueForView')));
    expect(vault, contains('Widget _buildVaultFilterButton(ThemeData theme)'));
    expect(vault, contains('onPressed: _openVaultFiltersSheet'));
    expect(vault, contains('_VaultStructuralView.recent'));
    expect(vault, contains('final recentRows = derivedData.recentRows'));
  });

  test('card tile surfaces use shared grid geometry constants', () {
    final constants = File(
      'lib/theme/gv_grid_constants.dart',
    ).readAsStringSync();
    final networkCard = File(
      'lib/widgets/network/network_interaction_card.dart',
    ).readAsStringSync();
    final setDetail = File(
      'lib/screens/sets/public_set_detail_screen.dart',
    ).readAsStringSync();
    final vault = File('lib/main_vault.dart').readAsStringSync();

    expect(constants, contains('static const double cardAspectRatio'));
    for (final rawRatio in ['0.68', '0.71', '0.78']) {
      expect(networkCard, isNot(contains(rawRatio)));
    }
    expect(networkCard, contains('GvGridConstants.cardAspectRatio'));
    expect(setDetail, contains('GvGridConstants.tileTapRadius'));
    expect(setDetail, contains('GvGridConstants.imageRadius'));
    expect(vault, contains('GvGridConstants.tileTapRadius'));
    expect(vault, contains('GvGridConstants.imageRadius'));
  });

  test('vault copy surfaces use shared GvChip component', () {
    final chip = File('lib/widgets/gv_chip.dart').readAsStringSync();
    final manage = File(
      'lib/screens/vault/vault_manage_card_screen.dart',
    ).readAsStringSync();
    final gvvi = File(
      'lib/screens/vault/vault_gvvi_screen.dart',
    ).readAsStringSync();
    final scoped = '$manage\n$gvvi';

    expect(chip, contains('final Color? tone;'));
    expect(scoped, contains('GvChip('));
    for (final privateChip in [
      '_PillLabel',
      '_MetaChip',
      '_CountChip',
      '_InlineTag',
      '_VaultGvviChip',
      'ChoiceChip(',
    ]) {
      expect(scoped, isNot(contains(privateChip)));
    }
  });
}

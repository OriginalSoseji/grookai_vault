# ======================================================================
# scripts/migration_preflight_strict.ps1
# Grookai Vault - Strict migration preflight gate
#
# Modes:
#   - AuditLinkedSchema: prove linked ledger is clean and linked schema diff is empty
#   - PrePush: prove expected pending set only, detect duplicate pending objects,
#              and require local replay via `supabase db reset --local --yes`
#
# Notes:
#   - Fail-closed on any detected violation
#   - Uses column-aware parsing for `supabase migration list`
# ======================================================================

param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("AuditLinkedSchema", "PrePush")]
  [string]$Phase,

  [string[]]$ExpectedLocalOnlyIds = @(),

  [switch]$ConsolidationRelease525To531V1,
  [switch]$ConsolidationSchemaBaseline524V1,
  [switch]$MarketPriceRetentionBaselineV1,
  [switch]$MarketPriceRetentionReleaseV1,

  [switch]$BestOfGameDiscoveryReleaseV17,
  [switch]$SquarePriceBatchReleaseV1,
  [switch]$SquarePriceBatchBaselineV4,
  [switch]$SquarePriceBatchBaselineV3,
  [switch]$SquarePriceBatchBaselineV2,
  [switch]$SquarePriceBatchBaselineV1,
  [switch]$BestOfGameDiscoveryReleaseV16,
  [switch]$BestOfGameDiscoveryReleaseV15,
  [switch]$BestOfGameDiscoveryReleaseV14,
  [switch]$BestOfGameDiscoveryReleaseV13,
  [switch]$BestOfGameDiscoveryReleaseV11,
  [switch]$BestOfGameDiscoveryReleaseV10,
  [switch]$BestOfGameDiscoveryReleaseV9,
  [switch]$BestOfGameDiscoveryReleaseV8,
  [switch]$BestOfGameDiscoveryReleaseV7,
  [switch]$BestOfGameDiscoveryReleaseV6,
  [switch]$BestOfGameDiscoveryReleaseV5,
  [switch]$BestOfGameDiscoveryReleaseV4,
  [switch]$BestOfGameDiscoveryBaselineV3,
  [switch]$BestOfGameDiscoveryReleaseV2,
  [switch]$BestOfGameDiscoveryBaselineV2,
  [switch]$BestOfGameDiscoveryReleaseV1,
  [switch]$BestOfGameDiscoveryBaselineV1,
  [switch]$BestOfGamePrintingBaselineV1,
  [switch]$CrossTcgMarketReleaseV2,
  [switch]$ShroudedAliasDiscoveryReleaseV2,
  [switch]$ShroudedAliasDiscoveryBaselineV1,
  [switch]$LatiosAliasDiscoveryBaselineV5,
  [switch]$LatiosAliasDiscoveryReleaseV5,
  [switch]$LatiosAliasDiscoveryBaselineV4,
  [switch]$LatiosAliasDiscoveryReleaseV4,
  [switch]$LatiosAliasDiscoveryBaselineV3,
  [switch]$LatiosAliasDiscoveryReleaseV3,
  [switch]$LatiosAliasDiscoveryBaselineV2,
  [switch]$LatiosAliasDiscoveryReleaseV2,
  [switch]$LatiosAliasDiscoveryBaselineV1,
  [switch]$LatiosAliasDiscoveryReleaseV1,
  [switch]$Mcdonalds2021AliasDiscoveryBaselineV1,
  [switch]$Mcdonalds2021AliasDiscoveryReleaseV1,
  [switch]$PokemonGoAliasDiscoveryBaselineV1,
  [switch]$PokemonGoAliasDiscoveryReleaseV1,
  [switch]$PaldeanAliasDiscoveryBaselineV1,
  [switch]$PaldeanAliasDiscoveryReleaseV1,
  [switch]$PaldeanAliasDiscoveryBaselineV3,
  [switch]$PaldeanAliasDiscoveryReleaseV3,
  [switch]$PaldeanAliasDiscoveryBaselineV2,
  [switch]$PaldeanAliasDiscoveryReleaseV2,
  [switch]$PrismaticAliasDiscoveryBaselineV1,
  [switch]$PrismaticAliasDiscoveryBaselineV2,
  [switch]$PrismaticAliasDiscoveryReleaseV3,
  [switch]$PrismaticAliasDiscoveryReleaseV5,
  [switch]$PrismaticAliasDiscoveryReleaseV4,

  [switch]$SquareBaselineV1,
  [switch]$SquareCommerceBaselineV2,
  [switch]$SquareCommerceReleaseV3,
  [switch]$SquareCommerceReleaseV4,
  [switch]$SquareCommerceReleaseV5,
  [switch]$SquareCommerceReleaseV6,
  [switch]$VendorPricingReleaseV1,
  [switch]$SquareOnboardingReleaseV1,
  [switch]$SquareVaultRemovalReleaseV1,

  [switch]$EbaySellerPublisherBaselineV1,
  [switch]$EbaySellerPublisherReleaseV1,
  [switch]$EbaySellerPublisherRecoveryReleaseV1,

  [switch]$AppReviewedIntakeBaselineV1,
  [switch]$CollectorReviewedIntakeReleaseV1,
  [switch]$CollectorReviewedIntakeDateReleaseV1,
  [switch]$AppIntakeReconciliationV1,
  [switch]$OperationsAgentScheduleHealthV1,
  [switch]$ReconciledReplayAudit,
  [switch]$CollectorCameoIsolatedReplay,
  [switch]$StorefrontReleaseIsolatedReplay,
  [switch]$VendorBillingBaselineAudit,
  [switch]$StoreIndexBaselineAudit,
  [switch]$CustomImportBaselineAudit,
  [switch]$SellerBindingsBaselineAudit,
  [switch]$VendorSellerAdoptionBaselineAudit,
  [switch]$VendorSellerAdoptionReleaseV1,
  [switch]$VendorStockBaselineAudit,
  [switch]$VendorOrdersBaselineAudit,
  [switch]$VendorCheckoutBaselineAudit,
  [switch]$VendorOrderCancellationBaselineAudit,
  [switch]$VendorUnstartedOrderBaselineAudit,
  [switch]$VendorOrderRetryBaselineAudit,
  [switch]$VendorOrderFulfillmentBaselineAudit,
  [switch]$VendorOrderRefundsBaselineAudit,
  [switch]$VendorOrderNotificationsBaselineAudit,
  [switch]$VendorOrderNotificationsV2BaselineAudit,
  [switch]$VendorOrderResolutionsBaselineAudit,
  [switch]$VendorPreordersBaselineAudit,
  [switch]$VendorPreorderConflictBaselineAudit,
  [switch]$VendorBatchCommitBaselineAudit,
  [switch]$VendorBatchPrivateCopyBaselineAudit,
  [switch]$VendorBatchCancellationBaselineAudit,
  [switch]$VendorPreordersPilotApply,
  [switch]$VendorBatchCommitPilotApply,
  [switch]$VendorBatchCancellationPilotApply,
  [switch]$StorefrontProductionReleaseV1,
  [switch]$StorefrontProductionTrialsV1,
  [switch]$VendorStoreTeamBaselineAudit,
  [switch]$VendorStoreTeamWorkflowsBaselineAudit,
  [switch]$NativeImportRecoveryBaselineAudit,
  [switch]$CollectrImportFidelityBaselineAudit,
  [switch]$CollectrImportFidelityReleaseV1,
  [switch]$CollectrSealedReleaseV1,
  [switch]$CosmosPricingReleaseV1,
  [switch]$SearchDatabaseLatencyV1,
  [switch]$ReceiptCloudV1,
  [switch]$SalesCartBaselineV1,
  [switch]$SalesDeskProBaselineV1,
  [switch]$SalesTradeBaselineV1,
  [switch]$ReceiptDeliveryBaselineV1,
  [switch]$ReceiptDeliveryReleaseV1,
  [switch]$SalesSplitPaymentsReleaseV1,
  [switch]$CollectrCostBaselineV1,
  [switch]$CollectrCostReleaseV1,
  [switch]$SalesTradeReleaseV1,
  [switch]$SalesDeskProReleaseV1,
  [switch]$SalesCartReleaseV1,
  [switch]$SearchNamePlanV1,
  [switch]$JungleEditionBaselineAudit,
  [switch]$JungleEditionBaseline412Audit,
  [switch]$JungleEditionAliasBaselineAudit,
  [switch]$JungleEditionSourceBaselineAudit,
  [switch]$JungleEditionSearchBaselineAudit,
  [switch]$JungleSlabBaselineAudit,
  [switch]$JungleReceiptBaselineAudit,
  [switch]$JungleReleaseV32,
  [switch]$JungleReleaseV35,
  [switch]$JungleProjectionV37,
  [switch]$JungleSalesCartBaselineAudit,
  [switch]$JungleSalesDeskBaselineAudit,
  [switch]$NativeImportRecoveryReleaseV1,
  [switch]$VendorStoreTeamReleaseV1,
  [switch]$VendorStoreTeamHardeningV1,
  [switch]$VendorStoreTeamWorkflowsV1,
  [switch]$VendorStoreCatalogBaselineAudit,
  [string]$InspectionDeps,
  [string]$AuditEnvFile,
  [string]$AuditOutDir
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

# BEGIN CONSOLIDATION_RELEASE_525_TO_531_V1
if ($ConsolidationRelease525To531V1) {
  $allowed = @('Phase','ConsolidationRelease525To531V1','AuditOutDir')
  if ($Phase -eq 'PrePush') { $allowed += 'ExpectedLocalOnlyIds' }
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  $exact = '20261124230000,20261124231000,20261124232000,20261124233000,20261124234000,20261124235000'
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowed }).Count -gt 0 -or
      ($Phase -eq 'AuditLinkedSchema' -and $requested.Count -ne 0) -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne $exact) -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Consolidation525To531 permits only its fixed AuditLinkedSchema or exact-six PrePush. No mixed scopes, target overrides or apply.'
  }
  $scopeArgs = @($Phase, "--out-dir=$AuditOutDir")
  if ($Phase -eq 'PrePush') { $scopeArgs += "--expected-ids=$exact" }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_consolidation_release_525_to531_v1.mjs') @scopeArgs
  exit $LASTEXITCODE
}
# END CONSOLIDATION_RELEASE_525_TO_531_V1

# BEGIN CONSOLIDATION_SCHEMA_BASELINE_524_V1
if ($ConsolidationSchemaBaseline524V1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','ConsolidationSchemaBaseline524V1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Consolidation524 is exact-history AuditLinkedSchema only. No PrePush, pending IDs, mixed flags or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_consolidation_schema_baseline_524_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}
# END CONSOLIDATION_SCHEMA_BASELINE_524_V1

if ($MarketPriceRetentionReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','MarketPriceRetentionReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261124010000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261124010000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Market price retention release V1 requires only ID20261124010000 at canonical523; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_market_price_retention_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($MarketPriceRetentionBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','MarketPriceRetentionBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Market retention baseline is read-only AuditLinkedSchema only, with a new bounded output directory and exact520 history. No candidate or PrePush authority.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_market_price_retention_baseline_v1.mjs') $AuditOutDir
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV17) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV17','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261124040000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261124040000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V17 requires only ID20261124040000 at canonical522; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v17.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquarePriceBatchReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  $exact = '20261124230000,20261124231000,20261124232000,20261124233000,20261124234000,20261124235000'
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquarePriceBatchReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne $exact) -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne $exact) -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Square price batch release V1 requires only the exact six late-day IDs at canonical524; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_price_batch_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  if ($LASTEXITCODE -ne 0) { throw 'Square price batch release V1 failed.' }
  exit 0
}

if ($SquarePriceBatchBaselineV4) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquarePriceBatchBaselineV4','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'SquarePriceBatchBaselineV4 admits only its named read-only AuditLinkedSchema scope; no apply, PrePush, combined flags or target override.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_price_batch_baseline_v4.mjs') $Phase "--out-dir=$AuditOutDir"
  if ($LASTEXITCODE -ne 0) { throw 'SquarePriceBatchBaselineV4 failed.' }
  exit 0
}

if ($SquarePriceBatchBaselineV3) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquarePriceBatchBaselineV3','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'SquarePriceBatchBaselineV3 admits only its named read-only AuditLinkedSchema scope; no apply, PrePush, combined flags or target override.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_price_batch_baseline_v3.mjs') $Phase "--out-dir=$AuditOutDir"
  if ($LASTEXITCODE -ne 0) { throw 'SquarePriceBatchBaselineV3 failed.' }
  exit 0
}

if ($SquarePriceBatchBaselineV2) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquarePriceBatchBaselineV2','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'SquarePriceBatchBaselineV2 admits only its named read-only AuditLinkedSchema scope; no apply, PrePush, combined flags or target override.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_price_batch_baseline_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  if ($LASTEXITCODE -ne 0) { throw 'SquarePriceBatchBaselineV2 failed.' }
  exit 0
}

if ($SquarePriceBatchBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquarePriceBatchBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'SquarePriceBatchBaselineV1 admits only its named read-only AuditLinkedSchema scope; no apply, PrePush, combined flags or target override.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_price_batch_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  if ($LASTEXITCODE -ne 0) { throw 'SquarePriceBatchBaselineV1 failed.' }
  exit 0
}

if ($BestOfGameDiscoveryReleaseV16) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV16','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261123220000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261123220000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V16 requires only ID20261123220000 at canonical521; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v16.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV15) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV15','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261123190000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261123190000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V15 requires only index ID20261123190000 at canonical520; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v15.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV14) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV14','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261123050000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261123050000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V14 requires exact forward ID20261123050000 at canonical519; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v14.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV13) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV13','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261123050000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261123050000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V13 requires exact forward ID20261123050000 at canonical519; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v13.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV11) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV11','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261123000500') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261123000500') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V11 requires exact forward ID20261123000500 at canonical518; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v11.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV10) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV10','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261122194000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261122194000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V10 requires exact forward ID20261122194000 at canonical517; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v10.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV9) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV9','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261122194000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261122194000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V9 requires exact forward ID20261122194000 at canonical517; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v9.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV8) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV8','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261122164500') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261122164500') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V8 requires exact forward ID20261122164500 at canonical516; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v8.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV7) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV7','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261120150500,20261120153000,20261120160000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261120150500,20261120153000,20261120160000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V7 requires exact forward IDs20261120150500,20261120153000,20261120160000 at canonical513; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v7.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV6) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV6','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261120150500,20261120153000,20261120160000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261120150500,20261120153000,20261120160000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V6 requires exact forward IDs20261120150500,20261120153000,20261120160000 at canonical513; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v6.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV5) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV5','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261120150500,20261120153000,20261120160000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261120150500,20261120153000,20261120160000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V5 requires exact forward IDs20261120150500,20261120153000,20261120160000 at canonical513; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v5.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV4) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV4','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261120150500,20261120153000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261120150500,20261120153000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V4 requires exact forward IDs20261120150500,20261120153000 at canonical513; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v4.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryBaselineV3) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryBaselineV3','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery baseline V3 is read-only at canonical513; no candidate, PrePush, mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_best_of_game_discovery_baseline_v3.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV2) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV2','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261120081500') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261120081500') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V2 requires exact candidate20261120081500 at canonical512; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryBaselineV2) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryBaselineV2','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery baseline V2 is read-only at canonical512; no candidate, PrePush, mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_best_of_game_discovery_baseline_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261120081500') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261120081500') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery release V1 requires exact candidate20261120081500 at canonical511.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_best_of_game_discovery_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGameDiscoveryBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGameDiscoveryBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game discovery baseline V1 is read-only at canonical511; no candidate, PrePush or apply authority.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_best_of_game_discovery_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($BestOfGamePrintingBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','BestOfGamePrintingBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Best of Game printing baseline V1 is read-only at canonical511; no PrePush or apply authority.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_best_of_game_printing_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($CrossTcgMarketReleaseV2) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','CrossTcgMarketReleaseV2','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261120063000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261120063000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Cross-TCG Market V2 requires exact512 and canonical511; no mixed scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_cross_tcg_market_release_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($ShroudedAliasDiscoveryReleaseV2) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','ShroudedAliasDiscoveryReleaseV2','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118180000,20261118181500') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118180000,20261118181500') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Shrouded release V2 requires the exact510+511 candidates and canonical509 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_shrouded_alias_release_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($ShroudedAliasDiscoveryBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','ShroudedAliasDiscoveryBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Shrouded Fable baseline V1 is audit-only at canonical509 with a new bounded directory.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_shrouded_alias_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryBaselineV5) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryBaselineV5','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios baseline V5 is audit-only at canonical507 with a new bounded directory.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_latios_alias_baseline_v5.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryReleaseV5) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryReleaseV5','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118160000,20261118163000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118160000,20261118163000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios release V5 requires the exact508+509 candidates and canonical507 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_latios_alias_release_v5.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryBaselineV4) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryBaselineV4','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios baseline V4 is audit-only at canonical507 with a new bounded directory.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_latios_alias_baseline_v4.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryReleaseV4) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryReleaseV4','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118160000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118160000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios release V4 requires the sole508 candidate and canonical507 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_latios_alias_release_v4.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryBaselineV3) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryBaselineV3','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios baseline V3 is audit-only at canonical505 with a new bounded directory.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_latios_alias_baseline_v3_r2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryReleaseV3) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryReleaseV3','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118140000,20261118143000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118140000,20261118143000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios release V3 requires the exact506+507 forward candidates and canonical505 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_latios_alias_release_v3.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryBaselineV2) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryBaselineV2','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios baseline V2 is audit-only at canonical505 with a new bounded directory.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_latios_alias_baseline_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryReleaseV2) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryReleaseV2','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118140000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118140000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios release V2 requires the sole506 forward candidate and canonical505 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_latios_alias_release_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios baseline V1 is audit-only with a new bounded directory and canonical504 target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_latios_alias_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($LatiosAliasDiscoveryReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','LatiosAliasDiscoveryReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118120000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118120000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Latios release V1 requires the exact505 discovery candidate, a new audit directory and canonical504 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_latios_alias_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($Mcdonalds2021AliasDiscoveryBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','Mcdonalds2021AliasDiscoveryBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'McDonalds 2021 baseline V1 is audit-only with a new bounded directory and canonical503 target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_mcdonalds_2021_alias_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($Mcdonalds2021AliasDiscoveryReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','Mcdonalds2021AliasDiscoveryReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118080000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118080000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'McDonalds 2021 release V1 requires the exact504 discovery candidate, a new audit directory and canonical503 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_mcdonalds_2021_alias_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PokemonGoAliasDiscoveryBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PokemonGoAliasDiscoveryBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Pokemon GO baseline V1 is audit-only with a new bounded directory and canonical502 target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_pokemon_go_alias_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PokemonGoAliasDiscoveryReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PokemonGoAliasDiscoveryReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118050000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118050000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Pokemon GO release V1 requires the exact503 discovery candidate, a new audit directory and canonical502 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_pokemon_go_alias_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PaldeanAliasDiscoveryBaselineV3) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PaldeanAliasDiscoveryBaselineV3','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Paldean baseline V3 is audit-only with a new bounded directory and canonical501 target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_paldean_alias_baseline_v3.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PaldeanAliasDiscoveryReleaseV3) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PaldeanAliasDiscoveryReleaseV3','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118033000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118033000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Paldean release V3 requires the exact502 document-guard candidate, a new audit directory and canonical501 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_paldean_alias_release_v3.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PaldeanAliasDiscoveryBaselineV2) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PaldeanAliasDiscoveryBaselineV2','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Paldean baseline V2 is audit-only with a new bounded directory and canonical500 target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_paldean_alias_baseline_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PaldeanAliasDiscoveryReleaseV2) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PaldeanAliasDiscoveryReleaseV2','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118021500') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118021500') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Paldean release V2 requires the exact501 cache candidate, a new audit directory and canonical500 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_paldean_alias_release_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PaldeanAliasDiscoveryBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PaldeanAliasDiscoveryBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Paldean baseline V1 is audit-only with a new bounded directory and canonical499 target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_paldean_alias_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PaldeanAliasDiscoveryReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PaldeanAliasDiscoveryReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261118000000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261118000000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Paldean release V1 requires the exact500 candidate, a new audit directory and the canonical499 baseline.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_paldean_alias_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PrismaticAliasDiscoveryReleaseV5) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  $exactIds = '20261117220000'
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PrismaticAliasDiscoveryReleaseV5','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne $exactIds) -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne $exactIds) -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Prismatic release V5 requires the exact forward guard, a new audit directory and the canonical target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_prismatic_alias_release_v5.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PrismaticAliasDiscoveryReleaseV4) {
  if (Test-Path (Join-Path $PSScriptRoot 'schema/prismatic_alias_candidate_v5.json')) {
    throw 'The production identity-query guard requires the V5 forward release scope.'
  }
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  $exactIds = '20261117190000,20261117200000'
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PrismaticAliasDiscoveryReleaseV4','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne $exactIds) -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne $exactIds) -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Prismatic release V4 requires both exact candidates and a new audit directory, with one release scope and the canonical target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_prismatic_alias_release_v4.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PrismaticAliasDiscoveryReleaseV3) {
  if (Test-Path (Join-Path $PSScriptRoot 'schema/prismatic_alias_candidate_v4.json')) {
    throw 'The free-text legacy set repair requires the complete V4 candidate pair.'
  }
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PrismaticAliasDiscoveryReleaseV3','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261117190000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261117190000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Prismatic release V3 requires the exact atomic candidate and a new audit directory, with one release scope and the canonical target.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_prismatic_alias_release_v3.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($PrismaticAliasDiscoveryBaselineV1 -or $PrismaticAliasDiscoveryBaselineV2) {
  if (Test-Path (Join-Path $PSScriptRoot 'schema/prismatic_alias_candidate_v3.json')) {
    throw 'The atomic Prismatic package requires its separately bounded V3 release scope.'
  }
  if ($Phase -ne 'AuditLinkedSchema' -or
      ($PrismaticAliasDiscoveryBaselineV1 -and $PrismaticAliasDiscoveryBaselineV2) -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','PrismaticAliasDiscoveryBaselineV1','PrismaticAliasDiscoveryBaselineV2','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Prismatic baseline admits read-only AuditLinkedSchema only; no PrePush, apply, target override, pending IDs, or combined modes.'
  }
  if ($PrismaticAliasDiscoveryBaselineV1 -and (Test-Path (Join-Path $PSScriptRoot 'schema/prismatic_alias_candidate_v2.json'))) {
    throw 'The two-candidate forward repair requires the separately bounded Prismatic V2 baseline mode.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_prismatic_alias_baseline_v1.mjs') "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareVaultRemovalReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareVaultRemovalReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261114080000') -or
      ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261114080000') -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Square Vault removal permits only the bounded495-to496 candidate, a new audit directory, and no combined scope or target override.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_vault_removal_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareOnboardingReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareOnboardingReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261113050000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Square onboarding permits only the pinned494-to495 candidate, a new bounded audit directory, and no combined scope or target override.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_onboarding_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($VendorPricingReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','VendorPricingReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261112180000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Vendor pricing release permits only the single pinned493-to494 candidate, a new bounded audit directory, and no combined scope or target override.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_vendor_pricing_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareCommerceReleaseV6) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareCommerceReleaseV6','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261111051000,20261111060000,20261111063000,20261111080000,20261111130000,20261111133000,20261111134500,20261111140000,20261111170000,20261111173000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Square commerce release V6 permits only exact ten pinned candidates from483 to493 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_release_v6.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareCommerceReleaseV5) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareCommerceReleaseV5','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261111051000,20261111060000,20261111063000,20261111080000,20261111130000,20261111133000,20261111134500,20261111140000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Square commerce release V5 permits only exact eight pinned candidates from483 to491 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_release_v5.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareCommerceReleaseV4) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareCommerceReleaseV4','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261111051000,20261111060000,20261111063000,20261111080000,20261111130000,20261111133000,20261111134500' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Square commerce release V4 permits only exact seven pinned candidates from483 to490 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_release_v4.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareCommerceReleaseV3) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareCommerceReleaseV3','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261111051000,20261111060000,20261111063000,20261111080000,20261111130000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Square commerce release permits only exact five pinned candidates from483 to488 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_release_v3.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or [string]::IsNullOrWhiteSpace($AuditOutDir) -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareBaselineV1','AuditOutDir') }).Count -gt 0) {
    throw 'Square baseline permits only read-only AuditLinkedSchema at exact483, with new private AuditOutDir; no PrePush, candidates, combined scopes or target overrides.'
  }
  & node (Join-Path $PSScriptRoot 'schema/verify_square_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($SquareCommerceBaselineV2) {
  if ($Phase -ne 'AuditLinkedSchema' -or [string]::IsNullOrWhiteSpace($AuditOutDir) -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SquareCommerceBaselineV2','AuditOutDir') }).Count -gt 0) {
    throw 'Square commerce starting baseline permits read-only AuditLinkedSchema only, exact483 history plus three pinned local candidates; no PrePush, apply, combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_square_commerce_baseline_v2.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($EbaySellerPublisherRecoveryReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','EbaySellerPublisherRecoveryReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261028112000,20261028174000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Seller publisher recovery release permits only exact 20261028112000,20261028174000 from479 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_ebay_seller_recovery_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($EbaySellerPublisherReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','EbaySellerPublisherReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261028112000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Seller publisher release permits only exact 20261028112000 from479 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_ebay_seller_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($EbaySellerPublisherBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or [string]::IsNullOrWhiteSpace($AuditOutDir) -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','EbaySellerPublisherBaselineV1','AuditOutDir') }).Count -gt 0) {
    throw 'Seller publisher baseline permits only read-only AuditLinkedSchema at479 with a new bounded private AuditOutDir; no pending IDs, combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_ebay_seller_baseline_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($CollectorReviewedIntakeDateReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','CollectorReviewedIntakeDateReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261028020000,20261028050700' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Reviewed intake date release permits only exact 20261028020000 and 20261028050700 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_reviewed_intake_date_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($CollectorReviewedIntakeReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','CollectorReviewedIntakeReleaseV1','ExpectedLocalOnlyIds','AuditOutDir') }).Count -gt 0 -or
      ($requested -join ',') -ne '20261028020000' -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Reviewed collector intake release permits only exact 20261028020000 with a new bounded private AuditOutDir; no combined scopes or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_reviewed_intake_release_v1.mjs') $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($AppReviewedIntakeBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or
      @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','AppReviewedIntakeBaselineV1','AuditOutDir') }).Count -gt 0 -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Reviewed intake baseline permits read-only AuditLinkedSchema at fixed 477 only, with new private AuditOutDir; no candidates, PrePush, combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_reviewed_intake_baseline_v1.mjs') $AuditOutDir
  exit $LASTEXITCODE
}

if ($AppIntakeReconciliationV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  $allowedParameters = @('Phase','AppIntakeReconciliationV1','ExpectedLocalOnlyIds','AuditOutDir')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or
      ($requested -join ',') -ne '20261027230000' -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'App intake reconciliation permits only exact migration 20261027230000 with new private AuditOutDir; no combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_app_intake_reconciliation_v1.mjs') `
    $Phase "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($OperationsAgentScheduleHealthV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  $allowedParameters = @('Phase','OperationsAgentScheduleHealthV1','ExpectedLocalOnlyIds','AuditEnvFile','AuditOutDir')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or
      ($requested -join ',') -ne '20261016150000' -or
      [string]::IsNullOrWhiteSpace($AuditEnvFile) -or
      [string]::IsNullOrWhiteSpace($AuditOutDir)) {
    throw 'Operations agent schedule health permits only exact migration 20261016150000 with explicit AuditEnvFile and new AuditOutDir.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_operations_agent_schedule_health_v1.mjs') `
    $Phase "--env-file=$AuditEnvFile" "--out-dir=$AuditOutDir"
  exit $LASTEXITCODE
}

if ($CollectrCostReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','CollectrCostReleaseV1','ExpectedLocalOnlyIds') }).Count -gt 0 -or ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261008100000') -or ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261008100000')) {
    throw 'Collectr cost release permits only 20261008100000, without combined scopes or overrides.'
  }
  & node --use-system-ca --dns-result-order=ipv4first (Join-Path $PSScriptRoot 'schema/verify_collectr_cost_release_v1.mjs') $Phase
  exit $LASTEXITCODE
}

if ($CollectrCostBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','CollectrCostBaselineV1') }).Count -gt 0) {
    throw 'Collectr cost baseline permits read-only AuditLinkedSchema only, without combined scopes or overrides.'
  }
  & node --use-system-ca --dns-result-order=ipv4first (Join-Path $PSScriptRoot 'schema/audit_collectr_cost_baseline_v1.mjs') $Phase
  exit $LASTEXITCODE
}

if ($SalesSplitPaymentsReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SalesSplitPaymentsReleaseV1','ExpectedLocalOnlyIds') }).Count -gt 0 -or ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261006140000') -or ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261006140000')) {
    throw 'Split payments release permits only 20261006140000, without combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_sales_split_payments_release_v1.mjs') $Phase
  exit $LASTEXITCODE
}

if ($ReceiptDeliveryReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','ReceiptDeliveryReleaseV1','ExpectedLocalOnlyIds') }).Count -gt 0 -or ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261015090000') -or ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261015090000')) {
    throw 'Receipt delivery release permits only 20261015090000, without combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_receipt_delivery_release_v1.mjs') $Phase
  exit $LASTEXITCODE
}

if ($ReceiptDeliveryBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','ReceiptDeliveryBaselineV1') }).Count -gt 0) {
    throw 'Receipt delivery baseline is read-only; no apply, reset or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_receipt_delivery_baseline_v1.mjs')
  exit $LASTEXITCODE
}

if ($CollectrSealedReleaseV1) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','CollectrSealedReleaseV1','ExpectedLocalOnlyIds') }).Count -gt 0 -or ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261005080000') -or ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261005080000')) {
    throw 'Collectr sealed release permits only 20261005080000, without combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_collectr_sealed_release_v1.mjs') $Phase
  exit $LASTEXITCODE
}

if ($JungleProjectionV37) {
  $requested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleProjectionV37','ExpectedLocalOnlyIds') }).Count -gt 0 -or ($requested.Count -gt 0 -and ($requested -join ',') -ne '20261004090000') -or ($Phase -eq 'PrePush' -and ($requested -join ',') -ne '20261004090000')) {
    throw 'Jungle projection permits only 20261004090000, without combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_jungle_projection_v37.mjs') $Phase
  exit $LASTEXITCODE
}

if ($JungleSalesDeskBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleSalesDeskBaselineAudit') }).Count -gt 0) {
    throw 'Jungle sales-desk baseline is read-only and cannot combine scopes or authorize PrePush.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v12.mjs')
  exit $LASTEXITCODE
}

if ($JungleSalesCartBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleSalesCartBaselineAudit') }).Count -gt 0) {
    throw 'Jungle sales-cart baseline is read-only and cannot combine scopes or authorize PrePush.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v11.mjs')
  exit $LASTEXITCODE
}

if ($JungleReleaseV35) {
  $jungleExpected = @('20261001050000','20261001203000','20261001211000','20261001213000','20261001220000','20261001223000','20261001224000','20261002010000')
  $jungleRequested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleReleaseV35','ExpectedLocalOnlyIds') }).Count -gt 0 -or ($jungleRequested.Count -gt 0 -and ($jungleRequested -join ',') -ne ($jungleExpected -join ',')) -or ($Phase -eq 'PrePush' -and ($jungleRequested -join ',') -ne ($jungleExpected -join ','))) {
    throw 'Jungle V35 permits only the exact eight migrations, without combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_jungle_release_v35.mjs') $Phase
  exit $LASTEXITCODE
}

if ($JungleReleaseV32) {
  $jungleExpected = @('20261001050000','20261001203000','20261001211000','20261001213000','20261001220000','20261001223000','20261001224000','20261002010000')
  $jungleRequested = @($ExpectedLocalOnlyIds | ForEach-Object { $_ -split ',' } | Sort-Object)
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleReleaseV32','ExpectedLocalOnlyIds') }).Count -gt 0 -or ($jungleRequested.Count -gt 0 -and ($jungleRequested -join ',') -ne ($jungleExpected -join ',')) -or ($Phase -eq 'PrePush' -and ($jungleRequested -join ',') -ne ($jungleExpected -join ','))) {
    throw 'Jungle V32 permits only the exact eight migrations, without combined scopes or overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/verify_jungle_release_v32.mjs') $Phase
  exit $LASTEXITCODE
}

if ($JungleReceiptBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleReceiptBaselineAudit') }).Count -gt 0) {
    throw 'Jungle receipt baseline is read-only and cannot combine scopes or authorize PrePush.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v10.mjs')
  exit $LASTEXITCODE
}

if ($JungleSlabBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleSlabBaselineAudit') }).Count -gt 0) {
    throw 'Jungle slab baseline is read-only and cannot combine scopes or authorize PrePush.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v9.mjs')
  exit $LASTEXITCODE
}

if ($JungleEditionSearchBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleEditionSearchBaselineAudit') }).Count -gt 0) {
    throw 'Jungle search baseline is read-only and cannot combine scopes or authorize PrePush.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v8.mjs')
  exit $LASTEXITCODE
}

if ($SalesTradeBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SalesTradeBaselineV1') }).Count -gt 0) {
    throw 'Sales trade baseline is read-only AuditLinkedSchema only.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_sales_trade_baseline_v1.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'Sales trade baseline failed.' }
  exit 0
}

if ($SalesDeskProBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SalesDeskProBaselineV1') }).Count -gt 0) {
    throw 'Sales desk baseline is read-only; no combined scopes, PrePush or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_sales_desk_pro_baseline_v1.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'Sales desk baseline audit failed.' }
  exit 0
}

if ($SalesCartBaselineV1) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','SalesCartBaselineV1') }).Count -gt 0) {
    throw 'Sales cart baseline is read-only; no combined scopes, PrePush or target overrides.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_sales_cart_baseline_v1.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'Sales cart baseline failed; no schema work or application qualified.' }
  exit 0
}

if ($CollectrImportFidelityBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','CollectrImportFidelityBaselineAudit') }).Count -gt 0) {
    throw 'Collectr fidelity baseline is read-only and cannot combine scopes or authorize PrePush.'
  }
  & node --use-system-ca (Join-Path $PSScriptRoot 'schema/audit_collectr_import_baseline_v1.mjs')
  if ($LASTEXITCODE -ne 0) { throw 'Collectr baseline differs; no schema work/apply is qualified.' }
  Write-Host 'STRICT COLLECTR BASELINE PASS — read-only, no PrePush or apply authority.'
  exit 0
}

$script:PreflightStartedAt = Get-Date
$script:StepIndex = 0

function Format-Elapsed([TimeSpan]$elapsed) {
  return "{0:hh\:mm\:ss\.fff}" -f $elapsed
}

function Write-TimerMarker([string]$message) {
  $elapsed = (Get-Date) - $script:PreflightStartedAt
  Write-Host "[strict-preflight][$(Format-Elapsed $elapsed)] $message"
}

function Write-Section([string]$title) {
  Write-Host ""
  Write-Host "============================================================"
  Write-Host $title
  Write-Host "============================================================"
  Write-TimerMarker "section: $title"
}

function Fail([string]$message) {
  Write-Error $message
  exit 1
}

function Require-Command([string]$name) {
  $cmd = Get-Command $name -ErrorAction SilentlyContinue
  if (-not $cmd) {
    Fail "Required command not found in PATH: $name"
  }
}

function Invoke-ExternalCommand {
  param(
    [Parameter(Mandatory = $true)]
    [string]$FileName,

    [Parameter(Mandatory = $true)]
    [string[]]$Arguments
  )

  $argumentPreview = $Arguments -join " "
  $script:StepIndex += 1
  $stepNumber = $script:StepIndex
  $stepStartedAt = Get-Date
  Write-TimerMarker "step ${stepNumber} start: ${FileName} ${argumentPreview}"

  $stdoutPath = Join-Path ([System.IO.Path]::GetTempPath()) ("grookai-strict-preflight-{0}-stdout.log" -f ([guid]::NewGuid().ToString("N")))
  $stderrPath = Join-Path ([System.IO.Path]::GetTempPath()) ("grookai-strict-preflight-{0}-stderr.log" -f ([guid]::NewGuid().ToString("N")))
  try {
    & $FileName @Arguments 1> $stdoutPath 2> $stderrPath
    $exitCode = $LASTEXITCODE
  } catch {
    Fail "Failed to launch ${FileName}: $($_.Exception.Message)"
  }

  $stdOut = if (Test-Path $stdoutPath) { Get-Content -LiteralPath $stdoutPath -Raw } else { "" }
  Write-TimerMarker "step ${stepNumber} stdout read complete"
  $stdErr = if (Test-Path $stderrPath) { Get-Content -LiteralPath $stderrPath -Raw } else { "" }
  Write-TimerMarker "step ${stepNumber} stderr read complete"
  Remove-Item -LiteralPath $stdoutPath, $stderrPath -Force -ErrorAction SilentlyContinue
  $stepElapsed = (Get-Date) - $stepStartedAt
  Write-TimerMarker "step ${stepNumber} exit=$exitCode elapsed=$(Format-Elapsed $stepElapsed)"

  return [pscustomobject]@{
    Command  = "$FileName $argumentPreview"
    ExitCode = $exitCode
    StdOut   = $stdOut
    StdErr   = $stdErr
  }
}

function Invoke-SupabaseCommand {
  param(
    [Parameter(Mandatory = $true)]
    [string[]]$Arguments
  )

  $preview = $Arguments -join " "
  Write-Host "Running: supabase $preview"
  return Invoke-ExternalCommand -FileName "cmd.exe" -Arguments (@("/c", "supabase") + $Arguments)
}

function Write-BoundedText {
  param(
    [Parameter(Mandatory = $true)]
    [string]$Text,

    [int]$MaxChars = 12000
  )

  $trimmed = $Text.TrimEnd()
  if ($trimmed.Length -le $MaxChars) {
    Write-Host $trimmed
    return
  }

  Write-Host $trimmed.Substring(0, $MaxChars)
  Write-Host ""
  Write-Host "[strict-preflight] transcript truncated after $MaxChars chars from $($trimmed.Length) total chars"
}

function Write-CommandTranscript($result) {
  if (-not [string]::IsNullOrWhiteSpace($result.StdOut)) {
    Write-Host "[stdout]"
    Write-BoundedText -Text $result.StdOut
  }

  if (-not [string]::IsNullOrWhiteSpace($result.StdErr)) {
    if ($result.ExitCode -eq 0) {
      Write-Host "[stderr/info]"
      Write-BoundedText -Text $result.StdErr
    } else {
      Write-Host "[stderr/error]"
      Write-BoundedText -Text $result.StdErr
    }
  }
}

function New-IdSet {
  return New-Object 'System.Collections.Generic.HashSet[string]'
}

function Parse-MigrationListTable {
  param(
    [Parameter(Mandatory = $true)]
    [string]$StdOut
  )

  $rows = @()
  $pending = @()
  $error = @()

  foreach ($line in ($StdOut -split "`r?`n")) {
    $trimmed = $line.Trim()
    if ([string]::IsNullOrWhiteSpace($trimmed)) {
      continue
    }

    if ($trimmed -match '(?i)\bpending\b') {
      $pending += $line
    }

    if ($trimmed -match '(?i)\berror\b') {
      $error += $line
    }

    $match = [regex]::Match($line, '^\s*(\d{8,14})?\s*\|\s*(\d{8,14})?\s*\|\s*(.+?)\s*$')
    if (-not $match.Success) {
      continue
    }

    $rows += [pscustomobject]@{
      Local  = $match.Groups[1].Value.Trim()
      Remote = $match.Groups[2].Value.Trim()
      Time   = $match.Groups[3].Value.Trim()
      Raw    = $line
    }
  }

  $appliedIds = @()
  $localOnlyIds = @()
  $remoteOnlyIds = @()

  foreach ($row in $rows) {
    if (-not [string]::IsNullOrWhiteSpace($row.Local) -and -not [string]::IsNullOrWhiteSpace($row.Remote)) {
      $appliedIds += $row.Local
    } elseif (-not [string]::IsNullOrWhiteSpace($row.Local) -and [string]::IsNullOrWhiteSpace($row.Remote)) {
      $localOnlyIds += $row.Local
    } elseif ([string]::IsNullOrWhiteSpace($row.Local) -and -not [string]::IsNullOrWhiteSpace($row.Remote)) {
      $remoteOnlyIds += $row.Remote
    }
  }

  return [pscustomobject]@{
    Rows          = $rows
    Pending       = @($pending | Select-Object -Unique)
    Error         = @($error | Select-Object -Unique)
    AppliedIds    = @($appliedIds | Sort-Object -Unique)
    LocalOnlyIds  = @($localOnlyIds | Sort-Object -Unique)
    RemoteOnlyIds = @($remoteOnlyIds | Sort-Object -Unique)
  }
}

function Get-RepoMigrationFiles {
  param(
    [Parameter(Mandatory = $true)]
    [string]$RepoRoot
  )

  $migrationPath = Join-Path $RepoRoot "supabase\migrations"
  $files = @()

  Get-ChildItem -Path $migrationPath -File -Filter "*.sql" | Sort-Object Name | ForEach-Object {
    $id = $null
    if ($_.BaseName -match '^(\d{8,14})') {
      $id = $matches[1]
    }

    $files += [pscustomobject]@{
      Id   = $id
      Name = $_.Name
      Path = $_.FullName
    }
  }

  return $files
}

function Get-DuplicateTimestampGroups {
  param(
    [Parameter(Mandatory = $true)]
    [object[]]$MigrationFiles
  )

  return @(
    $MigrationFiles |
      Where-Object { -not [string]::IsNullOrWhiteSpace($_.Id) } |
      Group-Object Id |
      Where-Object { $_.Count -gt 1 } |
      Sort-Object Name
  )
}

function Normalize-Identifier([string]$identifier) {
  if ([string]::IsNullOrWhiteSpace($identifier)) {
    return ""
  }

  return (($identifier -replace '"', '').Trim()).ToLowerInvariant()
}

function Normalize-SchemaQualifiedName {
  param(
    [string]$Schema,
    [string]$Name
  )

  $schemaPart = Normalize-Identifier $Schema
  $namePart = Normalize-Identifier $Name

  if ([string]::IsNullOrWhiteSpace($schemaPart)) {
    $schemaPart = "public"
  }

  return "$schemaPart.$namePart"
}

function Get-ObjectDuplicates {
  param(
    [Parameter(Mandatory = $true)]
    [object[]]$PendingFiles
  )

  $indexDefinitions = @()
  $viewDefinitions = @()
  $functionDefinitions = @()

  foreach ($file in $PendingFiles) {
    $content = Get-Content -Path $file.Path -Raw

    foreach ($match in [regex]::Matches($content, '(?im)\bcreate\s+(?:unique\s+)?index\s+(?:concurrently\s+)?(?:if\s+not\s+exists\s+)?(?:(?:"[^"]+"|[a-zA-Z_][\w$]*)\s*\.)?(?:(?<schema>"[^"]+"|[a-zA-Z_][\w$]*)\s*\.)?(?<name>"[^"]+"|[a-zA-Z_][\w$]*)\b')) {
      $normalizedName = Normalize-SchemaQualifiedName -Schema $match.Groups['schema'].Value -Name $match.Groups['name'].Value
      $indexDefinitions += [pscustomobject]@{
        Type = "index"
        Name = $normalizedName
        File = $file.Name
      }
    }

    foreach ($match in [regex]::Matches($content, '(?im)\bcreate\s+(?:or\s+replace\s+)?view\s+(?:(?<schema>"[^"]+"|[a-zA-Z_][\w$]*)\s*\.)?(?<name>"[^"]+"|[a-zA-Z_][\w$]*)\b')) {
      $normalizedName = Normalize-SchemaQualifiedName -Schema $match.Groups['schema'].Value -Name $match.Groups['name'].Value
      $viewDefinitions += [pscustomobject]@{
        Type = "view"
        Name = $normalizedName
        File = $file.Name
      }
    }

    $functionStartPattern = [regex]'(?im)\bcreate\s+(?:or\s+replace\s+)?function\s+((?:(?:"[^"]+"|[a-zA-Z_][\w$]*)\s*\.)?(?:"[^"]+"|[a-zA-Z_][\w$]*))\s*\('
    $functionMatches = $functionStartPattern.Matches($content)

    foreach ($match in $functionMatches) {
      $qualifiedName = $match.Groups[1].Value
      $nameParts = $qualifiedName -split '\s*\.\s*', 2
      $schemaName = if ($nameParts.Count -eq 2) { $nameParts[0] } else { "public" }
      $functionName = if ($nameParts.Count -eq 2) { $nameParts[1] } else { $nameParts[0] }

      $openParenIndex = $match.Index + $match.Length - 1
      $depth = 0
      $closeParenIndex = -1

      for ($i = $openParenIndex; $i -lt $content.Length; $i++) {
        $char = $content[$i]
        if ($char -eq '(') {
          $depth += 1
        } elseif ($char -eq ')') {
          $depth -= 1
          if ($depth -eq 0) {
            $closeParenIndex = $i
            break
          }
        }
      }

      if ($closeParenIndex -lt 0) {
        continue
      }

      $argumentSignature = $content.Substring($openParenIndex + 1, $closeParenIndex - $openParenIndex - 1)
      $argumentSignature = (($argumentSignature -replace '\s+', ' ').Trim()).ToLowerInvariant()
      $normalizedName = Normalize-SchemaQualifiedName -Schema $schemaName -Name $functionName
      $functionDefinitions += [pscustomobject]@{
        Type = "function"
        Name = "$normalizedName($argumentSignature)"
        File = $file.Name
      }
    }
  }

  return [pscustomobject]@{
    DuplicateIndexes = @($indexDefinitions | Group-Object Name | Where-Object { $_.Count -gt 1 } | Sort-Object Name)
    DuplicateViews = @($viewDefinitions | Group-Object Name | Where-Object { $_.Count -gt 1 } | Sort-Object Name)
    DuplicateFunctions = @($functionDefinitions | Group-Object Name | Where-Object { $_.Count -gt 1 } | Sort-Object Name)
  }
}

function Normalize-ExpectedIds([string[]]$ids) {
  $normalized = @()

  foreach ($entry in $ids) {
    if ([string]::IsNullOrWhiteSpace($entry)) {
      continue
    }

    foreach ($part in ($entry -split ',')) {
      $trimmed = $part.Trim()
      if (-not [string]::IsNullOrWhiteSpace($trimmed)) {
        $normalized += $trimmed
      }
    }
  }

  return @($normalized | Sort-Object -Unique)
}

function Compare-IdSets {
  param(
    [Parameter(Mandatory = $true)]
    [AllowEmptyCollection()]
    [string[]]$Expected,

    [Parameter(Mandatory = $true)]
    [AllowEmptyCollection()]
    [string[]]$Actual
  )

  $expectedSet = New-IdSet
  foreach ($id in $Expected) {
    [void]$expectedSet.Add($id)
  }

  $actualSet = New-IdSet
  foreach ($id in $Actual) {
    [void]$actualSet.Add($id)
  }

  $unexpected = @()
  foreach ($id in $actualSet) {
    if (-not $expectedSet.Contains($id)) {
      $unexpected += $id
    }
  }

  $missing = @()
  foreach ($id in $expectedSet) {
    if (-not $actualSet.Contains($id)) {
      $missing += $id
    }
  }

  return [pscustomobject]@{
    Unexpected = @($unexpected | Sort-Object)
    Missing    = @($missing | Sort-Object)
  }
}

function Get-ProjectIdFromConfig([string]$RepoRoot) {
  $configPath = Join-Path $RepoRoot "supabase\config.toml"
  if (-not (Test-Path $configPath)) {
    return $null
  }

  foreach ($line in (Get-Content -Path $configPath)) {
    if ($line -match '^\s*project_id\s*=\s*"([^"]+)"') {
      return $matches[1]
    }
  }

  return $null
}

function Get-LocalDiffBody([string]$StdOut) {
  if ([string]::IsNullOrWhiteSpace($StdOut)) {
    return ""
  }

  return $StdOut.Trim()
}

if ($SalesTradeReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','SalesTradeReleaseV1')
  $tradeExpected = (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or $tradeExpected -ne '20261004160000') { Fail 'Trade release requires its exact migration without combined scopes or overrides.' }
  $tradeRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $tradeFiles = @(Get-RepoMigrationFiles -RepoRoot $tradeRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $tradeFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $tradePending = @($tradeFiles | Where-Object { $_.Id -eq '20261004160000' })
  if ($tradePending.Count -ne 1) { Fail 'Trade pending scope mismatch.' }
  $tradeDuplicates = Get-ObjectDuplicates -PendingFiles $tradePending
  if ($tradeDuplicates.DuplicateIndexes.Count -gt 0 -or $tradeDuplicates.DuplicateViews.Count -gt 0 -or $tradeDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate trade objects.' }
  Require-Command 'node'
  $tradeGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_sales_trade_v1.mjs'),$Phase)
  Write-CommandTranscript -result $tradeGate
  if ($tradeGate.ExitCode -ne 0) { Fail 'Trade qualification failed; no application.' }
  exit 0
}

if ($SalesDeskProReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','SalesDeskProReleaseV1')
  $cartExpected = (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or $cartExpected -ne '20261003230000') { Fail 'Sales desk release requires its exact migration without combined scopes or overrides.' }
  $cartRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $cartFiles = @(Get-RepoMigrationFiles -RepoRoot $cartRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $cartFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $cartPending = @($cartFiles | Where-Object { $_.Id -eq '20261003230000' })
  if ($cartPending.Count -ne 1) { Fail 'Sales desk pending scope mismatch.' }
  $cartDuplicates = Get-ObjectDuplicates -PendingFiles $cartPending
  if ($cartDuplicates.DuplicateIndexes.Count -gt 0 -or $cartDuplicates.DuplicateViews.Count -gt 0 -or $cartDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate cart objects.' }
  Require-Command 'node'
  $cartGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_sales_desk_pro_v1.mjs'),$Phase)
  Write-CommandTranscript -result $cartGate
  if ($cartGate.ExitCode -ne 0) { Fail 'Sales desk qualification failed; no application.' }
  exit 0
}

if ($SalesCartReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','SalesCartReleaseV1')
  $cartExpected = (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or $cartExpected -ne '20261003100000') { Fail 'Sales cart release requires its exact migration without combined scopes or overrides.' }
  $cartRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $cartFiles = @(Get-RepoMigrationFiles -RepoRoot $cartRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $cartFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $cartPending = @($cartFiles | Where-Object { $_.Id -eq '20261003100000' })
  if ($cartPending.Count -ne 1) { Fail 'Sales cart pending scope mismatch.' }
  $cartDuplicates = Get-ObjectDuplicates -PendingFiles $cartPending
  if ($cartDuplicates.DuplicateIndexes.Count -gt 0 -or $cartDuplicates.DuplicateViews.Count -gt 0 -or $cartDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate cart objects.' }
  Require-Command 'node'
  $cartGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_sales_cart_v1.mjs'),$Phase)
  Write-CommandTranscript -result $cartGate
  if ($cartGate.ExitCode -ne 0) { Fail 'Sales cart qualification failed; no application.' }
  exit 0
}

if ($ReceiptCloudV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','ReceiptCloudV1')
  $receiptExpected = (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or $receiptExpected -notin @('', '20261002220000') -or ($Phase -eq 'PrePush' -and $receiptExpected -ne '20261002220000')) { Fail 'Receipt cloud release permits only its exact migration, without combined modes or target overrides.' }
  $receiptRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $receiptFiles = @(Get-RepoMigrationFiles -RepoRoot $receiptRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $receiptFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $receiptPending = @($receiptFiles | Where-Object { $_.Id -eq '20261002220000' })
  if ($receiptPending.Count -ne $(if ($receiptExpected) { 1 } else { 0 })) { Fail 'Receipt cloud pending migration differs from requested scope.' }
  if ($receiptPending.Count) {
    $receiptDuplicates = Get-ObjectDuplicates -PendingFiles $receiptPending
    if ($receiptDuplicates.DuplicateIndexes.Count -gt 0 -or $receiptDuplicates.DuplicateViews.Count -gt 0 -or $receiptDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending receipt objects.' }
  }
  Require-Command 'node'
  $receiptGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_receipt_cloud_v1.mjs'),$Phase)
  Write-CommandTranscript -result $receiptGate
  if ($receiptGate.ExitCode -ne 0) { Fail 'Receipt cloud database qualification failed; no apply.' }
  exit 0
}

if ($SearchNamePlanV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','SearchNamePlanV1')
  $searchExpected = (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or $searchExpected -notin @('', '20261001210000') -or ($Phase -eq 'PrePush' -and $searchExpected -ne '20261001210000')) { Fail 'Search release permits only its exact migration, without combined modes or target overrides.' }
  $searchRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $searchFiles = @(Get-RepoMigrationFiles -RepoRoot $searchRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $searchFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $searchPending = @($searchFiles | Where-Object { $_.Id -eq '20261001210000' })
  if ($searchPending.Count -ne $(if ($searchExpected) { 1 } else { 0 })) { Fail 'Search pending migration differs from requested scope.' }
  if ($searchPending.Count) {
    $searchDuplicates = Get-ObjectDuplicates -PendingFiles $searchPending
    if ($searchDuplicates.DuplicateIndexes.Count -gt 0 -or $searchDuplicates.DuplicateViews.Count -gt 0 -or $searchDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending search objects.' }
  }
  Require-Command 'node'
  $searchGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_search_name_plan_v1.mjs'),$Phase)
  Write-CommandTranscript -result $searchGate
  if ($searchGate.ExitCode -ne 0) { Fail 'Search database qualification failed; no apply.' }
  exit 0
}

if ($SearchDatabaseLatencyV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','SearchDatabaseLatencyV1')
  $searchExpected = (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or $searchExpected -notin @('', '20261001150000') -or ($Phase -eq 'PrePush' -and $searchExpected -ne '20261001150000')) { Fail 'Search release permits only its exact migration, without combined modes or target overrides.' }
  $searchRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $searchFiles = @(Get-RepoMigrationFiles -RepoRoot $searchRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $searchFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $searchPending = @($searchFiles | Where-Object { $_.Id -eq '20261001150000' })
  if ($searchPending.Count -ne $(if ($searchExpected) { 1 } else { 0 })) { Fail 'Search pending migration differs from requested scope.' }
  if ($searchPending.Count) {
    $searchDuplicates = Get-ObjectDuplicates -PendingFiles $searchPending
    if ($searchDuplicates.DuplicateIndexes.Count -gt 0 -or $searchDuplicates.DuplicateViews.Count -gt 0 -or $searchDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending search objects.' }
  }
  Require-Command 'node'
  $searchGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_search_database_latency_v1.mjs'),$Phase)
  Write-CommandTranscript -result $searchGate
  if ($searchGate.ExitCode -ne 0) { Fail 'Search database qualification failed; no apply.' }
  exit 0
}

if ($JungleEditionSourceBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleEditionSourceBaselineAudit') }).Count -gt 0) { Fail 'Jungle baseline permits only its fixed read-only audit; no PrePush or combined modes.' }
  $jungleRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $jungleFiles = @(Get-RepoMigrationFiles -RepoRoot $jungleRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $jungleFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $junglePending = @($jungleFiles | Where-Object { $_.Id -eq '20261001050000' })
  if ($junglePending.Count -gt 0) {
    $jungleDuplicates = Get-ObjectDuplicates -PendingFiles $junglePending
    if ($jungleDuplicates.DuplicateIndexes.Count -gt 0 -or $jungleDuplicates.DuplicateViews.Count -gt 0 -or $jungleDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending Jungle objects.' }
  }
  $jungleAudit = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v7.mjs'))
  Write-CommandTranscript -result $jungleAudit
  if ($jungleAudit.ExitCode -ne 0) { Fail 'Jungle baseline differs; no schema work or apply.' }
  Write-Host 'STRICT JUNGLE 413 BASELINE PASS - READ ONLY, NO APPLY AUTHORITY'
  exit 0
}

if ($JungleEditionAliasBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleEditionAliasBaselineAudit') }).Count -gt 0) { Fail 'Jungle baseline permits only its fixed read-only audit; no PrePush or combined modes.' }
  $jungleRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $jungleFiles = @(Get-RepoMigrationFiles -RepoRoot $jungleRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $jungleFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $junglePending = @($jungleFiles | Where-Object { $_.Id -eq '20261001050000' })
  if ($junglePending.Count -gt 0) {
    $jungleDuplicates = Get-ObjectDuplicates -PendingFiles $junglePending
    if ($jungleDuplicates.DuplicateIndexes.Count -gt 0 -or $jungleDuplicates.DuplicateViews.Count -gt 0 -or $jungleDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending Jungle objects.' }
  }
  $jungleAudit = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v3.mjs'))
  Write-CommandTranscript -result $jungleAudit
  if ($jungleAudit.ExitCode -ne 0) { Fail 'Jungle baseline differs; no schema work or apply.' }
  Write-Host 'STRICT JUNGLE 413 ALIAS BASELINE PASS - READ ONLY, NO APPLY AUTHORITY'
  exit 0
}

if ($JungleEditionBaseline412Audit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleEditionBaseline412Audit') }).Count -gt 0) { Fail 'Jungle baseline permits only its fixed read-only audit; no PrePush or combined modes.' }
  $jungleRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $jungleFiles = @(Get-RepoMigrationFiles -RepoRoot $jungleRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $jungleFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $junglePending = @($jungleFiles | Where-Object { $_.Id -eq '20261001050000' })
  if ($junglePending.Count -gt 0) {
    $jungleDuplicates = Get-ObjectDuplicates -PendingFiles $junglePending
    if ($jungleDuplicates.DuplicateIndexes.Count -gt 0 -or $jungleDuplicates.DuplicateViews.Count -gt 0 -or $jungleDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending Jungle objects.' }
  }
  $jungleAudit = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v2.mjs'))
  Write-CommandTranscript -result $jungleAudit
  if ($jungleAudit.ExitCode -ne 0) { Fail 'Jungle baseline differs; no schema work or apply.' }
  Write-Host 'STRICT JUNGLE 412 BASELINE PASS - READ ONLY, NO APPLY AUTHORITY'
  exit 0
}

if ($JungleEditionBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','JungleEditionBaselineAudit') }).Count -gt 0) { Fail 'Jungle baseline permits only its fixed read-only audit; no PrePush or combined modes.' }
  $jungleRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $jungleFiles = @(Get-RepoMigrationFiles -RepoRoot $jungleRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $jungleFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $junglePending = @($jungleFiles | Where-Object { $_.Id -eq '20261001050000' })
  if ($junglePending.Count -gt 0) {
    $jungleDuplicates = Get-ObjectDuplicates -PendingFiles $junglePending
    if ($jungleDuplicates.DuplicateIndexes.Count -gt 0 -or $jungleDuplicates.DuplicateViews.Count -gt 0 -or $jungleDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending Jungle objects.' }
  }
  $jungleAudit = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_jungle_edition_baseline_v1.mjs'))
  Write-CommandTranscript -result $jungleAudit
  if ($jungleAudit.ExitCode -ne 0) { Fail 'Jungle baseline differs; no schema work or apply.' }
  Write-Host 'STRICT JUNGLE BASELINE PASS - READ ONLY, NO APPLY AUTHORITY'
  exit 0
}

if ($CosmosPricingReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','CosmosPricingReleaseV1')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260930233000') { Fail 'Cosmos release permits only its exact migration, without combined modes or target overrides.' }
  $cosmosRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $cosmosFiles = @(Get-RepoMigrationFiles -RepoRoot $cosmosRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $cosmosFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $cosmosPending = @($cosmosFiles | Where-Object { $_.Id -eq '20260930233000' })
  if ($cosmosPending.Count -ne 1) { Fail 'Cosmos release migration missing.' }
  $cosmosDuplicates = Get-ObjectDuplicates -PendingFiles $cosmosPending
  if ($cosmosDuplicates.DuplicateIndexes.Count -gt 0 -or $cosmosDuplicates.DuplicateViews.Count -gt 0 -or $cosmosDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending Cosmos objects.' }
  Require-Command 'node'
  $cosmosGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_cosmos_pricing_release_v1.mjs'),$Phase)
  Write-CommandTranscript -result $cosmosGate
  if ($cosmosGate.ExitCode -ne 0) { Fail 'Cosmos release qualification failed; no apply.' }
  exit 0
}

if ($CollectrImportFidelityReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','CollectrImportFidelityReleaseV1')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260930010000') { Fail 'Collectr release permits only its exact migration, without combined modes or target overrides.' }
  $collectrRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $collectrFiles = @(Get-RepoMigrationFiles -RepoRoot $collectrRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $collectrFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $collectrPending = @($collectrFiles | Where-Object { $_.Id -eq '20260930010000' })
  if ($collectrPending.Count -ne 1) { Fail 'Collectr release migration missing.' }
  $collectrDuplicates = Get-ObjectDuplicates -PendingFiles $collectrPending
  if ($collectrDuplicates.DuplicateIndexes.Count -gt 0 -or $collectrDuplicates.DuplicateViews.Count -gt 0 -or $collectrDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending Collectr objects.' }
  Require-Command 'node'
  $collectrGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_collectr_import_release_v1.mjs'),$Phase)
  Write-CommandTranscript -result $collectrGate
  if ($collectrGate.ExitCode -ne 0) { Fail 'Collectr release qualification failed; no apply.' }
  exit 0
}

if ($VendorSellerAdoptionReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorSellerAdoptionReleaseV1')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260928213000') { Fail 'Seller adoption release permits only its exact migration, without combined modes or target overrides.' }
  $adoptionRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $adoptionFiles = @(Get-RepoMigrationFiles -RepoRoot $adoptionRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $adoptionFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $adoptionPending = @($adoptionFiles | Where-Object { $_.Id -eq '20260928213000' })
  if ($adoptionPending.Count -ne 1) { Fail 'Seller adoption migration missing.' }
  $adoptionDuplicates = Get-ObjectDuplicates -PendingFiles $adoptionPending
  if ($adoptionDuplicates.DuplicateIndexes.Count -gt 0 -or $adoptionDuplicates.DuplicateViews.Count -gt 0 -or $adoptionDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending adoption objects.' }
  Require-Command 'node'
  $adoptionGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_vendor_seller_adoption_release_v1.mjs'),$Phase)
  Write-CommandTranscript -result $adoptionGate
  if ($adoptionGate.ExitCode -ne 0) { Fail 'Seller adoption source, replay, upgrade or release gate failed; no apply.' }
  exit 0
}

if ($VendorSellerAdoptionBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','VendorSellerAdoptionBaselineAudit') }).Count -gt 0) { Fail 'Seller adoption baseline permits only its fixed read-only audit.' }
  Require-Command 'node'
  $sellerAdoptionAudit = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_vendor_seller_adoption_baseline_v1.mjs'))
  Write-CommandTranscript -result $sellerAdoptionAudit
  if ($sellerAdoptionAudit.ExitCode -ne 0) { Fail 'Seller adoption baseline failed; no schema work or apply.' }
  exit 0
}

if ($NativeImportRecoveryReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','NativeImportRecoveryReleaseV1')
  if ($Phase -notin @('AuditLinkedSchema','PrePush') -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260926230000,20260928020000') { Fail 'Native import release permits only its two exact migrations, without combined modes or target overrides.' }
  $nativeRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $nativeFiles = @(Get-RepoMigrationFiles -RepoRoot $nativeRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $nativeFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $nativePending = @($nativeFiles | Where-Object { $_.Id -in @('20260926230000','20260928020000') })
  if ($nativePending.Count -ne 2) { Fail 'Native import release migrations missing.' }
  $nativeDuplicates = Get-ObjectDuplicates -PendingFiles $nativePending
  if ($nativeDuplicates.DuplicateIndexes.Count -gt 0 -or $nativeDuplicates.DuplicateViews.Count -gt 0 -or $nativeDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending import objects.' }
  Require-Command 'node'
  $nativeGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_native_import_release_v1.mjs'),$Phase)
  Write-CommandTranscript -result $nativeGate
  if ($nativeGate.ExitCode -ne 0) { Fail 'Native import baseline, replay, source or release checks failed; no apply.' }
  Write-Section 'STRICT NATIVE IMPORT RELEASE PASS - NO APPLY'
  exit 0
}

if ($NativeImportRecoveryBaselineAudit) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','NativeImportRecoveryBaselineAudit')
  $nativeExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ','
  if ($Phase -ne 'AuditLinkedSchema' -or $nativeExpected -notin @('', '20260926230000', '20260926230000,20260928020000') -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0) { Fail 'Native import baseline permits only fixed read-only AuditLinkedSchema; no combined modes, target overrides or apply.' }
  $nativeRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $nativeFiles = @(Get-RepoMigrationFiles -RepoRoot $nativeRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $nativeFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $nativePending = @($nativeFiles | Where-Object { $_.Id -in @('20260926230000','20260928020000') })
  if ((@($nativePending | ForEach-Object { $_.Id } | Sort-Object) -join ',') -ne $nativeExpected) { Fail 'Native import baseline expected pending set mismatch.' }
  if ($nativePending.Count -gt 0) {
    $nativeDuplicates = Get-ObjectDuplicates -PendingFiles $nativePending
    if ($nativeDuplicates.DuplicateIndexes.Count -gt 0 -or $nativeDuplicates.DuplicateViews.Count -gt 0 -or $nativeDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending import objects.' }
  }
  Require-Command 'node'
  $nativeAudit = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_native_import_baseline_v1.mjs'))
  Write-CommandTranscript -result $nativeAudit
  if ($nativeAudit.ExitCode -ne 0) { Fail 'Native import baseline schema/security proof failed; no apply.' }
  Write-Section 'STRICT NATIVE IMPORT BASELINE PASS - READ ONLY'
  exit 0
}

if ($VendorStoreTeamWorkflowsBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','VendorStoreTeamWorkflowsBaselineAudit') }).Count -gt 0) { Fail 'Store team baseline permits only its fixed read-only audit, without overrides or apply.' }
  Require-Command 'node'
  $teamGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_store_team_workflows_baseline_v1.mjs'))
  Write-CommandTranscript -result $teamGate
  if ($teamGate.ExitCode -ne 0) { Fail 'Store team baseline comparison failed; no schema work or apply.' }
  Write-Section 'STRICT STORE TEAM BASELINE PASS - READ ONLY'
  exit 0
}

if ($VendorStoreTeamBaselineAudit) {
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin @('Phase','VendorStoreTeamBaselineAudit') }).Count -gt 0) { Fail 'Store team baseline permits only its fixed read-only audit, without overrides or apply.' }
  Require-Command 'node'
  $teamGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/audit_store_team_baseline_v1.mjs'))
  Write-CommandTranscript -result $teamGate
  if ($teamGate.ExitCode -ne 0) { Fail 'Store team baseline comparison failed; no schema work or apply.' }
  Write-Section 'STRICT STORE TEAM BASELINE PASS - READ ONLY'
  exit 0
}

if ($VendorStoreTeamWorkflowsV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorStoreTeamWorkflowsV1')
  if ($Phase -notin @('AuditLinkedSchema','PrePush') -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260927143000,20260927160000') { Fail 'Team gate permits only its exact migration and no combined modes or target overrides.' }
  $teamRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $teamFiles = @(Get-RepoMigrationFiles -RepoRoot $teamRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $teamFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $teamPending = @($teamFiles | Where-Object { $_.Id -in @('20260927143000','20260927160000') })
  if ($teamPending.Count -ne 2) { Fail 'Team migration missing.' }
  foreach ($teamMigration in $teamPending) {
    $teamDuplicates = Get-ObjectDuplicates -PendingFiles @($teamMigration)
  if ($teamDuplicates.DuplicateIndexes.Count -gt 0 -or $teamDuplicates.DuplicateViews.Count -gt 0 -or $teamDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending team objects.' }
    }
  Require-Command 'node'
  $teamGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_store_team_workflows_v1.mjs'),$Phase)
  Write-CommandTranscript -result $teamGate
  if ($teamGate.ExitCode -ne 0) { Fail 'Team baseline, replay or security proof failed; no apply.' }
  Write-Section 'STRICT STORE TEAM PASS - NO APPLY'
  exit 0
}

if ($VendorStoreTeamHardeningV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorStoreTeamHardeningV1')
  if ($Phase -notin @('AuditLinkedSchema','PrePush') -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260927070000') { Fail 'Team gate permits only its exact migration and no combined modes or target overrides.' }
  $teamRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $teamFiles = @(Get-RepoMigrationFiles -RepoRoot $teamRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $teamFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $teamPending = @($teamFiles | Where-Object { $_.Id -eq '20260927070000' })
  if ($teamPending.Count -ne 1) { Fail 'Team migration missing.' }
  $teamDuplicates = Get-ObjectDuplicates -PendingFiles $teamPending
  if ($teamDuplicates.DuplicateIndexes.Count -gt 0 -or $teamDuplicates.DuplicateViews.Count -gt 0 -or $teamDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending team objects.' }
  Require-Command 'node'
  $teamGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_store_team_hardening_v1.mjs'),$Phase)
  Write-CommandTranscript -result $teamGate
  if ($teamGate.ExitCode -ne 0) { Fail 'Team baseline, replay or security proof failed; no apply.' }
  Write-Section 'STRICT STORE TEAM PASS - NO APPLY'
  exit 0
}

if ($VendorStoreTeamReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorStoreTeamReleaseV1')
  if ($Phase -notin @('AuditLinkedSchema','PrePush') -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260927060000') { Fail 'Team gate permits only its exact migration and no combined modes or target overrides.' }
  $teamRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $teamFiles = @(Get-RepoMigrationFiles -RepoRoot $teamRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $teamFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $teamPending = @($teamFiles | Where-Object { $_.Id -eq '20260927060000' })
  if ($teamPending.Count -ne 1) { Fail 'Team migration missing.' }
  $teamDuplicates = Get-ObjectDuplicates -PendingFiles $teamPending
  if ($teamDuplicates.DuplicateIndexes.Count -gt 0 -or $teamDuplicates.DuplicateViews.Count -gt 0 -or $teamDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending team objects.' }
  Require-Command 'node'
  $teamGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_store_team_v1.mjs'),$Phase)
  Write-CommandTranscript -result $teamGate
  if ($teamGate.ExitCode -ne 0) { Fail 'Team baseline, replay or security proof failed; no apply.' }
  Write-Section 'STRICT STORE TEAM PASS - NO APPLY'
  exit 0
}

if ($StorefrontProductionTrialsV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','StorefrontProductionTrialsV1')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260926200000') { Fail 'Production trial gate permits only its exact invitation migration and no combined modes or target overrides.' }
  $trialRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $trialFiles = @(Get-RepoMigrationFiles -RepoRoot $trialRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $trialFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $trialPending = @($trialFiles | Where-Object { $_.Id -eq '20260926200000' })
  if ($trialPending.Count -ne 1) { Fail 'Production trial migration missing.' }
  $trialDuplicates = Get-ObjectDuplicates -PendingFiles $trialPending
  if ($trialDuplicates.DuplicateIndexes.Count -gt 0 -or $trialDuplicates.DuplicateViews.Count -gt 0 -or $trialDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending trial objects.' }
  Require-Command 'node'
  $trialGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_storefront_production_trials_v1.mjs'),$Phase)
  Write-CommandTranscript -result $trialGate
  if ($trialGate.ExitCode -ne 0) { Fail 'Production trial baseline, replay or security proof failed; no apply.' }
  Write-Section 'STRICT PRODUCTION TRIAL PASS - NO APPLY'
  exit 0
}

if ($StorefrontProductionReleaseV1) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','StorefrontProductionReleaseV1')
  if (@($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260926190000') {
    Fail 'Production storefront gate requires its single exact package and forbids combined modes or arbitrary targets.'
  }
  $productionRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
  $productionFiles = @(Get-RepoMigrationFiles -RepoRoot $productionRoot)
  if (@(Get-DuplicateTimestampGroups -MigrationFiles $productionFiles).Count -gt 0) { Fail 'Duplicate migration timestamps.' }
  $productionPending = @($productionFiles | Where-Object { $_.Id -eq '20260926190000' })
  if ($productionPending.Count -ne 1) { Fail 'Production storefront package missing.' }
  $productionDuplicates = Get-ObjectDuplicates -PendingFiles $productionPending
  if ($productionDuplicates.DuplicateIndexes.Count -gt 0 -or $productionDuplicates.DuplicateViews.Count -gt 0 -or $productionDuplicates.DuplicateFunctions.Count -gt 0) { Fail 'Duplicate pending objects in production storefront package.' }
  Require-Command 'node'
  $productionGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'schema/verify_storefront_production_package_v1.mjs'),$Phase)
  Write-CommandTranscript -result $productionGate
  if ($productionGate.ExitCode -ne 0) { Fail 'Production storefront schema, replay, security or source binding failed; no apply.' }
  Write-Section 'STRICT PRODUCTION STOREFRONT PACKAGE PASS - NO APPLY'
  exit 0
}

if ($VendorBatchCancellationBaselineAudit) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorBatchCancellationBaselineAudit')
  $batchPrivateExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $batchPrivatePrior = '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000,20260922140000,20260922180000,20260923020000,20260923030000,20260923040000,20260923050000'
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or ($batchPrivateExpected -join ',') -notin @($batchPrivatePrior,($batchPrivatePrior + ',20260923060000'))) {
    Fail 'Batch cancellation baseline permits only its exact pending IDs; no apply, arbitrary target, or combined exceptions.'
  }
}

if ($VendorBatchPrivateCopyBaselineAudit) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorBatchPrivateCopyBaselineAudit')
  $batchPrivateExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $batchPrivatePrior = '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000,20260922140000,20260922180000,20260923020000,20260923030000,20260923040000'
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or ($batchPrivateExpected -join ',') -notin @($batchPrivatePrior,($batchPrivatePrior + ',20260923050000'))) {
    Fail 'Batch private-copy baseline permits only its exact pending IDs; no apply, arbitrary target, or combined exceptions.'
  }
}

if ($VendorBatchCommitBaselineAudit) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorBatchCommitBaselineAudit')
  $batchExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $batchPrior = '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000,20260922140000,20260922180000,20260923020000,20260923030000'
  if ($Phase -ne 'AuditLinkedSchema' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0 -or ($batchExpected -join ',') -notin @($batchPrior,($batchPrior + ',20260923040000'))) {
    Fail 'Batch intake baseline permits only its exact pending IDs; no apply, arbitrary target, or combined exceptions.'
  }
}

if ($VendorBatchCancellationPilotApply) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorBatchCancellationPilotApply')
  if ($Phase -ne 'PrePush' -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260923060000' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0) {
    Fail 'Cancellation pilot gate permits only its fixed isolated overlay and exact migration; no combined exceptions or arbitrary targets.'
  }
  Require-Command 'node'
  $pilotGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'preview/vendor-pilot/batch-cancellation-schema.mjs'),'preflight')
  Write-CommandTranscript -result $pilotGate
  if ($pilotGate.ExitCode -ne 0) { Fail 'Cancellation pilot overlay preflight failed; no apply.' }
  Write-Section 'STRICT CANCELLATION PILOT OVERLAY PASS - NO PRODUCTION APPLY'
  exit 0
}

if ($VendorBatchCommitPilotApply) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorBatchCommitPilotApply')
  if ($Phase -ne 'PrePush' -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260923040000,20260923050000' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0) {
    Fail 'Batch pilot gate permits only the fixed isolated overlay, two exact migrations, and PrePush; no combined exceptions or arbitrary targets.'
  }
  Require-Command 'node'
  $pilotGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'preview/vendor-pilot/batch-commit-schema.mjs'),'preflight')
  Write-CommandTranscript -result $pilotGate
  if ($pilotGate.ExitCode -ne 0) { Fail 'Batch pilot overlay preflight failed; no apply.' }
  Write-Section 'STRICT BATCH PILOT OVERLAY PASS - NO PRODUCTION APPLY'
  exit 0
}

if ($VendorPreordersPilotApply) {
  $allowedParameters = @('Phase','ExpectedLocalOnlyIds','VendorPreordersPilotApply')
  if ($Phase -ne 'PrePush' -or (@(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds) -join ',') -ne '20260923020000' -or @($PSBoundParameters.Keys | Where-Object { $_ -notin $allowedParameters }).Count -gt 0) {
    Fail 'Preorder pilot gate permits only the fixed isolated overlay, one exact migration, and PrePush; no combined exceptions or arbitrary targets.'
  }
  Require-Command 'node'
  $pilotGate = Invoke-ExternalCommand -FileName 'node' -Arguments @('--use-system-ca',(Join-Path $PSScriptRoot 'preview/vendor-pilot/preorders.mjs'),'preflight')
  Write-CommandTranscript -result $pilotGate
  if ($pilotGate.ExitCode -ne 0) { Fail 'Preorder pilot overlay preflight failed; no apply.' }
  Write-Section 'STRICT PREORDER PILOT OVERLAY PASS - NO PRODUCTION APPLY'
  exit 0
}

if ($VendorPreorderConflictBaselineAudit) {
  $preorderConflictExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $otherModes = @('VendorPreordersBaselineAudit','VendorOrderResolutionsBaselineAudit','ReconciledReplayAudit','CollectorCameoIsolatedReplay','StorefrontReleaseIsolatedReplay','VendorBillingBaselineAudit','StoreIndexBaselineAudit','CustomImportBaselineAudit','SellerBindingsBaselineAudit','VendorStockBaselineAudit','VendorOrdersBaselineAudit','VendorCheckoutBaselineAudit','VendorOrderCancellationBaselineAudit','VendorUnstartedOrderBaselineAudit','VendorOrderRetryBaselineAudit','VendorOrderFulfillmentBaselineAudit','VendorOrderRefundsBaselineAudit','VendorOrderNotificationsBaselineAudit','VendorOrderNotificationsV2BaselineAudit','VendorStoreCatalogBaselineAudit')
  if ($Phase -ne 'AuditLinkedSchema' -or @($otherModes | Where-Object { $PSBoundParameters.ContainsKey($_) }).Count -gt 0 -or $InspectionDeps -or $AuditEnvFile -or $AuditOutDir -or ($preorderConflictExpected -join ',') -ne '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000,20260922140000,20260922180000,20260923020000,20260923030000') {
    Fail 'Preorder conflict baseline permits only its exact fifteen pending IDs; no apply, reset, arbitrary target, or combined exceptions.'
  }
}

if ($VendorPreordersBaselineAudit) {
  $preordersExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $otherModes = @('VendorOrderResolutionsBaselineAudit','ReconciledReplayAudit','CollectorCameoIsolatedReplay','StorefrontReleaseIsolatedReplay','VendorBillingBaselineAudit','StoreIndexBaselineAudit','CustomImportBaselineAudit','SellerBindingsBaselineAudit','VendorStockBaselineAudit','VendorOrdersBaselineAudit','VendorCheckoutBaselineAudit','VendorOrderCancellationBaselineAudit','VendorUnstartedOrderBaselineAudit','VendorOrderRetryBaselineAudit','VendorOrderFulfillmentBaselineAudit','VendorOrderRefundsBaselineAudit','VendorOrderNotificationsBaselineAudit','VendorOrderNotificationsV2BaselineAudit','VendorStoreCatalogBaselineAudit')
  if ($Phase -ne 'AuditLinkedSchema' -or @($otherModes | Where-Object { $PSBoundParameters.ContainsKey($_) }).Count -gt 0 -or $InspectionDeps -or $AuditEnvFile -or $AuditOutDir -or ($preordersExpected -join ',') -ne '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000,20260922140000,20260922180000') {
    Fail 'Preorder baseline permits only its exact thirteen pending IDs; no apply, reset, arbitrary target, or combined exceptions.'
  }
}

if ($VendorOrderResolutionsBaselineAudit) {
  $resolutionsExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $otherModes = @('ReconciledReplayAudit','CollectorCameoIsolatedReplay','StorefrontReleaseIsolatedReplay','VendorBillingBaselineAudit','StoreIndexBaselineAudit','CustomImportBaselineAudit','SellerBindingsBaselineAudit','VendorStockBaselineAudit','VendorOrdersBaselineAudit','VendorCheckoutBaselineAudit','VendorOrderCancellationBaselineAudit','VendorUnstartedOrderBaselineAudit','VendorOrderRetryBaselineAudit','VendorOrderFulfillmentBaselineAudit','VendorOrderRefundsBaselineAudit','VendorOrderNotificationsBaselineAudit','VendorOrderNotificationsV2BaselineAudit','VendorStoreCatalogBaselineAudit')
  if ($Phase -ne 'AuditLinkedSchema' -or @($otherModes | Where-Object { $PSBoundParameters.ContainsKey($_) }).Count -gt 0 -or $InspectionDeps -or $AuditEnvFile -or $AuditOutDir -or ($resolutionsExpected -join ',') -ne '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000,20260922140000') {
    Fail 'Resolution baseline permits only its exact twelve pending IDs; no apply, reset, arbitrary target, or combined exceptions.'
  }
}

if ($VendorOrderNotificationsV2BaselineAudit) {
  $notificationsV2Expected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorStoreCatalogBaselineAudit -or $VendorOrderNotificationsBaselineAudit -or $VendorOrderRefundsBaselineAudit -or $VendorOrderFulfillmentBaselineAudit -or $VendorOrderRetryBaselineAudit -or $VendorUnstartedOrderBaselineAudit -or $VendorOrderCancellationBaselineAudit -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or $InspectionDeps -or $AuditEnvFile -or $AuditOutDir -or ($notificationsV2Expected -join ',') -ne '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000') {
    Fail 'Notification v2 baseline permits only its exact eleven pending IDs; no apply, reset, arbitrary target, or combined exceptions.'
  }
}

if ($VendorStoreCatalogBaselineAudit) {
  $storeCatalogExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorOrderNotificationsBaselineAudit -or $VendorOrderRefundsBaselineAudit -or $VendorOrderFulfillmentBaselineAudit -or $VendorOrderRetryBaselineAudit -or $VendorUnstartedOrderBaselineAudit -or $VendorOrderCancellationBaselineAudit -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or $InspectionDeps -or $AuditEnvFile -or $AuditOutDir -or ($storeCatalogExpected -join ',') -ne '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000') {
    Fail 'Store catalog baseline permits only its exact eleven pending IDs; no apply, reset, arbitrary target, or combined exceptions.'
  }
}

if ($VendorOrderNotificationsBaselineAudit) {
  $notificationsExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorOrderRefundsBaselineAudit -or $VendorOrderFulfillmentBaselineAudit -or $VendorOrderRetryBaselineAudit -or $VendorUnstartedOrderBaselineAudit -or $VendorOrderCancellationBaselineAudit -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($notificationsExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000,20260920110000')) {
    Fail 'Order notifications baseline permits only its exact prerequisites and optional notifications; no apply, reset, or combined exceptions.'
  }
}

if ($VendorOrderRefundsBaselineAudit) {
  $refundsExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorOrderFulfillmentBaselineAudit -or $VendorOrderRetryBaselineAudit -or $VendorUnstartedOrderBaselineAudit -or $VendorOrderCancellationBaselineAudit -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($refundsExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000,20260920090000')) {
    Fail 'Order refunds baseline permits only its exact prerequisites and optional refunds; no apply, reset, or combined exceptions.'
  }
}

if ($VendorOrderFulfillmentBaselineAudit) {
  $fulfillmentExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorOrderRetryBaselineAudit -or $VendorUnstartedOrderBaselineAudit -or $VendorOrderCancellationBaselineAudit -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($fulfillmentExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000,20260920080000')) {
    Fail 'Order fulfillment baseline permits only its exact prerequisites and optional fulfillment; no apply, reset, or combined exceptions.'
  }
}

if ($VendorOrderRetryBaselineAudit) {
  $retryExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorUnstartedOrderBaselineAudit -or $VendorOrderCancellationBaselineAudit -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($retryExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000,20260919210000')) {
    Fail 'Order retry baseline permits only its exact prerequisites and optional orders; no apply, reset, or combined exceptions.'
  }
}

if ($VendorUnstartedOrderBaselineAudit) {
  $unstartedExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorOrderCancellationBaselineAudit -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($unstartedExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000,20260919200000')) {
    Fail 'Unstarted order baseline permits only its exact prerequisites and optional orders; no apply, reset, or combined exceptions.'
  }
}

if ($VendorOrderCancellationBaselineAudit) {
  $cancellationExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $VendorCheckoutBaselineAudit -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($cancellationExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000')) {
    Fail 'Order cancellation baseline permits only its exact prerequisites and optional orders; no apply, reset, or combined exceptions.'
  }
}

if ($VendorCheckoutBaselineAudit) {
  $checkoutExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorOrdersBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($checkoutExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000,20260919180000')) {
    Fail 'Checkout baseline permits only its exact prerequisites and optional orders; no apply, reset, or combined exceptions.'
  }
}

if ($VendorOrdersBaselineAudit) {
  $ordersExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $VendorStockBaselineAudit -or $SellerBindingsBaselineAudit -or ($ordersExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000,20260919150000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000,20260919170000')) {
    Fail 'Orders baseline permits only its exact prerequisites and optional orders; no apply, reset, or combined exceptions.'
  }
}

if ($VendorStockBaselineAudit) {
  $stockExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or $SellerBindingsBaselineAudit -or ($stockExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000,20260919130000', '20260919050000,20260919080000,20260919120000,20260919130000,20260919150000')) {
    Fail 'Stock baseline permits only its exact prerequisites and optional reservation; no apply, reset, or combined exceptions.'
  }
}

if ($SellerBindingsBaselineAudit) {
  $sellerExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or $CustomImportBaselineAudit -or ($sellerExpected -join ',') -notin @('20260919050000,20260919080000,20260919120000', '20260919050000,20260919080000,20260919120000,20260919130000')) {
    Fail 'Seller baseline permits only its exact prerequisites and optional binding; no apply, reset, or combined exceptions.'
  }
}

if ($CustomImportBaselineAudit) {
  $importExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or $StoreIndexBaselineAudit -or ($importExpected -join ',') -notin @('20260919050000,20260919080000', '20260919050000,20260919080000,20260919120000')) {
    Fail 'Custom import baseline permits only its exact prerequisites and optional import; no apply, reset, or combined exceptions.'
  }
}

if ($StoreIndexBaselineAudit) {
  $indexExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($Phase -ne 'AuditLinkedSchema' -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $VendorBillingBaselineAudit -or ($indexExpected -join ',') -ne '20260919050000,20260919080000') {
    Fail 'Index baseline audit requires exactly storefront and billing; no apply, reset, or combined exceptions.'
  }
}

if ($VendorBillingBaselineAudit) {
  $billingExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $billingAllowed = @('20260919050000', '20260919080000')
  if ($Phase -ne 'AuditLinkedSchema' -or $ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $StorefrontReleaseIsolatedReplay -or $billingExpected.Count -lt 1 -or $billingExpected.Count -gt 2 -or $billingExpected[0] -ne '20260919050000' -or @($billingExpected | Where-Object { $_ -notin $billingAllowed }).Count -gt 0) {
    Fail 'Billing baseline audit permits only the storefront prerequisite and optional billing migration; it cannot apply, reset, or combine exceptions.'
  }
}

if ($StorefrontReleaseIsolatedReplay) {
  $storefrontExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($ReconciledReplayAudit -or $CollectorCameoIsolatedReplay -or $storefrontExpected.Count -ne 1 -or $storefrontExpected[0] -ne "20260919050000") {
    Fail "Storefront isolated replay requires only 20260919050000 and cannot combine audit exceptions."
  }
}

if ($CollectorCameoIsolatedReplay) {
  $collectorExpected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  if ($ReconciledReplayAudit -or $collectorExpected.Count -ne 1 -or $collectorExpected[0] -ne "20260912050000") {
    Fail "Collector isolated replay requires only 20260912050000 and cannot combine audit exceptions."
  }
}

$repoRoot = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$migrationFiles = @(Get-RepoMigrationFiles -RepoRoot $repoRoot)
$duplicateTimestamps = @(Get-DuplicateTimestampGroups -MigrationFiles $migrationFiles)
$projectId = Get-ProjectIdFromConfig -RepoRoot $repoRoot
$targetUrl = if ([string]::IsNullOrWhiteSpace($env:SUPABASE_URL)) { "<not set>" } else { $env:SUPABASE_URL }

Require-Command "supabase"
Require-Command "pwsh"

Push-Location $repoRoot
try {
  Write-Section "Grookai Vault - Strict Migration Preflight"
  Write-Host "Phase: $Phase"
  Write-Host "Target: REMOTE"
  Write-Host "SUPABASE_URL: $targetUrl"
  Write-Host "project_ref: $(if ($projectId) { $projectId } else { '<not found>' })"

  if ($duplicateTimestamps.Count -gt 0) {
    Write-Section "FAIL - Duplicate Migration Timestamps"
    foreach ($group in $duplicateTimestamps) {
      Write-Host "Timestamp: $($group.Name)"
      foreach ($entry in $group.Group) {
        Write-Host " - $($entry.Name)"
      }
    }

    exit 1
  }

  Write-Section "1) Linked Migration Ledger"
  $linkedResult = Invoke-SupabaseCommand -Arguments @("migration", "list", "--linked")
  Write-CommandTranscript -result $linkedResult
  if ($linkedResult.ExitCode -ne 0) {
    Fail "supabase migration list --linked failed with exit code $($linkedResult.ExitCode)"
  }

  $linkedSummary = Parse-MigrationListTable -StdOut $linkedResult.StdOut

  if ($linkedSummary.RemoteOnlyIds.Count -gt 0) {
    Write-Section "FAIL - Remote-Only Migration IDs"
    $linkedSummary.RemoteOnlyIds | ForEach-Object { Write-Host " - $_" }
    exit 1
  }

  if ($linkedSummary.Pending.Count -gt 0) {
    Write-Section "FAIL - Pending Rows"
    $linkedSummary.Pending | ForEach-Object { Write-Host $_ }
    exit 1
  }

  if ($linkedSummary.Error.Count -gt 0) {
    Write-Section "FAIL - Error Rows"
    $linkedSummary.Error | ForEach-Object { Write-Host $_ }
    exit 1
  }

  if ($Phase -eq "AuditLinkedSchema") {
    Write-Host "Applied IDs: $($linkedSummary.AppliedIds.Count)"
    Write-Host "Local-only IDs (not applied): $(if ($linkedSummary.LocalOnlyIds.Count -gt 0) { $linkedSummary.LocalOnlyIds -join ', ' } else { 'none' })"
    if ($linkedSummary.LocalOnlyIds.Count -gt 0) {
      Write-Host "Ledger audit found pending local files, not complete ledger parity. The schema diff below includes these files."
    }
    if ($VendorBatchCancellationBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $batchPrivateExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Batch intake pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_batch_cancellation_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Batch intake baseline schema/security differs; no apply.' }
      Write-Section 'STRICT VENDOR BATCH CANCELLATION BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorBatchPrivateCopyBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $batchPrivateExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Batch intake pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_batch_private_copy_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Batch intake baseline schema/security differs; no apply.' }
      Write-Section 'STRICT VENDOR BATCH PRIVATE COPY BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorBatchCommitBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $batchExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Batch intake pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_batch_commit_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Batch intake baseline schema/security differs; no apply.' }
      Write-Section 'STRICT VENDOR BATCH COMMIT BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorPreorderConflictBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $preorderConflictExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Preorder baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_preorder_conflict_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Preorder baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR PREORDER CONFLICT BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorPreordersBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $preordersExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Preorder baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_preorders_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Preorder baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR PREORDERS BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrderResolutionsBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $resolutionsExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Resolution baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_order_resolutions_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Resolution baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDER RESOLUTIONS BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrderNotificationsV2BaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $notificationsV2Expected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Notification v2 baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_order_notifications_v2.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Notification v2 baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDER NOTIFICATIONS V2 BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorStoreCatalogBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $storeCatalogExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Store catalog baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_store_catalog_recovery_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Store catalog baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR STORE CATALOG BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrderNotificationsBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $notificationsExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Order notifications baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_order_notifications_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Order notifications baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDER NOTIFICATIONS BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrderRefundsBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $refundsExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Order refunds baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_order_refunds_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Order refunds baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDER REFUNDS BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrderFulfillmentBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $fulfillmentExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Order fulfillment baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_order_fulfillment_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Order fulfillment baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDER FULFILLMENT BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrderRetryBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $retryExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Order retry baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_order_retry_final_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Order retry baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDER RETRY BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorUnstartedOrderBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $unstartedExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Unstarted order baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_unstarted_order_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Unstarted order baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR UNSTARTED ORDER BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrderCancellationBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $cancellationExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Order cancellation baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_order_cancellation_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Order cancellation baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDER CANCELLATION BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorCheckoutBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $checkoutExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Checkout baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_checkout_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Checkout baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR CHECKOUT BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorOrdersBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $ordersExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Orders baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_orders_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Orders baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR ORDERS BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorStockBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $stockExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Stock baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_stock_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Stock baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT VENDOR STOCK BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($SellerBindingsBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $sellerExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Seller binding baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_seller_bindings_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Seller binding baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT SELLER BINDINGS BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($CustomImportBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $importExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Custom import baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_custom_import_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Custom import baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT CUSTOM IMPORT BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($VendorBillingBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $billingExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Billing baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_vendor_billing_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Billing baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT BILLING BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($StoreIndexBaselineAudit) {
      Require-Command 'node'
      $comparison = Compare-IdSets -Expected $indexExpected -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) { Fail 'Index baseline pending set differs.' }
      $audit = Invoke-ExternalCommand -FileName 'node' -Arguments @((Join-Path $repoRoot 'scripts/schema/audit_store_index_baseline_v1.mjs'))
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail 'Index baseline schema/security differs; no apply is permitted.' }
      Write-Section 'STRICT INDEX BASELINE PASS - DEVELOPMENT ONLY'
      exit 0
    }
    if ($StorefrontReleaseIsolatedReplay) {
      Require-Command "node"
      $comparison = Compare-IdSets -Expected @("20260919050000") -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) {
        Fail "Storefront baseline audit requires the exact sole pending release migration."
      }
      $audit = Invoke-ExternalCommand -FileName "node" -Arguments @(
        (Join-Path $repoRoot "scripts/schema/verify_storefront_release_v1.mjs"), "baseline"
      )
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail "Storefront baseline schema or security differs; no apply is permitted." }
      Write-Section "STRICT STOREFRONT BASELINE PASS - PENDING APPLY"
      exit 0
    }
    if ($CollectorCameoIsolatedReplay) {
      Require-Command "node"
      if ([string]::IsNullOrWhiteSpace($AuditEnvFile) -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
        Fail "Collector baseline audit requires explicit AuditEnvFile and a new AuditOutDir."
      }
      $comparison = Compare-IdSets -Expected @("20260912050000") -Actual @($linkedSummary.LocalOnlyIds)
      if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) {
        Fail "Collector baseline audit requires the exact sole pending cameo migration."
      }
      $arguments = @("--use-system-ca", (Join-Path $repoRoot "scripts/schema/audit_collector_schema_baseline_v1.mjs"),
        "--env-file=$AuditEnvFile", "--out-dir=$AuditOutDir", "--expected-pending=20260912050000")
      if (-not [string]::IsNullOrWhiteSpace($InspectionDeps)) { $arguments += "--inspection-deps=$InspectionDeps" }
      $audit = Invoke-ExternalCommand -FileName "node" -Arguments $arguments
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) { Fail "Collector schema baseline differs; no apply is permitted." }
      Write-Section "STRICT COLLECTOR BASELINE PASS - PENDING APPLY"
      exit 0
    }
    if ($ReconciledReplayAudit) {
      Require-Command "node"
      if ([string]::IsNullOrWhiteSpace($AuditEnvFile) -or [string]::IsNullOrWhiteSpace($AuditOutDir)) {
        Fail "Reconciled replay requires explicit AuditEnvFile and a new AuditOutDir."
      }
      $expected = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
      $comparison = Compare-IdSets -Expected $expected -Actual @($linkedSummary.LocalOnlyIds)
      if ($expected.Count -eq 0 -or $comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) {
        Fail "Reconciled replay requires an exact, non-empty expected pending set."
      }
      Write-Section "2) Fingerprint-Bound Read-Only Replay Audit"
      $auditScript = Join-Path $repoRoot "scripts\schema\audit_reconciled_public_schema_v1.mjs"
      $audit = Invoke-ExternalCommand -FileName "node" -Arguments @(
        "--use-system-ca", $auditScript, "--env-file=$AuditEnvFile",
        "--out-dir=$AuditOutDir", "--expected-pending=$($expected -join ',')"
      )
      Write-CommandTranscript -result $audit
      if ($audit.ExitCode -ne 0) {
        Fail "Reconciled replay audit failed. No apply is permitted."
      }
      Write-Section "STRICT BASELINE AUDIT PASS - PENDING APPLY"
      Write-Host "Known replay differences are reconciled. The exact pending migrations remain unapplied and require their separate apply authority and PrePush gate."
      exit 0
    }
    Write-Section "2) Linked Schema Diff"
    $diffResult = Invoke-SupabaseCommand -Arguments @("db", "diff", "--linked")
    Write-CommandTranscript -result $diffResult
    if ($diffResult.ExitCode -ne 0) {
      Fail "supabase db diff --linked failed with exit code $($diffResult.ExitCode)"
    }

    $diffBody = Get-LocalDiffBody -StdOut $diffResult.StdOut
    if (-not [string]::IsNullOrWhiteSpace($diffBody)) {
      Write-Section "FAIL - Linked Schema Drift Detected"
      Write-Host $diffBody
      exit 1
    }

    Write-Section "STRICT PREFLIGHT PASS"
    Write-Host "No remote-only migration drift; linked schema diff is empty. Local-only IDs above still require their separate apply gate."
    exit 0
  }

  Write-Section "2) Advisory Drift Guard"
  $driftGuardPath = Join-Path $repoRoot "scripts\drift_guard.ps1"
  $driftGuardResult = Invoke-ExternalCommand -FileName "pwsh" -Arguments @("-NoProfile", "-File", $driftGuardPath)
  Write-CommandTranscript -result $driftGuardResult
  Write-Host "drift_guard exit code: $($driftGuardResult.ExitCode)"

  $expectedLocalOnly = @(Normalize-ExpectedIds -ids $ExpectedLocalOnlyIds)
  $actualLocalOnly = @($linkedSummary.LocalOnlyIds)
  $comparison = Compare-IdSets -Expected $expectedLocalOnly -Actual $actualLocalOnly

  Write-Section "3) Expected Local-Only IDs"
  Write-Host "Expected: $(if ($expectedLocalOnly.Count -gt 0) { $expectedLocalOnly -join ', ' } else { 'none' })"
  Write-Host "Actual: $(if ($actualLocalOnly.Count -gt 0) { $actualLocalOnly -join ', ' } else { 'none' })"

  if ($comparison.Unexpected.Count -gt 0 -or $comparison.Missing.Count -gt 0) {
    Write-Section "FAIL - Unexpected Local-Only Pending Set"
    if ($comparison.Unexpected.Count -gt 0) {
      Write-Host "Unexpected local-only IDs:"
      $comparison.Unexpected | ForEach-Object { Write-Host " - $_" }
    }

    if ($comparison.Missing.Count -gt 0) {
      Write-Host "Expected but missing local-only IDs:"
      $comparison.Missing | ForEach-Object { Write-Host " - $_" }
    }

    exit 1
  }

  Write-Section "4) Pending Migration Object Scan"
  $pendingFiles = @($migrationFiles | Where-Object { $actualLocalOnly -contains $_.Id })
  if ($pendingFiles.Count -eq 0) {
    Write-Host "No pending migration files to scan."
  } else {
    $duplicates = Get-ObjectDuplicates -PendingFiles $pendingFiles

    if ($duplicates.DuplicateIndexes.Count -gt 0) {
      Write-Section "FAIL - Duplicate Index Names In Pending Migrations"
      foreach ($group in $duplicates.DuplicateIndexes) {
        Write-Host "Index: $($group.Name)"
        foreach ($entry in $group.Group) {
          Write-Host " - $($entry.File)"
        }
      }
      exit 1
    }

    if ($duplicates.DuplicateViews.Count -gt 0) {
      Write-Section "FAIL - Duplicate View Names In Pending Migrations"
      foreach ($group in $duplicates.DuplicateViews) {
        Write-Host "View: $($group.Name)"
        foreach ($entry in $group.Group) {
          Write-Host " - $($entry.File)"
        }
      }
      exit 1
    }

    if ($duplicates.DuplicateFunctions.Count -gt 0) {
      Write-Section "FAIL - Duplicate Function Signatures In Pending Migrations"
      foreach ($group in $duplicates.DuplicateFunctions) {
        Write-Host "Function: $($group.Name)"
        foreach ($entry in $group.Group) {
          Write-Host " - $($entry.File)"
        }
      }
      exit 1
    }

    Write-Host "Pending migration object scan passed."
  }

  Write-Section "5) Local Replay Proof"
  if ($StorefrontReleaseIsolatedReplay) {
    Require-Command "node"
    $resetResult = Invoke-ExternalCommand -FileName "node" -Arguments @(
      (Join-Path $repoRoot "scripts/schema/verify_storefront_release_v1.mjs"), "replay"
    )
  } elseif ($CollectorCameoIsolatedReplay) {
    Require-Command "node"
    $resetResult = Invoke-ExternalCommand -FileName "node" -Arguments @(
      (Join-Path $repoRoot "scripts/schema/verify_collector_cameo_replay_v1.mjs")
    )
  } else {
    $resetResult = Invoke-SupabaseCommand -Arguments @("db", "reset", "--local", "--yes")
  }
  Write-CommandTranscript -result $resetResult
  if ($resetResult.ExitCode -ne 0) {
    Fail "supabase db reset --local --yes failed with exit code $($resetResult.ExitCode)"
  }

  Write-Section "STRICT PREFLIGHT PASS"
  Write-Host "Expected pending set matched, duplicate pending objects were not found, and local replay passed."
  exit 0
} finally {
  Pop-Location
}

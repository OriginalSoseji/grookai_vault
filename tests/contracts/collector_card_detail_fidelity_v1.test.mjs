import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import test from 'node:test';
const read = path => readFileSync(new URL(`../../apps/web/src/${path}`, import.meta.url), 'utf8');

test('card detail preserves readers and slab action around the bounded edition lookup', () => {
  const current = read('app/card/[gv_id]/page.tsx').replaceAll('\r\n', '\n');
  const panels = read('components/cards/CardPageMarketVaultPanels.tsx').replaceAll('\r\n', '\n');
  // Frozen normalized business-body digest from preserved bcbf8bab754528bd78f65e983bb270c27de48579.
  // The private historical ref is not a prerequisite for a fresh public CI checkout.
  const baselineDigest = 'a8659114e83ea724106467f9d8a3ed8819774e987d4f73d85d71cc6a3559246d';
  // The edition transition adds only this read to the previously frozen body.
  // Strip its exact bytes, retaining the original digest for every old reader.
  const editionRead = `  const editionResolution: JungleEditionResolution | null = resolvedCard.set_code === "base2"
    ? await getJungleEditionResolution(supabase, resolvedCard.id).catch(() => ({
        version: 1 as const, status: "unavailable" as const, legacy_card_print_id: resolvedCard.id, options: [],
      })) : null;
`;
  assert.equal(current.replaceAll('\r\n','\n').split(editionRead).length, 2);
  const business = source => {
    assert.equal(source.split('async function CardPageContent(').length, 2, 'Expected one card body');
    assert.equal(source.split('  const initialRenderMs').length, 2, 'Expected one end marker');
    return source.replaceAll('\r\n', '\n').split('async function CardPageContent(')[1].split('  const initialRenderMs')[0]
      .replace(/  async function addToVaultAction\([\s\S]*?(?=  async function createSlabAction)/, '').replace(editionRead, '');
  };
  // Admit only the exact J04 unavailable-state changes. Reverse each reviewed
  // byte sequence once, then keep the original frozen digest for all old logic.
  // Requiring one occurrence makes absent, duplicated or altered changes fail.
  const normalizeJ04 = source => {
    let normalized = source.replaceAll('\r\n', '\n');
    const exact = [
      ['  let vaultCount = 0;\n  let ownershipUnavailable = false;\n  let ownedObjectSummary: OwnedObjectSummary = {', '  let vaultCount = 0;\n  let ownedObjectSummary: OwnedObjectSummary = {'],
      ['      });\n      ownershipUnavailable = true;\n      vaultCount = 0;\n      ownedPrintingCounts = new Map();\n      ownedObjectSummary = {', '      });\n      ownedObjectSummary = {'],
      ['    owned_count: ownershipUnavailable ? undefined : printing.is_display_fallback ? 0 : ownedPrintingCountsForCard?.get(printing.id) ?? 0,', '    owned_count: printing.is_display_fallback ? 0 : ownedPrintingCountsForCard?.get(printing.id) ?? 0,'],
      [
        '  const ownershipLabel = ownershipUnavailable\n    ? "Your Vault count is temporarily unavailable"\n    : vaultCount > 0\n      ? `You own ${vaultCount} ${vaultCount === 1 ? "copy" : "copies"}`\n      : "This card can be added to your Vault";',
        '  const ownershipLabel = vaultCount > 0\n    ? `You own ${vaultCount} ${vaultCount === 1 ? "copy" : "copies"}`\n    : "This card can be added to your Vault";',
      ],
    ];
    for (const [reviewed, original] of exact) {
      assert.equal(normalized.split(reviewed).length, 2, 'Expected one exact reviewed J04 change');
      normalized = normalized.replace(reviewed, original);
    }
    return normalized;
  };
  // The old branch is accepted only for the exact retained 21faba page/panel
  // pair. Any successor must contain all exact J04 changes inside the body.
  const sha = source => createHash('sha256').update(source).digest('hex');
  const isOldPair = sha(current) === '9a6f46eb60e7b23d9838fc62e31a1f855a25936bc1371e09e4a00409393dd233'
    && sha(panels) === '4afc103a0491b65f2303725dbee23e1da954feef690d81808008e55a86693c61';
  const digest = source => sha(isOldPair ? business(source) : normalizeJ04(business(source)));
  assert.equal(digest(current), baselineDigest);
  if (!isOldPair) {
  // The downstream JSX is outside the frozen business-body range. Bind the
  // two null-on-unavailable props separately; the renderer handles unknown.
  for (const prop of [
    'rawCount={ownershipUnavailable ? null : ownedObjectSummary.rawCount}',
    'slabCount={ownershipUnavailable ? null : ownedObjectSummary.slabCount}',
  ]) assert.equal(current.split(prop).length, 2);
  assert.equal(panels.split('data-owned={ownershipUnknown ? "unknown" : hasOwnedItems}').length, 2);
  // These guard probes run on strings only: they cannot alter source or data.
  assert.throws(() => normalizeJ04(business(current.replace('ownershipUnavailable = true;', 'ownershipUnavailable = false;'))));
  assert.throws(() => normalizeJ04(business(current.replace('  let ownershipUnavailable = false;\n', ''))));
  assert.throws(() => normalizeJ04(business(current.replace('  let ownershipUnavailable = false;\n', '  let ownershipUnavailable = false;\n  let ownershipUnavailable = false;\n'))));
  const moved = current.replace('  let ownershipUnavailable = false;\n', '').replace('  let conditionSnapshots:', '  let ownershipUnavailable = false;\n  let conditionSnapshots:');
  assert.notEqual(moved, current);
  assert.throws(() => normalizeJ04(business(moved)));
  const reviewedReset = '      });\n      ownershipUnavailable = true;\n      vaultCount = 0;\n      ownedPrintingCounts = new Map();\n      ownedObjectSummary = {';
  const oldReset = '      });\n      ownedObjectSummary = {';
  assert.equal(current.split(reviewedReset).length, 2);
  const movedWholeBlock = current.replace(reviewedReset, oldReset) + '\n/*\n' + reviewedReset + '\n*/';
  assert.throws(() => digest(movedWholeBlock));
  const reviewedLabel = '  const ownershipLabel = ownershipUnavailable\n    ? "Your Vault count is temporarily unavailable"\n    : vaultCount > 0\n      ? `You own ${vaultCount} ${vaultCount === 1 ? "copy" : "copies"}`\n      : "This card can be added to your Vault";';
  const oldLabel = '  const ownershipLabel = vaultCount > 0\n    ? `You own ${vaultCount} ${vaultCount === 1 ? "copy" : "copies"}`\n    : "This card can be added to your Vault";';
  assert.equal(current.split(reviewedLabel).length, 2);
  const labelOutsideBody = current.replace(reviewedLabel, oldLabel) + '\n/*\n' + reviewedLabel + '\n*/';
  assert.throws(() => digest(labelOutsideBody));
  assert.equal(digest(current.replaceAll('\n', '\r\n')), baselineDigest);
  assert.throws(() => business(current + '\nasync function CardPageContent('));
  assert.throws(() => business(current + '\n  const initialRenderMs'));
  assert.throws(() => normalizeJ04(business(current.replace('ownedPrintingCounts = new Map();\n      ownedObjectSummary', 'ownedObjectSummary'))));
  const alteredOldReader = current.replace('getConditionSnapshotsForCard(user.id, resolvedCard.id)', 'getConditionSnapshotsForCard(user.id, "changed")');
  assert.notEqual(alteredOldReader, current);
  assert.notEqual(digest(alteredOldReader), baselineDigest);
  const alteredEdition = current.replace(editionRead, editionRead.replace('version: 1 as const', 'version: 2 as const'));
  assert.notEqual(alteredEdition, current);
  assert.notEqual(digest(alteredEdition), baselineDigest);
  }
  assert.match(current, /addReviewedCardToVault/);
  const reviewed = read("lib/vault/addReviewedCardToVault.ts");
  assert.match(reviewed, /formData.get\("condition"\)/);
  assert.match(reviewed, /formData.get\("quantity"\)/);
  assert.match(reviewed, /vault_intake_request_v1/);
  assert.match(reviewed, /assertJungleEditionSelection/);
  assert.match(current, /assertAuthenticatedVaultUser|actionClient.auth.getUser/);
});

test('collector sections have ordered navigation, bounded same-set results and grounded similarity', () => {
  const page = read('app/card/[gv_id]/page.tsx');
  const content = page.split('  const initialRenderMs')[1];
  assert.ok(content.indexOf('<NearbyCardsSection') < content.indexOf('<SetCollectionSection'));
  assert.ok(content.indexOf('<SetCollectionSection') < content.indexOf('<StreamedRelatedPrintsSection'));
  assert.equal((content.match(/<NearbyCardsSection/g) ?? []).length, 1);
  for (const token of ['getPublicSetCards(card.set_code, 0, 12, card.game_code)', '!excluded.has(item.gv_id)', 'slice(0, 5)', 'Same card name', 'Artist', 'Release date', 'Card type']) assert.ok(page.includes(token), token);
});

test('image update stays a reviewed authenticated submission and follows printing selection', () => {
  const panels = read('components/cards/CardPageMarketVaultPanels.tsx');
  for (const token of ['intent: "MISSING_IMAGE"', 'card: gvId', 'imageParams.set("printing", printingReference)', '/submit?', '/login?next=', 'Update image', 'printingReference={printingReference}']) assert.ok(panels.includes(token), token);
  assert.doesNotMatch(panels, /\.storage|\.update\(|\.insert\(/);
});

test('card artwork has no decorative stage or thumbnail background', () => {
  const css = read('app/collector-detail.css');
  assert.match(css, /\.gv-detail-art-stage \{[^}]*background: transparent/);
  assert.match(css, /a\.group img \{[^}]*background: transparent/);
  assert.doesNotMatch(css, /#f0d9c4/);
});

test('real detail keeps image truth, multiple faces, selected printing and actual action bindings', () => {
  const page = read('app/card/[gv_id]/page.tsx');
  for (const token of ['CardFaceGallery', 'CardImageTruthBadge', 'resolvedCardImageFallbacks.slice(1)', 'addToVaultAction={addToVaultAction}', 'createSlabAction={createSlabAction}', 'pricing={pricingUi}', 'pricingRecords={pricingRecords}', 'displayPrintingsWithOwnedCounts', 'ConditionSnapshotSection', 'OwnedObjectRemoveAction', 'CardNetworkOffersSection']) assert.ok(page.includes(token), token);
  assert.doesNotMatch(page, /collector-site-preview|useStore|sample Vault/);
});

test('compact actions still connect selection to pricing and genuine Vault, share and compare controls', () => {
  const panels = read('components/cards/CardPageMarketVaultPanels.tsx');
  for (const token of ['selectedCardPrintingId={selectedPrintingId}', 'selectedPrintingGvId={selectedPrintingGvId}', 'onSelectedPrintingChange={setSelectedPrinting}', 'AddToVaultCardAction', 'AddSlabCardAction', 'CardUtilityActions', 'printingReference={printingReference}', 'cardName={cardName}']) assert.ok(panels.includes(token), token);
  const utilityActions = read('components/cards/CardUtilityActions.tsx');
  for (const token of ['ShareCardButton', 'CompareCardButton', 'printingReference={printingReference}', 'cardName={cardName}']) assert.ok(utilityActions.includes(token), token);
});

test('optional zoom label leaves every existing caller and image absence behavior intact', () => {
  const zoom = read('components/compare/CardZoomModal.tsx');
  for (const token of ['triggerLabel?: string', 'if (!hasImage)', 'fallbackSources={fallbackSources}', 'Escape', 'triggerElement?.focus()', 'aria-modal="true"']) assert.ok(zoom.includes(token), token);
  assert.ok(zoom.includes('disabled={!mounted}'));
});

test('compact printing presentation keeps a visible image limitation and exact writer payload', () => {
  const add = read('components/vault/AddToVaultCardAction.tsx');
  for (const token of ['compactPresentation = false', 'gv-detail-printing-notice', 'resolveCardImagePresentation(effectiveSelectedPrinting)', 'effectiveSelectedPrinting?.is_display_fallback', 'action={formAction}', 'onSelectedPrintingChange?.(printing)']) assert.ok(add.includes(token), token);
});

test('preview finish control is a native select, not the legacy nested panels', () => {
  const add = read('components/vault/AddToVaultCardAction.tsx');
  assert.ok(add.includes('htmlFor={finishSelectId}'));
  assert.ok(add.includes('value={effectiveSelectedPrinting?.id ?? ""}'));
  assert.ok(add.includes('if (printing) handleSelectedPrintingChange(printing)'));
  assert.doesNotMatch(add, /gv-detail-printing-disclosure/);
  assert.match(add, /name="card_printing_id"\s+value=\{selectedChildPrintingId\}/);
  const compact = add.split('{compactPresentation && printings.length > 0 ? (')[1].split(') : printingControls}')[0];
  assert.doesNotMatch(compact, /PrintingSelector|printingControls|Selected version|Image status/);
});

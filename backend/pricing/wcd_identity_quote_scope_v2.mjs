import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {WCD_COMPLETION_REGISTRY_V1 as R, wcdCompletionSourceNumberV1} from './wcd_completion_v1.mjs';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';

export const WCD_IDENTITY_QUOTE_SCOPE_V2 = 'WCD_IDENTITY_QUOTE_SCOPE_V2';
export const WCD_IDENTITY_ONLY_QUOTE_PRODUCTS_V2 = Object.freeze([477903, 480072, 480624]);
const permittedUnquoted = new Set(WCD_IDENTITY_ONLY_QUOTE_PRODUCTS_V2);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const same = (a, b, reason) => assert.equal(hash(a), hash(b), reason);
const ids = rows => [...rows].sort((a, b) => a.product_id - b.product_id);

function originalResponse(bytes, receipt, kind, run) {
  assert.ok(Buffer.isBuffer(bytes), 'WCD_V2_ORIGINAL_RESPONSE_BYTES_REQUIRED');
  assert.ok(bytes.length > 0 && bytes.length < 5_000_000, 'WCD_V2_RESPONSE_SIZE');
  assert.equal(receipt?.artifact_kind, kind, 'WCD_V2_ARTIFACT_KIND');
  assert.equal(receipt.sync_run_id, run.id, 'WCD_V2_ARTIFACT_GENERATION');
  assert.equal(receipt.category_id, 3, 'WCD_V2_ARTIFACT_CATEGORY');
  assert.equal(receipt.group_id, 2282, 'WCD_V2_ARTIFACT_GROUP');
  assert.equal(receipt.http_status, 200, 'WCD_V2_ARTIFACT_HTTP_STATUS');
  assert.equal(receipt.request_url, `https://tcgcsv.com/tcgplayer/3/2282/${kind}`, 'WCD_V2_ARTIFACT_URL');
  assert.equal(receipt.byte_size, bytes.length, 'WCD_V2_ARTIFACT_BYTE_SIZE');
  assert.equal(receipt.sha256, sha(bytes), 'WCD_V2_ARTIFACT_ORIGINAL_HASH');
  const body = JSON.parse(bytes.toString('utf8'));
  assert.equal(body.success, true, 'WCD_V2_ORIGINAL_RESPONSE_FAILED');
  assert.ok(Array.isArray(body.errors) && body.errors.length === 0, 'WCD_V2_ORIGINAL_RESPONSE_ERRORS');
  assert.ok(Array.isArray(body.results) && body.results.length > 0 && body.results.length < 50_000, 'WCD_V2_ORIGINAL_RESULTS');
  const seen = new Set();
  for (const row of body.results) {
    assert.ok(Number.isSafeInteger(row.productId) && row.productId > 0, 'WCD_V2_ORIGINAL_PRODUCT_ID');
    const key = kind === 'products' ? String(row.productId) : `${row.productId}:${row.subTypeName}`;
    assert.ok(!seen.has(key), 'WCD_V2_DUPLICATE_ORIGINAL_SOURCE_ROW');
    seen.add(key);
    if (kind === 'products') {
      assert.equal(row.categoryId, 3, 'WCD_V2_ORIGINAL_PRODUCT_CATEGORY');
      assert.equal(row.groupId, 2282, 'WCD_V2_ORIGINAL_PRODUCT_GROUP');
    } else assert.equal(typeof row.subTypeName, 'string', 'WCD_V2_ORIGINAL_QUOTE_SUBTYPE');
  }
  return body.results;
}

/** Read-only classification. This function grants neither canonical writes nor
 * pricing publication. Original V1 execution and publication gates are intact.
 * Original complete response bytes, not a missing warehouse row, prove absence.
 */
export function classifyWcdIdentityQuoteScopeV2({source, productsBytes, pricesBytes, now = Date.now()}) {
  assert.ok(source && typeof source === 'object', 'WCD_V2_SOURCE_SCOPE_REQUIRED');
  const run = source.source_run;
  assert.equal(run?.status, 'completed', 'WCD_V2_COMPLETE_SOURCE_RUN_REQUIRED');
  assert.equal(run.sync_mode, 'current_full_sync', 'WCD_V2_FULL_SOURCE_RUN_REQUIRED');
  assert.equal(run.failed_count, 0, 'WCD_V2_SOURCE_FETCH_FAILURE');
  assert.match(run.id, /^[a-f0-9-]{36}$/);
  const age = Number(now) - Date.parse(run.finished_at);
  assert.ok(Number.isFinite(age) && age >= 0 && age < 36 * 3600000, 'WCD_V2_SOURCE_STALE_OR_FUTURE');
  const group = source.source_group;
  assert.equal(group?.category_id, 3, 'WCD_V2_SOURCE_GROUP_CATEGORY');
  assert.equal(group.group_id, 2282, 'WCD_V2_SOURCE_GROUP_ID');
  assert.equal(group.name, 'World Championship Decks', 'WCD_V2_SOURCE_GROUP_NAME');
  assert.equal(group.source_active, true, 'WCD_V2_SOURCE_GROUP_INACTIVE');
  assert.equal(group.catalog_metadata_status, 'current', 'WCD_V2_SOURCE_GROUP_NOT_CURRENT');
  assert.equal(group.last_seen_run_id, run.id, 'WCD_V2_SOURCE_GROUP_GENERATION');
  assert.equal(hash(group.raw_payload), group.payload_hash, 'WCD_V2_SOURCE_GROUP_RAW_HASH');
  assert.equal(source.source_artifacts.length, 2, 'WCD_V2_TWO_COMPLETE_ARTIFACTS_REQUIRED');
  const productArtifact = source.source_artifacts.find(a => a.artifact_kind === 'products');
  const priceArtifact = source.source_artifacts.find(a => a.artifact_kind === 'prices');
  const originalProducts = originalResponse(productsBytes, productArtifact, 'products', run);
  const originalQuotes = originalResponse(pricesBytes, priceArtifact, 'prices', run);
  const originalProductsById = new Map(originalProducts.map(p => [p.productId, p]));
  const originalNormalQuotes = new Map(originalQuotes.filter(q => q.subTypeName === 'Normal').map(q => [q.productId, q]));
  const products = source.source_products, quotes = source.source_quotes;
  assert.equal(products.length, R.targets.length, 'WCD_V2_COMPLETE_PRODUCT_SCOPE_REQUIRED');
  assert.equal(new Set(products.map(p => p.product_id)).size, R.targets.length, 'WCD_V2_DUPLICATE_WAREHOUSE_PRODUCT');
  assert.equal(new Set(quotes.map(q => q.product_id)).size, quotes.length, 'WCD_V2_DUPLICATE_OR_NONNORMAL_WAREHOUSE_QUOTE');
  assert.equal(new Set(quotes.map(q => q.id)).size, quotes.length, 'WCD_V2_DUPLICATE_WAREHOUSE_QUOTE_ID');
  const productsById = new Map(products.map(p => [p.product_id, p]));
  const quotesById = new Map(quotes.map(q => [q.product_id, q]));
  const targetsById = new Map(R.targets.map(t => [t.product_id, t]));
  assert.ok(quotes.every(q => targetsById.has(q.product_id)), 'WCD_V2_OUT_OF_SCOPE_WAREHOUSE_QUOTE');
  const classifications = [];
  for (const target of R.targets) {
    const p = productsById.get(target.product_id);
    assert.ok(p, 'WCD_V2_TARGET_PRODUCT_MISSING');
    assert.equal(p.category_id, 3, 'WCD_V2_PRODUCT_CATEGORY');
    assert.equal(p.group_id, 2282, 'WCD_V2_PRODUCT_GROUP');
    assert.equal(p.name, target.source_name, 'WCD_V2_PRODUCT_NAME_CHANGED');
    assert.equal(wcdCompletionSourceNumberV1(p.extended_data), target.source_number, 'WCD_V2_PRODUCT_NUMBER_CHANGED');
    assert.equal(p.source_active, true, 'WCD_V2_PRODUCT_INACTIVE');
    assert.equal(p.catalog_metadata_status, 'current', 'WCD_V2_PRODUCT_NOT_CURRENT');
    assert.equal(p.last_seen_run_id, run.id, 'WCD_V2_PRODUCT_GENERATION');
    assert.equal(p.payload_hash, target.source_payload_hash, 'WCD_V2_PRODUCT_IDENTITY_CHANGED');
    assert.equal(hash(p.raw_payload), p.payload_hash, 'WCD_V2_PRODUCT_RAW_HASH');
    same(p.extended_data, p.raw_payload.extendedData, 'WCD_V2_PRODUCT_EXTENDED_FIELDS');
    same(p.raw_payload, originalProductsById.get(p.product_id), 'WCD_V2_PRODUCT_DIFFERS_FROM_ORIGINAL');
    const original = originalNormalQuotes.get(p.product_id), q = quotesById.get(p.product_id);
    const fact = {product_id: p.product_id, source_product_payload_hash: p.payload_hash,
      existing_parent_id: target.expected_parent.id, existing_printing_id: target.expected_printing.id,
      existing_truth_review_id: target.expected_review.id, canonical_execution_authorized: false,
      pricing_publication_authorized: false};
    if (!original) {
      assert.equal(q, undefined, 'WCD_V2_WAREHOUSE_QUOTE_WITHOUT_ORIGINAL');
      assert.ok(permittedUnquoted.has(p.product_id), 'WCD_V2_UNREGISTERED_ABSENT_QUOTE');
      classifications.push({...fact, quote_state: 'absent_source_quote', identity_only_candidate: true,
        source_quote_id: null, market_price: null, absence_proof_artifact_id: priceArtifact.id,
        absence_proof_raw_sha256: priceArtifact.sha256});
      continue;
    }
    assert.ok(q, 'WCD_V2_ORIGINAL_QUOTE_MISSING_FROM_WAREHOUSE');
    assert.equal(q.category_id, 3, 'WCD_V2_QUOTE_CATEGORY');
    assert.equal(q.group_id, 2282, 'WCD_V2_QUOTE_GROUP');
    assert.equal(q.subtype_name, 'Normal', 'WCD_V2_QUOTE_SUBTYPE');
    assert.equal(q.currency, 'USD', 'WCD_V2_QUOTE_CURRENCY');
    assert.equal(q.observed_on, run.observed_on, 'WCD_V2_QUOTE_DATE');
    assert.equal(q.last_seen_run_id, run.id, 'WCD_V2_QUOTE_GENERATION');
    assert.equal(q.source_artifact_id, priceArtifact.id, 'WCD_V2_QUOTE_ARTIFACT');
    assert.equal(q.source_archive_path, priceArtifact.local_path, 'WCD_V2_QUOTE_ARCHIVE');
    assert.equal(hash(q.raw_payload), q.payload_hash, 'WCD_V2_QUOTE_RAW_HASH');
    same(q.raw_payload, original, 'WCD_V2_QUOTE_DIFFERS_FROM_ORIGINAL');
    assert.equal(q.market_price, original.marketPrice, 'WCD_V2_MARKET_AMOUNT_CHANGED');
    if (original.marketPrice === null) {
      assert.ok(permittedUnquoted.has(p.product_id), 'WCD_V2_UNREGISTERED_NULL_MARKET');
      classifications.push({...fact, quote_state: 'null_source_market', identity_only_candidate: true,
        source_quote_id: q.id, source_quote_payload_hash: q.payload_hash, market_price: null});
    } else {
      assert.ok(typeof original.marketPrice === 'number' && Number.isFinite(original.marketPrice) && original.marketPrice > 0, 'WCD_V2_NONPOSITIVE_OR_INVALID_MARKET');
      classifications.push({...fact, quote_state: 'positive_source_quote', identity_only_candidate: false,
        source_quote_id: q.id, source_quote_payload_hash: q.payload_hash, market_price: original.marketPrice});
    }
  }
  const ordered = ids(classifications);
  const body = {version: WCD_IDENTITY_QUOTE_SCOPE_V2, registry_fingerprint: R.fingerprint,
    source_generation_id: run.id, source_observed_on: run.observed_on, source_finished_at: run.finished_at,
    original_products_sha256: productArtifact.sha256, original_prices_sha256: priceArtifact.sha256,
    original_artifact_receipts_fingerprint: hash(source.source_artifacts), classifications: ordered,
    source_facts_fingerprint: hash(source),
    counts: {source_products: ordered.length, positive_quotes: ordered.filter(c => c.quote_state === 'positive_source_quote').length,
      absent_quotes: ordered.filter(c => c.quote_state === 'absent_source_quote').length,
      null_markets: ordered.filter(c => c.quote_state === 'null_source_market').length},
    canonical_execution_authorized: false, pricing_publication_authorized: false, price_values_created: 0,
    original_V1_guards_unchanged: true};
  return {...body, fingerprint: hash(body)};
}

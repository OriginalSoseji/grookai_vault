import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {classifyWcdIdentityQuoteScopeV2} from '../../backend/pricing/wcd_identity_quote_scope_v2.mjs';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';

const data = new URL('../../docs/catalog/wcd_identity_quote_scope_v2/', import.meta.url);
const provenance = JSON.parse(fs.readFileSync(new URL('PROVENANCE.json', data)));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
function original(name) {
  const bytes = fs.readFileSync(new URL(name, data));
  assert.equal(sha(bytes), provenance.files.find(f => f.file === name).compressed_sha256);
  return gunzipSync(bytes, {maxOutputLength: 8_000_000});
}
const source = JSON.parse(original('captured_source_scope.json.gz'));
const productsBytes = original('products.original.json.gz');
const pricesBytes = original('prices.original.json.gz');
// Explicit retained-fixture test clock. No stored source date is refreshed.
const retainedClock = Date.parse(source.source_run.finished_at) + 3600000;
const fixture = () => ({source: structuredClone(source), productsBytes: Buffer.from(productsBytes), pricesBytes: Buffer.from(pricesBytes), now: retainedClock});
const check = input => classifyWcdIdentityQuoteScopeV2(input);

test('World retained original complete responses distinguish 1614 quotes and three true absences without granting execution or publication', () => {
  const input = fixture(), before = hash(input.source), result = check(input);
  assert.deepEqual(result.counts, {source_products: 1617, positive_quotes: 1614, absent_quotes: 3, null_markets: 0});
  assert.deepEqual(result.classifications.filter(c => c.identity_only_candidate).map(c => c.product_id), [477903, 480072, 480624]);
  assert.equal(result.source_generation_id, source.source_run.id);
  assert.equal(hash(input.source), before);
  assert.ok(result.classifications.every(c => c.canonical_execution_authorized === false && c.pricing_publication_authorized === false));
  assert.equal(result.canonical_execution_authorized, false);
  assert.equal(result.pricing_publication_authorized, false);
  assert.equal(result.price_values_created, 0);
});

for (const [name, mutate, reason] of [
  ['incomplete run', x => {x.source.source_run.status = 'running';}, /COMPLETE_SOURCE_RUN/],
  ['failed source fetch', x => {x.source.source_run.failed_count = 1;}, /SOURCE_FETCH_FAILURE/],
  ['old source', x => {x.now = Date.parse(x.source.source_run.finished_at) + 36 * 3600000;}, /STALE_OR_FUTURE/],
  ['future source', x => {x.now = Date.parse(x.source.source_run.finished_at) - 1;}, /STALE_OR_FUTURE/],
  ['wrong release group', x => {x.source.source_group.group_id++;}, /SOURCE_GROUP_ID/],
  ['inactive release group', x => {x.source.source_group.source_active = false;}, /SOURCE_GROUP_INACTIVE/],
  ['missing complete products artifact', x => {x.source.source_artifacts = x.source.source_artifacts.filter(a => a.artifact_kind !== 'products');}, /TWO_COMPLETE_ARTIFACTS/],
  ['wrong price artifact generation', x => {x.source.source_artifacts.find(a => a.artifact_kind === 'prices').sync_run_id = '00000000-0000-0000-0000-000000000000';}, /ARTIFACT_GENERATION/],
  ['failed price response', x => {x.source.source_artifacts.find(a => a.artifact_kind === 'prices').http_status = 500;}, /ARTIFACT_HTTP_STATUS/],
  ['unapproved original URL', x => {x.source.source_artifacts.find(a => a.artifact_kind === 'prices').request_url = 'https://example.test/prices';}, /ARTIFACT_URL/],
  ['truncated original price bytes', x => {x.pricesBytes = x.pricesBytes.subarray(0, -1);}, /ARTIFACT_BYTE_SIZE/],
  ['changed original product bytes', x => {x.productsBytes[10] ^= 1;}, /ARTIFACT_ORIGINAL_HASH/],
  ['missing product', x => {x.source.source_products.pop();}, /COMPLETE_PRODUCT_SCOPE/],
  ['duplicate product', x => {x.source.source_products[0] = structuredClone(x.source.source_products[1]);}, /DUPLICATE_WAREHOUSE_PRODUCT/],
  ['inactive product', x => {x.source.source_products[0].source_active = false;}, /PRODUCT_INACTIVE/],
  ['changed product identity', x => {x.source.source_products[0].name += ' different card';}, /PRODUCT_NAME_CHANGED/],
  ['missing ingested quote is not genuine source absence', x => {x.source.source_quotes.pop();}, /ORIGINAL_QUOTE_MISSING_FROM_WAREHOUSE/],
  ['duplicate quote', x => {x.source.source_quotes.push(structuredClone(x.source.source_quotes[0]));}, /DUPLICATE_OR_NONNORMAL/],
  ['cross-category quote', x => {x.source.source_quotes[0].category_id = 85;}, /QUOTE_CATEGORY/],
  ['other-edition quote', x => {x.source.source_quotes[0].subtype_name = '1st Edition Normal';}, /QUOTE_SUBTYPE/],
  ['stale quote', x => {x.source.source_quotes[0].observed_on = '2026-12-13';}, /QUOTE_DATE/],
  ['changed market amount', x => {x.source.source_quotes[0].market_price += 1;}, /MARKET_AMOUNT_CHANGED/],
  ['changed original quote projection', x => {x.source.source_quotes[0].raw_payload.marketPrice += 1;}, /QUOTE_RAW_HASH/],
  ['wrong artifact binding', x => {x.source.source_quotes[0].source_artifact_id = x.source.source_artifacts.find(a => a.artifact_kind === 'products').id;}, /QUOTE_ARTIFACT/],
]) {
  test(`World source proof refuses ${name}`, () => {
    const input = fixture(); mutate(input); assert.throws(() => check(input), reason);
  });
}

function replaceOriginalPrices(input, transform) {
  // Synthetic adverse fixture only: never persisted as actual source evidence.
  const body = JSON.parse(input.pricesBytes); transform(body.results);
  input.pricesBytes = Buffer.from(JSON.stringify(body));
  const receipt = input.source.source_artifacts.find(a => a.artifact_kind === 'prices');
  receipt.byte_size = input.pricesBytes.length; receipt.sha256 = sha(input.pricesBytes);
}

test('a fourth genuinely absent price is outside the explicit three-product proposal', () => {
  const input = fixture(), removed = input.source.source_quotes[0].product_id;
  replaceOriginalPrices(input, rows => {const index = rows.findIndex(q => q.productId === removed && q.subTypeName === 'Normal');assert.ok(index >= 0);rows.splice(index, 1);});
  input.source.source_quotes = input.source.source_quotes.filter(q => q.product_id !== removed);
  assert.throws(() => check(input), /UNREGISTERED_ABSENT_QUOTE/);
});

test('a warehouse amount cannot fill a source-absent registered product', () => {
  const input = fixture(), quote = structuredClone(input.source.source_quotes[0]);
  quote.id = '00000000-0000-4000-8000-000000000001'; quote.product_id = 477903;
  input.source.source_quotes.push(quote);
  assert.throws(() => check(input), /WAREHOUSE_QUOTE_WITHOUT_ORIGINAL/);
});

test('duplicate rows in an original response refuse even with a matching synthetic fixture receipt', () => {
  const input = fixture(); replaceOriginalPrices(input, rows => rows.push(structuredClone(rows[0])));
  assert.throws(() => check(input), /DUPLICATE_ORIGINAL_SOURCE_ROW/);
});

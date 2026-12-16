import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import {fileURLToPath} from 'node:url';
import test, {mock} from 'node:test';
import {gzipSync, gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {operationsSha256V1} from '../../backend/operations/operations_control_plane_v1.mjs';
import {validateFounderOutcomeWorkflowPlanV1, FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1} from '../../backend/operations/founder_outcome_workflow_v1.mjs';
import {
  buildWcdIdentityCompletionOutcomeWorkflowV2,
  buildWcdIdentityCompletionOutcomeWorkItemV2,
  validateWcdIdentityCompletionOutcomeWorkflowV2,
  decodeWcdIdentityCompletionExecutionPlanV2,
} from '../../backend/operations/wcd_identity_completion_outcome_v2.mjs';
import {worldFixture} from '../fixtures/wcd_completion_case_builder_v1.mjs';
import {WCD_COMPLETION_AUDIT_ID_V1, WCD_COMPLETION_REGISTRY_V1, freezeWcdCompletionPlanV1} from '../../backend/pricing/wcd_completion_v1.mjs';
import {
  assertWcdIdentityCompletionPlanV2,
  classifyWcdIdentityCompletionStateV2,
  freezeWcdIdentityCompletionPlanV2,
  wcdIdentityCompletionOriginalBytesV2,
} from '../../backend/pricing/wcd_identity_completion_v2.mjs';
import {
  WCD_IDENTITY_COMPLETION_STAGE_KEYS_V2,
  WCD_IDENTITY_COMPLETION_QUALIFICATION_DATABASE_V2,
  assertWcdIdentityCompletionCommittedSourceV2,
  assertWcdIdentityCompletionDatabaseV2,
  assertWcdIdentityCompletionExecutionPlanV2,
  assertWcdIdentityCompletionReleaseV2,
  freezeWcdIdentityCompletionExecutionPlanV2,
  runWcdIdentityCompletionExecutionV2,
} from '../../backend/pricing/wcd_identity_completion_execution_v2.mjs';

const catalog = new URL('../../docs/catalog/', import.meta.url);
const read = file => fs.readFileSync(new URL(file, catalog));
const original = name => gunzipSync(read('wcd_identity_quote_scope_v2/' + name + '.json.gz'), {maxOutputLength: 8_000_000});
const source = JSON.parse(original('captured_source_scope'));
const originalResponses = {productsBytes: original('products.original'), pricesBytes: original('prices.original')};
const schema = JSON.parse(read('wcd_completion_v1/schema525.json'));
// Use the captured canonical facts with the later retained source generation.
// Time is local to this isolated test process. No captured date is changed.
const now = Date.parse(source.source_run.finished_at) + 3600000;
mock.timers.enable({apis: ['Date'], now});
const state = {...worldFixture, ...source, global_identity_hash_matches: [], original_v1_audit: [], audit: []};
delete state.fixture_scope;
const input = {schema, state, originalResponses, observedAt: new Date(now).toISOString()};
const base = freezeWcdIdentityCompletionPlanV2(input);
const sourceCommitSha = 'a'.repeat(40); // Test release only. No git, credentials or database required.
const plan = freezeWcdIdentityCompletionExecutionPlanV2(base, {sourceCommitSha, qualificationOnly: true});
const workflow = buildWcdIdentityCompletionOutcomeWorkflowV2(plan);

function rehashStage(w, index) {
  const stage = w.stages[index];
  delete stage.stage_fingerprint;
  stage.stage_fingerprint = operationsSha256V1(stage);
  delete w.workflow_fingerprint;
  w.workflow_fingerprint = operationsSha256V1(w);
  validateFounderOutcomeWorkflowPlanV1(w, {registry: FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});
}

const expected = {identity_inserts: 1920, parent_mapping_inserts: 1617, raw_inserts: 1};
const gaps = [477903, 480072, 480624];
const encodedPlan = workflow.stages[0].expected_effects.frozen_plan_gzip_base64;
function rehash({fingerprint, ...body}) {
  return {...body, fingerprint: hash(body)};
}

test('V1 still requires all 1617 prices while V2 ties only three identity-only links to the original absent quotes', () => {
  assert.throws(() => freezeWcdCompletionPlanV1(input), {actual: 1614, expected: 1617});
  assert.deepEqual(base.expected, expected);
  assert.equal(base.original_v1_audit_id_protected, WCD_COMPLETION_AUDIT_ID_V1);
  assert.notEqual(base.audit.id, WCD_COMPLETION_AUDIT_ID_V1);
  assert.deepEqual(base.audit.payload.identity_only_quote_products,
    gaps.map(product_id => ({product_id, quote_state: 'absent_source_quote'})));
  assert.deepEqual(wcdIdentityCompletionOriginalBytesV2(base), originalResponses);
  assert.deepEqual(base.identities, WCD_COMPLETION_REGISTRY_V1.identities);
  assert.deepEqual(base.mappings, WCD_COMPLETION_REGISTRY_V1.targets.map(t => t.mapping));
  assert.equal(base.price_values_created, 0);
  assert.equal(base.pricing_publication_authorized, false);
  assert.equal(base.production_execution_supported, false);
  assert.equal(base.audit.payload.price_values_created, 0);
  assert.ok(Object.values(plan.exclusions).every(value => value === 0));
});

for (const [name, override, reason] of [
  ['unverified V1 audit scope', {original_v1_audit: undefined}, /ORIGINAL_AUDIT_SCOPE_REQUIRED/],
  ['an existing V1 outcome', {original_v1_audit: [{id: WCD_COMPLETION_AUDIT_ID_V1}]}, /ORIGINAL_V1_OUTCOME_ALREADY_PRESENT/],
  ['a V2 audit collision', {audit: [base.audit]}, /AUDIT_COLLISION/],
  ['a partial mapping', {parent_mappings: [...state.parent_mappings, base.mappings[0]]}, /Mapping missing/],
  ['a global identity collision', {global_identity_hash_matches: [base.identities[0]]}, /Global identity hash collision/],
  ['an omitted original pilot row', {identities: state.identities.slice(1)}, /Identity missing/],
  ['a competing printing mapping', {printing_mappings: [{id: 'test'}]}, /Competing printing mappings/],
  ['a missing truth review', {reviews: state.reviews.slice(1)}, /Printing review drift/],
]) {
  test(`World V2 preparation rejects ${name}`, () => {
    assert.throws(() => freezeWcdIdentityCompletionPlanV2({...input, state: {...state, ...override}}), reason);
  });
}

test('World V2 requires complete before and after evidence, including all original pilot rows', () => {
  const after = {...state, audit: [base.audit], identities: [...state.identities, ...base.identities],
    global_identity_hash_matches: base.identities, parent_mappings: [...state.parent_mappings, ...base.mappings]};
  const classify = s => classifyWcdIdentityCompletionStateV2(base, s, {now});
  assert.equal(classify(state), 'before');
  assert.equal(classify(after), 'exact');
  assert.throws(() => classify({...after, audit: []}), /EXACT_AUDIT_REQUIRED/);
});

test('a changed source receipt cannot reuse a frozen plan even if all prices still agree', () => {
  const source_artifacts = state.source_artifacts.map(row => ({...row, local_test_change: true}));
  assert.throws(() => classifyWcdIdentityCompletionStateV2(base, {...state, source_artifacts}, {now}), /FROZEN_QUOTE_SCOPE_DRIFT/);
});

test('compressed evidence cannot redirect a parent even with both hashes recalculated', () => {
  const mappings = [...base.mappings];
  assert.notEqual(mappings[0].card_print_id, mappings[1].card_print_id);
  mappings[0] = {...mappings[0], card_print_id: mappings[1].card_print_id};
  const modified = rehash({...plan, base_plan: rehash({...base, mappings})});
  const bytes = gzipSync(JSON.stringify(modified));
  bytes[9] = 255;
  assert.throws(() => decodeWcdIdentityCompletionExecutionPlanV2(bytes.toString('base64')), /PLAN_DERIVATION_CHANGED/);
});

test('a recalculated plan cannot claim price authority or alter the source bytes', () => {
  assert.throws(() => assertWcdIdentityCompletionPlanV2(rehash({...base, pricing_publication_authorized: true})), /PLAN_DERIVATION_CHANGED/);
  const original_response_bytes_base64 = {...base.original_response_bytes_base64};
  const changed = Buffer.from(original_response_bytes_base64.prices, 'base64');
  changed[10] ^= 1;
  original_response_bytes_base64.prices = changed.toString('base64');
  assert.throws(() => assertWcdIdentityCompletionPlanV2(rehash({...base, original_response_bytes_base64})), /ARTIFACT_ORIGINAL_HASH/);
});

test('registered three-stage workflow transports one OS-neutral plan with no automatic retry or price effect', () => {
  const envelope = Buffer.from(encodedPlan, 'base64');
  assert.equal(envelope[9], 255, 'gzip header must be stable across Windows preparation and Linux execution');
  assert.equal(workflow.workflow_key, 'pokemon_wcd_identity_completion_v2');
  assert.equal(workflow.automatic_transient_retry, false);
  assert.deepEqual(workflow.stages.map(stage => stage.stage_key), WCD_IDENTITY_COMPLETION_STAGE_KEYS_V2);
  assert.deepEqual(workflow.stages.map(stage => stage.mode), ['read_only', 'canonical_write', 'canonical_write']);
  for (const stage of workflow.stages) {
    assert.equal(stage.handler_key, stage.stage_key);
    assert.equal(stage.max_attempts, 1);
    assert.equal(stage.expected_effects.execution_plan_fingerprint, plan.fingerprint);
  }
  assert.equal(workflow.stages[0].expected_effects.production_writes, 0);
  assert.equal(workflow.stages[1].expected_effects.whole_transaction_rollback, true);
  assert.equal(workflow.stages[1].expected_effects.durable_domain_writes, 0);
  assert.deepEqual(workflow.stages[2].expected_effects, {...expected, independent_readback: true, execution_plan_fingerprint: plan.fingerprint});
  assert.equal(workflow.terminal_outcome.prices_added, 0);
  assert.equal(validateWcdIdentityCompletionOutcomeWorkflowV2(workflow, {headSha: sourceCommitSha}).fingerprint, plan.fingerprint);
});

test('rehashing a widened workflow passes generic fingerprints but fails World effect validation', () => {
  const widened = structuredClone(workflow);
  widened.stages[2].expected_effects.parent_mapping_inserts++;
  rehashStage(widened, 2);
  assert.throws(() => validateWcdIdentityCompletionOutcomeWorkflowV2(widened), /WCD_OUTCOME_STAGES_CHANGED/);
});

test('encoded and expanded plan limits are enforced before accepting any JSON evidence', () => {
  assert.throws(() => decodeWcdIdentityCompletionExecutionPlanV2(encodedPlan + '\n'), /INVALID_PLAN_ENCODING/);
  assert.throws(() => decodeWcdIdentityCompletionExecutionPlanV2('A'.repeat(6 * 1024 * 1024)), /FROZEN_PLAN_TOO_LARGE/);
  const oversized = gzipSync(Buffer.alloc(32 * 1024 * 1024 + 1));
  oversized[9] = 255;
  assert.throws(() => decodeWcdIdentityCompletionExecutionPlanV2(oversized.toString('base64')), {code: 'ERR_BUFFER_TOO_LARGE'});
});

test('only the captured state supplies source facts even when the byte container includes a conflicting source', () => {
  const missing = {...state, source_quotes: state.source_quotes.slice(1)};
  assert.throws(() => freezeWcdIdentityCompletionPlanV2({...input, state: missing, originalResponses: {...originalResponses, source}}),
    /ORIGINAL_QUOTE_MISSING_FROM_WAREHOUSE/);
});

test('later positive and explicit null markets are distinguished without inventing or publishing a price', () => {
  // In-memory alternate response only. Nothing here is stored as historical source evidence.
  const changed = structuredClone(source);
  const prices = JSON.parse(originalResponses.pricesBytes);
  for (const [index, marketPrice] of [1.5, null].entries()) {
    const productId = gaps[index];
    const row = {...changed.source_quotes[0].raw_payload, productId, marketPrice};
    prices.results.push(row);
    changed.source_quotes.push({...changed.source_quotes[0],
      id: '00000000-0000-4000-8000-00000000000' + index,
      product_id: productId, market_price: marketPrice,
      source_price_row_identity: 'tcgplayer:' + productId + ':normal', raw_payload: row, payload_hash: hash(row)});
  }
  const pricesBytes = Buffer.from(JSON.stringify(prices));
  const artifact = changed.source_artifacts.find(row => row.artifact_kind === 'prices');
  artifact.sha256 = createHash('sha256').update(pricesBytes).digest('hex');
  artifact.byte_size = pricesBytes.length;
  const updated = freezeWcdIdentityCompletionPlanV2({...input, state: {...state, ...changed}, originalResponses: {...originalResponses, pricesBytes}});
  assert.notEqual(updated.fingerprint, base.fingerprint);
  assert.deepEqual(updated.source_quote_scope.counts, {source_products: 1617, positive_quotes: 1615, absent_quotes: 1, null_markets: 1});
  assert.deepEqual(updated.audit.payload.identity_only_quote_products, [
    {product_id: gaps[1], quote_state: 'null_source_market'},
    {product_id: gaps[2], quote_state: 'absent_source_quote'},
  ]);
  const positive = updated.source_quote_scope.classifications.find(row => row.product_id === gaps[0]);
  assert.equal(positive.market_price, 1.5);
  assert.equal(positive.identity_only_candidate, false);
  assert.equal(positive.pricing_publication_authorized, false);
  assert.equal(updated.price_values_created, 0);
});

test('all six source checks, revision, code binding and evidence digest are mandatory', () => {
  const proof = fixtureRelease();
  assertWcdIdentityCompletionReleaseV2(proof, plan);
  for (const key of Object.keys(proof).filter(k => k.endsWith('_passed'))) {
    assert.throws(() => assertWcdIdentityCompletionReleaseV2({...proof, [key]: false}, plan), new RegExp('WCD_SOURCE_RELEASE_REQUIRED:' + key));
  }
  for (const key of ['execution_commit', 'code_fingerprint', 'evidence_sha256', 'version']) {
    assert.throws(() => assertWcdIdentityCompletionReleaseV2({...proof, [key]: 'invalid'}, plan));
  }
});

function fixtureRelease() {
  // Deliberately synthetic evidence for in-memory shape validation only.
  return {version: 'WCD_IDENTITY_COMPLETION_SOURCE_RELEASE_V2', execution_commit: sourceCommitSha,
    code_fingerprint: plan.code_binding.fingerprint, evidence_sha256: '1'.repeat(64),
    normal_commit_passed: true, normal_push_passed: true, hosted_checks_passed: true,
    exact_head_review_passed: true, merged_source_checks_passed: true, deployed_readback_passed: true};
}

test('a review package requires an HTTPS evidence link and cannot itself approve the outcome', () => {
  const packagePlan = freezeWcdIdentityCompletionExecutionPlanV2(base, {sourceCommitSha, qualificationOnly: false});
  const release = fixtureRelease();
  const review = {evidence_key: 'local-only-review', sha256: '2'.repeat(64), media_type: 'text/html',
    source_uri: 'https://example.invalid/review', durable_uri: 'https://example.invalid/review',
    retention_class: 'permanent_review', role: 'frozen_plan_review'};
  const build = evidence => buildWcdIdentityCompletionOutcomeWorkItemV2({plan: packagePlan, release, evidence});
  assert.throws(() => build([{...review, durable_uri: 'file:///local-only'}]), /MOBILE_REVIEW_LINK_REQUIRED/);
  const item = build([review]);
  assert.equal(item.requires_recent_auth, true);
  assert.equal(item.command_policy.max_attempts, 1);
  assert.equal(item.command_policy.retry_policy, 'no_automatic_retry_independent_reconciliation_only');
  assert.equal(item.command_policy.cost_ceiling_usd, 0);
  assert.equal(item.plan_payload.outcome_workflow.terminal_outcome.prices_added, 0);
  assert.equal(item.state, undefined);
  assert.equal(item.decision, undefined);
});

test('qualification-only source and rehashed code drift are rejected', () => {
  assert.throws(() => assertWcdIdentityCompletionCommittedSourceV2(plan), /QUALIFICATION_PLAN_CANNOT_EXECUTE_PRODUCTION/);
  const code_binding = {...plan.code_binding, fingerprint: 'f'.repeat(64)};
  assert.throws(() => assertWcdIdentityCompletionExecutionPlanV2(rehash({...plan, code_binding})), /PRODUCER_OR_SCOPE_CHANGED/);
});

test('production rejects supplied callbacks, faults, in-tree receipts and qualification flags without a query', async () => {
  let queries = 0;
  const options = {mode: 'apply', plan, outDir: os.tmpdir(), client: {query() {queries++; throw new Error('Unexpected query');}}};
  assert.throws(() => runWcdIdentityCompletionExecutionV2({...options, beforeCommit: () => {}}), /PRODUCTION_CALLBACK_FORBIDDEN/);
  assert.throws(() => runWcdIdentityCompletionExecutionV2({...options, fault: 'printing_drift'}), /PRODUCTION_FAULT_FORBIDDEN/);
  assert.throws(() => runWcdIdentityCompletionExecutionV2({...options, outDir: fileURLToPath(catalog)}), /RECEIPT_OUTSIDE_SOURCE_REQUIRED/);
  await assert.rejects(runWcdIdentityCompletionExecutionV2({...options, qualification: true}), {actual: true, expected: false});
  assert.equal(queries, 0);
});

test('qualification requires the named isolated database, local host and all three maturity floors', async () => {
  const name = WCD_IDENTITY_COMPLETION_QUALIFICATION_DATABASE_V2;
  const check = (facts = {}, host = '127.0.0.1', qualification = true) => assertWcdIdentityCompletionDatabaseV2({
    connectionParameters: {host}, connection: {stream: {authorized: false}},
    query: async () => ({rows: [{name, parents: 40000, sets: 150, traits: 5000, ...facts}]}),
  }, {qualification});
  assert.equal((await check()).name, name);
  await assert.rejects(check({name: 'postgres'}));
  await assert.rejects(check({}, 'db.example.invalid'));
  for (const facts of [{parents: 39999}, {sets: 149}, {traits: 4999}]) {
    await assert.rejects(check(facts), /CANONICAL_MATURITY_REQUIRED/);
  }
  await assert.rejects(check({name: 'postgres'}, 'db.' + plan.project_ref + '.supabase.co', false), /VERIFIED_PRODUCTION_TLS_REQUIRED/);
});

test('expiry is bounded by both the 24-hour plan and 36-hour source windows', () => {
  const hour = 3600000;
  assert.equal(Date.parse(plan.expires_at), now + 24 * hour);
  const later = freezeWcdIdentityCompletionPlanV2({...input, observedAt: new Date(now + 18 * hour).toISOString()});
  const shortened = freezeWcdIdentityCompletionExecutionPlanV2(later, {sourceCommitSha, qualificationOnly: true});
  assert.equal(Date.parse(shortened.expires_at), Date.parse(source.source_run.finished_at) + 36 * hour);
  mock.timers.setTime(Date.parse(plan.expires_at));
  try {
    assert.throws(() => assertWcdIdentityCompletionExecutionPlanV2(plan), /EXECUTION_PLAN_EXPIRED/);
  } finally {
    mock.timers.setTime(now);
  }
});

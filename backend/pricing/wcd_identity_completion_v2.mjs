import assert from 'node:assert/strict';
import {WCD_COMPLETION_REGISTRY_V1 as R, WCD_COMPLETION_AUDIT_ID_V1,
  readWcdCompletionStateV1, assertWcdCompletionSchemaV1,
  assertWcdCompletionProtectedFactsV1} from './wcd_completion_v1.mjs';
import {classifyWcdIdentityQuoteScopeV2} from './wcd_identity_quote_scope_v2.mjs';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';

export const WCD_IDENTITY_COMPLETION_V2 = 'WCD_IDENTITY_COMPLETION_V2';
export const WCD_IDENTITY_COMPLETION_LOCAL_DATABASE_V2 = 'grookai_world_identity_completion_qualification_v3';
export const WCD_IDENTITY_COMPLETION_AUDIT_ID_V2 = '-' + BigInt('0x' + hash({version: WCD_IDENTITY_COMPLETION_V2, registry: R.fingerprint}).slice(0, 15));
const same = (a, b, reason) => assert.equal(hash(a), hash(b), reason);

export async function readWcdIdentityCompletionStateV2(client) {
  const state = await readWcdCompletionStateV1(client);
  state.original_v1_audit = state.audit;
  state.source_artifacts = (await client.query("select to_jsonb(t) row from public.tcgcsv_source_artifacts t where sync_run_id=$1::uuid and category_id=3 and group_id=2282 and artifact_kind in('products','prices') order by artifact_kind,id", [state.source_run.id])).rows.map(r => r.row);
  const groups = (await client.query('select to_jsonb(t) row from public.tcgcsv_source_groups t where category_id=3 and group_id=2282')).rows;
  assert.equal(groups.length, 1, 'WCD_V2_EXACT_SOURCE_GROUP_REQUIRED');
  state.source_group = groups[0].row;
  state.audit = (await client.query("select (to_jsonb(t)-'id')||jsonb_build_object('id',id::text) row from public.raw_imports t where id=$1::bigint", [WCD_IDENTITY_COMPLETION_AUDIT_ID_V2])).rows.map(r => r.row);
  return state;
}

function sourceFor(state) {
  return Object.fromEntries(['source_run', 'source_group', 'source_products', 'source_quotes', 'source_artifacts'].map(k => [k, state[k]]));
}

function encodeOriginal(bytes) {
  assert.ok(Buffer.isBuffer(bytes) && bytes.length > 0 && bytes.length < 5_000_000, 'WCD_V2_ORIGINAL_BYTES_REQUIRED');
  return bytes.toString('base64');
}

export function wcdIdentityCompletionOriginalBytesV2(plan) {
  const decode = name => {
    const value = plan.original_response_bytes_base64?.[name];
    assert.equal(typeof value, 'string', 'WCD_V2_FROZEN_ORIGINAL_BYTES_REQUIRED');
    assert.ok(value.length > 0 && value.length < 6_666_668, 'WCD_V2_FROZEN_ORIGINAL_BYTES_SIZE');
    const bytes = Buffer.from(value, 'base64');
    assert.equal(bytes.toString('base64'), value, 'WCD_V2_NONCANONICAL_ORIGINAL_ENCODING');
    return bytes;
  };
  return {productsBytes: decode('products'), pricesBytes: decode('prices')};
}

export function assertWcdIdentityCompletionFactsV2(state, originalResponses, {now = Date.now(), phase = 'before'} = {}) {
  assertWcdCompletionProtectedFactsV1(state, {phase});
  assert.ok(Array.isArray(state.original_v1_audit), 'WCD_V2_ORIGINAL_AUDIT_SCOPE_REQUIRED');
  assert.equal(state.original_v1_audit.length, 0, 'WCD_V2_ORIGINAL_V1_OUTCOME_ALREADY_PRESENT');
  return classifyWcdIdentityQuoteScopeV2({source: sourceFor(state), productsBytes: originalResponses.productsBytes, pricesBytes: originalResponses.pricesBytes, now});
}

export function freezeWcdIdentityCompletionPlanV2({schema, state, originalResponses, observedAt = new Date().toISOString()}) {
  assertWcdCompletionSchemaV1(schema);
  const quoteScope = assertWcdIdentityCompletionFactsV2(state, originalResponses, {now: Date.parse(observedAt)});
  assert.equal(state.audit.length, 0, 'WCD_V2_AUDIT_COLLISION');
  const audit = {id: WCD_IDENTITY_COMPLETION_AUDIT_ID_V2, source: WCD_IDENTITY_COMPLETION_V2, status: 'processed',
    notes: '1,920 existing World replica identity records and 1,617 exact reviewed parent links. Explicit original-source quote absence creates no price. No existing row, printing, review, image, owner or publication mutation.',
    payload: {version: WCD_IDENTITY_COMPLETION_V2, registry_fingerprint: R.fingerprint, facts_fingerprint: R.facts_fingerprint,
      source_fingerprint: quoteScope.source_facts_fingerprint, source_quote_scope_fingerprint: quoteScope.fingerprint,
      original_products_sha256: quoteScope.original_products_sha256, original_prices_sha256: quoteScope.original_prices_sha256,
      identity_only_quote_products: quoteScope.classifications.filter(c => c.identity_only_candidate).map(c => ({product_id: c.product_id, quote_state: c.quote_state})),
      protected_fingerprint: hash({parents: state.parents, printings: state.printings, reviews: state.reviews,
        pilot_identities: R.protected_pilot_identity_rows, pilot_mappings: R.protected_pilot_mapping_rows}),
      identity_inserts: 1920, parent_mapping_inserts: 1617, raw_inserts: 1, price_values_created: 0, existing_row_updates: 0}};
  const body = {version: WCD_IDENTITY_COMPLETION_V2, project_ref: R.project_ref, registry_fingerprint: R.fingerprint,
    observed_at: observedAt, schema, state_before: state, identities: R.identities, mappings: R.targets.map(t => t.mapping),
    original_response_bytes_base64: {products: encodeOriginal(originalResponses.productsBytes), prices: encodeOriginal(originalResponses.pricesBytes)},
    source_quote_scope: quoteScope, audit, original_v1_audit_id_protected: WCD_COMPLETION_AUDIT_ID_V1,
    expected: {identity_inserts: 1920, parent_mapping_inserts: 1617, raw_inserts: 1},
    local_execution_database: WCD_IDENTITY_COMPLETION_LOCAL_DATABASE_V2, production_execution_supported: false,
    pricing_publication_authorized: false, price_values_created: 0};
  return {...body, fingerprint: hash(body)};
}

export function assertWcdIdentityCompletionPlanV2(plan) {
  const {fingerprint, ...body} = plan;
  assert.equal(hash(body), fingerprint, 'WCD_V2_PLAN_CHANGED');
  same(plan, freezeWcdIdentityCompletionPlanV2({schema: plan.schema, state: plan.state_before,
    originalResponses: wcdIdentityCompletionOriginalBytesV2(plan), observedAt: plan.observed_at}), 'WCD_V2_PLAN_DERIVATION_CHANGED');
  return plan;
}

export function classifyWcdIdentityCompletionStateV2(plan, state, {now = Date.now()} = {}) {
  assertWcdIdentityCompletionPlanV2(plan);
  const phase = state.identities.length === 24 && state.parent_mappings.length === 24 ? 'before' : 'after';
  const quoteScope = assertWcdIdentityCompletionFactsV2(state, wcdIdentityCompletionOriginalBytesV2(plan), {now, phase});
  same(quoteScope, plan.source_quote_scope, 'WCD_V2_FROZEN_QUOTE_SCOPE_DRIFT');
  same(sourceFor(state), sourceFor(plan.state_before), 'WCD_V2_FROZEN_SOURCE_DRIFT');
  if (phase === 'before') {
    assert.equal(state.audit.length, 0, 'WCD_V2_EARLY_AUDIT');
    return 'before';
  }
  assert.equal(state.audit.length, 1, 'WCD_V2_EXACT_AUDIT_REQUIRED');
  same(Object.fromEntries(Object.keys(plan.audit).map(k => [k, state.audit[0][k]])), plan.audit, 'WCD_V2_AUDIT_READBACK_CHANGED');
  return 'exact';
}

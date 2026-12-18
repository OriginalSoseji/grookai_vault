import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {assertPriceLinkExecutionJournalV1} from './price_link_execution_journal_v1.mjs';
import {assertJapaneseHolofoilPriceLinkClientV1,readJapaneseHolofoilPriceLinkAdmissionV1,readJapaneseHolofoilPriceLinkAuthorityV1,
  assertJapaneseHolofoilPriceLinkRollbackV1,revalidateJapaneseHolofoilPriceLinkFilesV1} from './japanese_holofoil_price_link_execution_guard_v1.mjs';

export const VERSION = 'JAPANESE_EXISTING_REVIEW_HOLOFOIL_LINKS_V1';
export const PROJECT = 'ycdxbpibncqcchqiihfz';
export const QUALIFICATION_DATABASE = 'grookai_mapping_authority_japanese_holo150_525_v1_1';
export const QUALIFICATION_PORT = 60448;
const data = new URL('../../docs/catalog/japanese_existing_review_holofoil_links_v1/', import.meta.url);
const freeze = value => {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};
const same = (a, b, reason) => assert.equal(hash(a), hash(b), reason);
const projection = (row, expected) => Object.fromEntries(Object.keys(expected).map(k => [k, row?.[k]]));
const sorted = rows => [...rows].sort((a, b) => String(a.id).localeCompare(String(b.id)));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const queryRows = async (client, sql, args = []) => (await client.query(sql, args)).rows;
const jsonRows = async (client, sql, args = []) => (await queryRows(client, sql, args)).map(r => r.row);
export const REGISTRY = freeze(JSON.parse(gunzipSync(fs.readFileSync(new URL('physical_registry.json.gz', data)))));
const {fingerprint, ...registryBody} = REGISTRY;
assert.equal(fingerprint, '013f70ea71fe0ff9175204cfee062e09b2e93fd8be40ba625798fce1ebef4ac5');
assert.equal(hash(registryBody), fingerprint, 'Immutable physical registry changed');
assert.equal(REGISTRY.version, VERSION);
assert.equal(REGISTRY.project_ref, PROJECT);
assert.equal(REGISTRY.targets.length, 150);
export const PRODUCTS = Object.freeze(REGISTRY.targets.map(t => t.product_id));
export const PARENTS = Object.freeze(REGISTRY.targets.map(t => t.card_print_id));
export const PRINTINGS = Object.freeze(REGISTRY.targets.map(t => t.card_printing_id));
export const MAPPING_IDS = Object.freeze(REGISTRY.targets.map(t => t.mapping.id));
for (const scope of [PRODUCTS, PARENTS, PRINTINGS, MAPPING_IDS]) assert.equal(new Set(scope).size, 150);
export const RAW_ID = '-' + BigInt('0x' + hash({version: VERSION, registry: fingerprint}).slice(0, 15));
export const EXPECTED = freeze({printing_mapping_inserts: 150, raw_inserts: 1});
export const BOUNDARIES = freeze({existing_row_updates: 0, deletes: 0, canonical_writes: 0,
  parent_mapping_writes: 0, review_writes: 0, alias_writes: 0, owner_writes: 0,
  source_writes: 0, price_writes: 0, publication_writes: 0, schema_writes: 0, sequence_calls: 0});

// Capture actual definitions, including indirect effects. No DDL is executed here.
export async function readJapaneseHolofoilLinkSchemaV1(c) {
  const tables = {};
  for (const table of ['external_printing_mappings', 'raw_imports']) {
    const relation = 'public.' + table;
    tables[table] = {
      columns: await queryRows(c, `select ordinal_position,column_name,data_type,udt_schema,udt_name,is_nullable,column_default,is_identity,identity_generation,is_generated,generation_expression from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position`, [table]),
      constraints: await queryRows(c, `select conname name,contype type,condeferrable deferrable,condeferred deferred,convalidated validated,pg_get_constraintdef(oid,true) definition from pg_constraint where conrelid=$1::regclass order by conname`, [relation]),
      indexes: await queryRows(c, `select indexname name,indexdef definition from pg_indexes where schemaname='public' and tablename=$1 order by indexname`, [table]),
      security: await queryRows(c, `select pg_get_userbyid(relowner) owner,relrowsecurity rls,relforcerowsecurity force_rls,relacl::text acl from pg_class where oid=$1::regclass`, [relation]),
      policies: await queryRows(c, `select policyname,permissive,roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename=$1 order by policyname`, [table]),
      triggers: await queryRows(c, `select tgname name,pg_get_triggerdef(oid,true) definition from pg_trigger where tgrelid=$1::regclass and not tgisinternal order by tgname`, [relation]),
      rules: await queryRows(c, `select rulename name,definition from pg_rules where schemaname='public' and tablename=$1 order by rulename`, [table]),
      inbound: await queryRows(c, `select n.nspname schema,c.relname relation,k.conname name,pg_get_constraintdef(k.oid,true) definition from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where k.contype='f' and k.confrelid=$1::regclass order by n.nspname,c.relname,k.conname`, [relation])
    };
  }
  return {tables,
    ledger: await queryRows(c, 'select version from supabase_migrations.schema_migrations order by version'),
    views: await queryRows(c, `select relname name,pg_get_viewdef(oid,true) definition,reloptions options,pg_get_userbyid(relowner) owner,relacl::text acl from pg_class where oid=any($1::regclass[]) order by relname`, [['public.v_cross_tcg_market_targets_v2','public.v_cross_tcg_market_candidates_v2']]),
    functions: await queryRows(c, `select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.prosecdef security_definer,p.proconfig config,pg_get_userbyid(p.proowner) owner,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any($1::text[]) order by signature`, [['normalize_tcgplayer_market_subtype_v1','get_market_pricing_read_model_v1']])};
}

export function assertJapaneseHolofoilLinkSchemaV1(schema) {
  const reference = JSON.parse(fs.readFileSync(new URL('schema525.json', data)));
  const provenance = JSON.parse(fs.readFileSync(new URL('schema525_receipt.json', data)));
  assert.equal(hash(reference), provenance.schema_fingerprint);
  same(schema, reference, 'Unreviewed schema/security/reader change');
  assert.equal(schema.ledger.length, 525);
  for (const [table, spec] of Object.entries(schema.tables)) {
    assert.equal(spec.triggers.length, 0, `${table}: unexpected indirect trigger`);
    assert.equal(spec.rules.length, 0, `${table}: unexpected rule`);
    assert.ok(spec.columns.every(c => c.is_generated === 'NEVER' && c.is_identity === 'NO'));
    assert.equal(spec.security.length, 1);
    assert.equal(spec.security[0].owner, 'postgres');
    assert.equal(spec.security[0].force_rls, false);
  }
  same(schema.tables.external_printing_mappings.columns.map(c => c.column_name).sort(),
    ['id','card_printing_id','source','external_id','active','synced_at','meta'].sort(), 'Mapping write must supply all columns');
  return schema;
}

// Caller owns the read-only/serializable transaction; all scoped reads share it.
export async function readJapaneseHolofoilLinkStateV1(c) {
  const scoped = async (table, predicate, args) => jsonRows(c, `select to_jsonb(t) row from public.${table} t where ${predicate} order by id`, args);
  const state = {
    parents: await scoped('card_prints', 'id=any($1::uuid[])', [PARENTS]),
    identities: await scoped('card_print_identity', 'card_print_id=any($1::uuid[])', [PARENTS]),
    printings: await scoped('card_printings', 'card_print_id=any($1::uuid[])', [PARENTS]),
    reviews: await scoped('card_printing_truth_reviews', 'card_printing_id=any($1::uuid[])', [PRINTINGS]),
    evidence: await scoped('card_print_identity_source_evidence', 'id=any($1::uuid[])', [REGISTRY.targets.map(t => t.expected_evidence.id)]),
    aliases: await scoped('card_print_identity_aliases', 'legacy_card_print_id=any($1::uuid[]) or canonical_card_print_id=any($1::uuid[])', [PARENTS]),
    parent_mappings: await scoped('external_mappings', `source in ('tcgplayer','tcgplayer_market') and (card_print_id=any($1::uuid[]) or split_part(external_id,':',1)=any($2::text[]))`, [PARENTS, PRODUCTS.map(String)]),
    printing_mappings: await scoped('external_printing_mappings', `id=any($1::uuid[]) or card_printing_id=any($2::uuid[]) or (source in ('tcgplayer','tcgplayer_market') and split_part(external_id,':',1)=any($3::text[]))`, [MAPPING_IDS, PRINTINGS, PRODUCTS.map(String)]),
    raw: await jsonRows(c, `select (to_jsonb(t)-'id')||jsonb_build_object('id',id::text) row from public.raw_imports t where id=$1::bigint`, [RAW_ID])
  };
  const run = (await jsonRows(c, `select to_jsonb(t) row from public.tcgcsv_source_sync_runs t where status='completed' and sync_mode='current_full_sync' order by finished_at desc nulls last,created_at desc,id desc limit 1`))[0];
  const source = {run,
    categories: await jsonRows(c, 'select to_jsonb(t) row from public.tcgcsv_source_categories t where category_id=85'),
    groups: await jsonRows(c, 'select to_jsonb(t) row from public.tcgcsv_source_groups t where group_id=any($1::int[]) order by group_id', [[...new Set(REGISTRY.targets.map(t => t.group_id))]]),
    products: await jsonRows(c, 'select to_jsonb(t) row from public.tcgcsv_source_products t where product_id=any($1::int[]) order by product_id', [PRODUCTS]),
    quotes: await scoped('tcgcsv_source_price_daily_observations', 'product_id=any($1::int[]) and last_seen_run_id=$2::uuid and observed_on=$3::date', [PRODUCTS, run?.id, run?.observed_on]),
    original_quotes: await scoped('tcgcsv_source_price_daily_observations', 'id=any($1::uuid[])', [[...new Set(REGISTRY.targets.flatMap(t => t.original_observation_ids))]])
  };
  source.artifacts = await scoped('tcgcsv_source_artifacts', 'id=any($1::uuid[])', [[...new Set([...source.quotes,...source.original_quotes].map(q => q.source_artifact_id))]]);
  state.source = source;
  return state;
}

const byId = rows => new Map(rows.map(r => [r.id, r]));
const uniqueIndex = (rows, key) => {
  const map = new Map();
  for (const row of rows) { assert.ok(!map.has(row[key]), `Ambiguous ${key}`); map.set(row[key], row); }
  return map;
};
export function assertJapaneseHolofoilLinkFactsV1(state, {now = Date.now(), fresh = true} = {}) {
  assert.equal(state.parents.length, 150);
  assert.equal(state.evidence.length, 150);
  assert.equal(state.aliases.length, 0, 'Alias reconciliation is outside this programme');
  assert.equal(state.parent_mappings.length, 0, 'Existing global parent product link');
  const parents = byId(state.parents), printings = byId(state.printings), evidence = byId(state.evidence), reviews = byId(state.reviews);
  const source = state.source, run = source.run;
  assert.equal(run?.status, 'completed');
  assert.equal(run.sync_mode, 'current_full_sync');
  assert.equal(run.failed_count, 0);
  assert.ok(run.category_count >= 4 && run.product_count >= 40000 && run.price_row_count >= 5343);
  assert.match(run.artifact_hash, /^[a-f0-9]{64}$/);
  if (fresh) {
    const age = now - Date.parse(run.finished_at);
    assert.ok(Number.isFinite(age) && age >= 0 && age < 36 * 3600000, 'Source stale or future');
  }
  assert.equal(source.categories.length, 1);
  assert.equal(source.categories[0].category_id, 85);
  assert.equal(source.categories[0].source_active, true);
  const products = uniqueIndex(source.products, 'product_id'), quotes = uniqueIndex(source.quotes, 'product_id');
  const groups = uniqueIndex(source.groups, 'group_id'), artifacts = byId(source.artifacts), originals = byId(source.original_quotes);
  assert.equal(products.size, 150); assert.equal(quotes.size, 150);
  for (const target of REGISTRY.targets) {
    assert.equal(target.finish_key, 'holo');
    assert.equal(target.source_subtype, 'Holofoil');
    assert.equal(target.source_subtype_normalized, 'holofoil');
    const parent = parents.get(target.card_print_id), printing = printings.get(target.card_printing_id);
    const review = reviews.get(target.expected_review.id), proof = evidence.get(target.expected_evidence.id);
    for (const [actual, expected] of [[parent,target.expected_parent],[printing,target.expected_printing],
      [review,target.expected_review],[proof,target.expected_evidence]]) same(projection(actual, expected), expected, 'Frozen physical/review evidence changed');
    const identities = state.identities.filter(i => i.card_print_id === parent.id && i.is_active);
    assert.equal(identities.length, 1, 'Unique active physical identity required');
    same(projection(identities[0], target.expected_identity), target.expected_identity, 'Frozen master identity changed');
    assert.equal(printing.is_provisional, false);
    assert.equal(state.printings.filter(p => p.card_print_id === parent.id && p.finish_key === target.finish_key).length, 1);
    assert.ok(!state.reviews.some(r => r.card_printing_id === printing.id && r.active && ['hidden_pending_review','hidden_unsupported'].includes(r.public_visibility)), 'Hidden truth review');
    assert.ok(review.active && review.review_status === 'verified' && review.public_visibility === 'visible');
    const claim = review.evidence.source_claim;
    assert.equal(claim.product_id, target.product_id);
    assert.equal(claim.finish_key, target.finish_key);
    assert.equal(claim.product_name, target.source_name);
    same(claim.errors, []);
    assert.ok(review.expected_finish_keys.includes(target.finish_key));
    assert.ok(review.evidence.master_evidence_ids.includes(proof.id));
    assert.equal(review.evidence.master_identity_id, identities[0].id);
    assert.ok(identities[0].identity_payload.card_name_en_candidates.includes(target.source_name));
    assert.ok(identities[0].identity_payload.card_name_ja_candidates.includes(parent.name));
    const originalProducts = proof.evidence_payload.products.filter(p => p.product_id === target.product_id);
    assert.equal(originalProducts.length, 1);
    const original = originalProducts[0];
    assert.equal(hash(original.raw_payload), original.payload_hash);
    assert.equal(original.category_id, 85); assert.equal(original.group_id, target.group_id); assert.equal(original.name, target.source_name);
    for (const id of target.original_observation_ids) {
      const archived = proof.evidence_payload.observations.find(o => o.id === id), actual = originals.get(id);
      assert.ok(archived && actual, 'Original observation required');
      assert.equal(hash(archived.raw_payload), archived.payload_hash);
      same(actual.raw_payload, archived.raw_payload, 'Original source bytes changed');
      for (const q of [archived, actual]) {
        assert.equal(q.product_id, target.product_id); assert.equal(q.category_id, 85); assert.equal(q.group_id, target.group_id);
        assert.equal(q.subtype_name, target.source_subtype); assert.equal(q.subtype_name_normalized, target.source_subtype_normalized);
        assert.equal(hash(q.raw_payload), q.payload_hash);
      }
    }
    const product = products.get(target.product_id), group = groups.get(target.group_id), quote = quotes.get(target.product_id);
    assert.ok(product && group && quote);
    for (const row of [product, group]) {
      assert.equal(row.category_id, 85); assert.equal(row.source_active, true); assert.equal(row.catalog_metadata_status, 'current');
      assert.equal(hash(row.raw_payload), row.payload_hash);
    }
    assert.equal(product.group_id, target.group_id); assert.equal(product.name, target.source_name);
    same(product.extended_data.filter(x => x.name === 'Number').map(x => x.value), [target.source_number]);
    assert.equal(String(target.source_number).split('/')[0], parent.number);
    if (claim.printed_total) assert.equal(Number(String(target.source_number).split('/')[1]), Number(claim.printed_total));
    assert.equal(quote.product_id, target.product_id); assert.equal(quote.category_id, 85); assert.equal(quote.group_id, target.group_id);
    assert.equal(quote.subtype_name, target.source_subtype); assert.equal(quote.subtype_name_normalized, target.source_subtype_normalized);
    assert.equal(quote.currency, 'USD'); assert.equal(quote.observed_on, run.observed_on); assert.equal(quote.last_seen_run_id, run.id);
    assert.ok(quote.market_price !== null && Number.isFinite(Number(quote.market_price)) && Number(quote.market_price) > 0, 'Positive original Market required');
    assert.equal(Number(quote.market_price), Number(quote.raw_payload.marketPrice));
    assert.equal(quote.raw_payload.productId, target.product_id); assert.equal(quote.raw_payload.subTypeName, target.source_subtype);
    assert.equal(hash(quote.raw_payload), quote.payload_hash);
    for (const q of [quote, ...target.original_observation_ids.map(id => originals.get(id))]) {
      const artifact = artifacts.get(q.source_artifact_id);
      assert.ok(artifact, 'Original artifact receipt missing');
      assert.equal(artifact.http_status, 200); assert.equal(artifact.artifact_kind, 'prices');
      assert.equal(artifact.category_id, 85); assert.equal(artifact.group_id, target.group_id);
      assert.match(artifact.sha256, /^[a-f0-9]{64}$/); assert.ok(Number(artifact.byte_size) > 0);
      assert.equal(artifact.request_url, `https://tcgcsv.com/tcgplayer/85/${target.group_id}/prices`);
      if (q === quote) assert.equal(artifact.sync_run_id, run.id);
    }
  }
  return {targets: 150, positive_current_quotes: 150, current_source_run_id: run.id, physical_writes: 0};
}

export function japaneseHolofoilLinkCodeBindingV1() {
  const files = ['backend/pricing/japanese_existing_review_holofoil_links_v1.mjs',
    'backend/pricing/japanese_holofoil_price_link_execution_guard_v1.mjs',
    'backend/pricing/price_link_execution_journal_v1.mjs',
    'scripts/audits/japanese_existing_review_holofoil_links_execute_v1.mjs',
    'tests/contracts/japanese_holofoil_price_link_execution_guard_v1.test.mjs',
    'backend/catalog/printing_completeness_gate_v1.mjs',
    'scripts/audits/japanese_existing_review_holofoil_links_v1.mjs',
    'scripts/contracts/drift_audit_database_config_v1.mjs',
    'scripts/contracts/certs/supabase-prod-ca-2021.crt',
    'supabase/config.toml',
    'docs/contracts/JAPANESE_EXISTING_REVIEW_HOLOFOIL_LINKS_V1.md',
    'tests/contracts/japanese_existing_review_holofoil_links_v1.test.mjs',
    'tests/fixtures/japanese_existing_review_holofoil_150_public_v1.json.gz',
    'docs/catalog/japanese_existing_review_holofoil_links_v1/physical_registry.json.gz',
    'docs/catalog/japanese_existing_review_holofoil_links_v1/provenance.json',
    'docs/catalog/japanese_existing_review_holofoil_links_v1/schema525.json',
    'docs/catalog/japanese_existing_review_holofoil_links_v1/schema525_receipt.json'];
  const rows = files.map(file => ({file,sha256: digest(fs.readFileSync(new URL('../../' + file, import.meta.url)))}));
  return {files: rows, fingerprint: hash(rows)};
}
export const protectedJapaneseHolofoilLinkStateV1 = state => Object.fromEntries(Object.entries(state).filter(([key]) => !['printing_mappings','raw'].includes(key)));
const timestamp = value => {
  assert.match(value ?? '', /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|\+00(?::00)?)$/);
  assert.ok(Number.isFinite(Date.parse(value)));
  const match = /^(.*?)(?:\.(\d{1,6}))?(?:Z|\+00(?::00)?)$/.exec(value);
  return match[1] + '.' + (match[2] ?? '').padEnd(6, '0') + 'Z';
};
const mappingsNormalized = rows => sorted(rows.map(m => ({...m,synced_at: timestamp(m.synced_at)})));
export function freezeJapaneseHolofoilLinkPlanV1({schema, state, observedAt}) {
  assertJapaneseHolofoilLinkSchemaV1(schema);
  assertJapaneseHolofoilLinkFactsV1(state, {now: Date.parse(observedAt)});
  assert.equal(state.printing_mappings.length, 0, 'Existing active/inactive product/child/UUID conflict');
  assert.equal(state.raw.length, 0, 'Audit ID collision');
  const sourceFingerprint = hash(state.source), code = japaneseHolofoilLinkCodeBindingV1();
  const mappings = mappingsNormalized(REGISTRY.targets.map(t => ({...t.mapping,synced_at: timestamp(observedAt),meta: {
    ...t.mapping.meta, registry_fingerprint: fingerprint, raw_import_id: RAW_ID,
    source_sync_run_id: state.source.run.id, current_source_evidence_fingerprint: sourceFingerprint
  }})));
  const raw = {id: RAW_ID,source: VERSION,status: 'processed',
    notes: '150 exact provider links to existing verified Japanese printings; no physical, owner, source, price or publication change.',
    payload: {version: VERSION,registry_fingerprint: fingerprint,schema_fingerprint: hash(schema),
      code_fingerprint: code.fingerprint,source_fingerprint: sourceFingerprint,mappings,expected: EXPECTED,boundaries: BOUNDARIES}};
  const body = {version: VERSION,project_ref: PROJECT,observed_at: timestamp(observedAt),schema,state_before: state,
    mappings,raw,code_fingerprint: code.fingerprint,expected: EXPECTED,boundaries: BOUNDARIES};
  return {...body,fingerprint: hash(body)};
}
export function assertJapaneseHolofoilLinkPlanV1(plan) {
  const {fingerprint: supplied, ...body} = plan;
  assert.equal(hash(body), supplied, 'Plan bytes changed');
  same(plan, freezeJapaneseHolofoilLinkPlanV1({schema: plan.schema,state: plan.state_before,observedAt: plan.observed_at}), 'Plan producer or effects changed');
  return plan;
}
export function classifyJapaneseHolofoilLinkStateV1(plan, state) {
  assertJapaneseHolofoilLinkFactsV1(state, {fresh: false});
  if (!state.printing_mappings.length && !state.raw.length) return 'before';
  same(mappingsNormalized(state.printing_mappings), plan.mappings, 'Partial/inactive/foreign mapping result');
  assert.equal(state.raw.length, 1, 'Missing/colliding audit');
  same(projection(state.raw[0], plan.raw), plan.raw, 'Audit content differs');
  return 'exact';
}

// Readback can resolve an old plan even if code or the provider generation has
// changed. It cannot create a plan or authorize writes with an old producer.
export function assertJapaneseHolofoilLinkOutcomePlanV1(plan) {
  const {fingerprint: supplied,...body}=plan;
  assert.equal(hash(body),supplied,'Frozen outcome plan changed');
  assert.equal(plan.version,VERSION);assert.equal(plan.project_ref,PROJECT);
  same(plan.expected,EXPECTED);same(plan.boundaries,BOUNDARIES);
  assert.equal(plan.raw.id,RAW_ID);assert.equal(plan.raw.source,VERSION);assert.equal(plan.raw.status,'processed');
  assert.equal(plan.raw.payload.registry_fingerprint,REGISTRY.fingerprint);
  assert.equal(plan.raw.payload.code_fingerprint,plan.code_fingerprint);
  same(plan.raw.payload.mappings,plan.mappings);assert.equal(plan.mappings.length,150);
  const mappings=new Map(plan.mappings.map(m=>[m.id,m]));assert.equal(mappings.size,150);
  for(const target of REGISTRY.targets){
    const mapping=mappings.get(target.mapping.id);assert.ok(mapping);
    for(const field of ['id','card_printing_id','source','external_id','active'])assert.equal(mapping[field],target.mapping[field]);
    same(projection(mapping.meta,target.mapping.meta),target.mapping.meta,'Physical mapping metadata changed');
    assert.equal(mapping.meta.registry_fingerprint,REGISTRY.fingerprint);assert.equal(mapping.meta.raw_import_id,RAW_ID);
  }
  return plan;
}

export async function readJapaneseHolofoilLinkOutcomeV1(c,plan,{primaryClient=null}={}) {
  assertJapaneseHolofoilLinkOutcomePlanV1(plan);
  if(primaryClient){assert.notEqual(c,primaryClient);assert.ok(c.processID&&primaryClient.processID&&c.processID!==primaryClient.processID,'Separate database session required');}
  await c.query('begin isolation level repeatable read read only');
  try {
    await c.query("set local timezone='UTC'");
    const state={printing_mappings:await jsonRows(c,`select to_jsonb(t) row from public.external_printing_mappings t
      where id=any($1::uuid[]) or card_printing_id=any($2::uuid[]) or(source in('tcgplayer','tcgplayer_market') and split_part(external_id,':',1)=any($3::text[])) order by id`,[MAPPING_IDS,PRINTINGS,PRODUCTS.map(String)]),
      raw:await jsonRows(c,`select(to_jsonb(t)-'id')||jsonb_build_object('id',id::text) row from public.raw_imports t where id=$1::bigint`,[RAW_ID])};
    let result='before';
    if(state.printing_mappings.length||state.raw.length){
      same(mappingsNormalized(state.printing_mappings),plan.mappings,'Partial/inactive/conflicting durable mapping result');
      assert.equal(state.raw.length,1,'Missing/colliding audit');same(projection(state.raw[0],plan.raw),plan.raw,'Durable audit changed');result='exact';
    }
    return {state:result,separate_connection:!!primaryClient,printing_mapping_rows:state.printing_mappings.length,
      audit_rows:state.raw.length,state_fingerprint:hash(state),source_freshness_required:false};
  } finally {assert.equal((await c.query('rollback')).command,'ROLLBACK');}
}

export async function executeJapaneseHolofoilLinksV1(options) {
  assert.ok(options,'japanese_holo150_production_execution_unqualified');
  return transaction(options,false);
}
export const qualifyJapaneseHolofoilLinksV1=options=>transaction(options,true);

async function transaction(options,local) {
  const {client:c,plan,mode,fault=null,journal,independentClient}=options;
  assert.ok(['preflight','rollback','apply','readback'].includes(mode));
  assert.ok(local||mode!=='preflight','Use the separate read-only preflight CLI');
  assert.ok(fault === null || (local&&['duplicate_raw_after_insert','protected_printing_change'].includes(fault)),'Faults are local-only');
  const write = ['rollback','apply'].includes(mode), locks = [];
  let admission,approval;const bound=[];
  if(local){
    const p=c.connectionParameters;
    assert.equal(p.host,'127.0.0.1');assert.equal(Number(p.port),QUALIFICATION_PORT);
    assert.equal(p.database,QUALIFICATION_DATABASE);assert.equal(p.user,'postgres');
    assert.equal((await c.query('select current_database() name')).rows[0].name,QUALIFICATION_DATABASE);
  }else{
    assertPriceLinkExecutionJournalV1(journal);assertJapaneseHolofoilPriceLinkClientV1(c);
    if(write){
      assert.equal(process.env.GROOKAI_PREFLIGHT_ACK,'1','Scoped GROOKAI_PREFLIGHT_ACK=1 required');
      assertJapaneseHolofoilLinkPlanV1(plan);const codeFingerprint=japaneseHolofoilLinkCodeBindingV1().fingerprint;
      admission=readJapaneseHolofoilPriceLinkAdmissionV1(options.admissionFile,{plan,codeFingerprint});
      approval=readJapaneseHolofoilPriceLinkAuthorityV1(options.authorityFile,{plan,mode,codeFingerprint});
      bound.push(...admission.bound_files,...approval.bound_files);
      assert.ok(options.planFile,'Frozen plan file required');
      const planBytes=fs.readFileSync(options.planFile);
      same(JSON.parse(gunzipSync(planBytes)),plan,'Execution plan file differs');
      bound.push({file:options.planFile,sha256:digest(planBytes)});
      assert.ok(independentClient,'Independent readback connection required');assertJapaneseHolofoilPriceLinkClientV1(independentClient);
      assert.notEqual(independentClient,c);assert.ok(independentClient.processID!==c.processID);
      assert.equal((await independentClient.query('show default_transaction_read_only')).rows[0].default_transaction_read_only,'on');
      if(mode==='apply'){
        const bytes=fs.readFileSync(options.rollbackReceiptFile);bound.push({file:options.rollbackReceiptFile,sha256:digest(bytes)});
        assertJapaneseHolofoilPriceLinkRollbackV1(JSON.parse(bytes),{plan,codeFingerprint,authorityFingerprint:approval.authority.fingerprint});
      }
    }
  }
  if(mode==='readback'){
    const readback=await readJapaneseHolofoilLinkOutcomeV1(c,plan);
    return {version:VERSION,project_ref:PROJECT,environment:local?'local_qualification':'production',mode,before:readback.state,
      plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_fingerprint,finished_at:new Date().toISOString(),
      independent_readback:readback,writes:{printing_mapping_inserts:0,raw_inserts:0},committed:false,commit_uncertain:false};
  }
  assertJapaneseHolofoilLinkPlanV1(plan);
  const record=(event,data)=>journal?.append(event,data);
  const revalidate=()=>{
    if(local)return;
    revalidateJapaneseHolofoilPriceLinkFilesV1(bound);
    const codeFingerprint=japaneseHolofoilLinkCodeBindingV1().fingerprint;assert.equal(codeFingerprint,plan.code_fingerprint);
    readJapaneseHolofoilPriceLinkAdmissionV1(options.admissionFile,{plan,codeFingerprint});
    readJapaneseHolofoilPriceLinkAuthorityV1(options.authorityFile,{plan,mode,codeFingerprint});
    if(mode==='apply')assertJapaneseHolofoilPriceLinkRollbackV1(JSON.parse(fs.readFileSync(options.rollbackReceiptFile)),{
      plan,codeFingerprint,authorityFingerprint:approval.authority.fingerprint});
  };
  const proof = {version: VERSION,project_ref:PROJECT,environment: local?'local_qualification':'production',mode,plan_fingerprint: plan.fingerprint,
    code_fingerprint: plan.code_fingerprint,writes: {printing_mapping_inserts: 0,raw_inserts: 0},
    committed: false,commit_attempted: false,commit_uncertain: false,rollback_proven: false};
  if(approval)proof.authority_fingerprint=approval.authority.fingerprint;
  let begun = false;
  try {
    if (write) for (const name of ['grookai:tcgcsv:current:v1','tcgplayer_market_publication_v1']) {
      assert.equal((await queryRows(c, 'select pg_try_advisory_lock(hashtext($1)) acquired', [name]))[0].acquired, true, 'Source/publication writer active');
      locks.push(name);
    }
    await c.query('begin isolation level serializable' + (write ? '' : ' read only')); begun = true;
    await c.query("set local timezone='UTC'");
    await c.query("set local statement_timeout='45s'"); await c.query("set local lock_timeout='5s'");
    if(!local){
      const maturity=(await queryRows(c,`select (select count(*)::int from public.card_prints) cards,
        (select count(*)::int from public.sets) sets,(select count(*)::int from public.card_print_traits) traits`))[0];
      assert.ok(maturity.cards>=40000&&maturity.sets>=150&&maturity.traits>=5000,'Canonical maturity check failed');
      proof.maturity=maturity;
    }
    same(await readJapaneseHolofoilLinkSchemaV1(c), plan.schema, 'Schema changed');
    const before = await readJapaneseHolofoilLinkStateV1(c);
    assertJapaneseHolofoilLinkFactsV1(before, {fresh: mode !== 'readback'});
    if (mode !== 'readback') same(before.source, plan.state_before.source, 'Current source changed; prepare a new plan');
    same(protectedJapaneseHolofoilLinkStateV1(before), protectedJapaneseHolofoilLinkStateV1(plan.state_before), 'Protected state changed since plan');
    proof.before = classifyJapaneseHolofoilLinkStateV1(plan, before); proof.before_state_fingerprint = hash(before);
    if (mode === 'readback') assert.equal(proof.before, 'exact');
    if (write && proof.before === 'before') {
      revalidate();record('write_intent',{plan_fingerprint:plan.fingerprint,expected:EXPECTED});
      await c.query('select id from public.card_printings where id=any($1::uuid[]) order by id for key share', [PRINTINGS]);
      const raw = plan.raw;
      const insertRaw = () => c.query('insert into public.raw_imports(id,source,status,notes,payload) values($1::bigint,$2,$3,$4,$5::jsonb)', [raw.id,raw.source,raw.status,raw.notes,JSON.stringify(raw.payload)]);
      proof.writes.raw_inserts = (await insertRaw()).rowCount;
      proof.writes.printing_mapping_inserts = (await c.query('insert into public.external_printing_mappings(id,card_printing_id,source,external_id,active,synced_at,meta) select id,card_printing_id,source,external_id,active,synced_at,meta from jsonb_populate_recordset(null::public.external_printing_mappings,$1::jsonb)', [JSON.stringify(plan.mappings)])).rowCount;
      same(proof.writes, EXPECTED, 'Exact 150+1 inserts required');
      if (fault === 'duplicate_raw_after_insert') await insertRaw();
      if (fault === 'protected_printing_change') await c.query("update public.card_printings set image_note=coalesce(image_note,'')||' LOCAL_FAULT' where id=$1::uuid", [PRINTINGS[0]]);
      const after = await readJapaneseHolofoilLinkStateV1(c);
      assert.equal(classifyJapaneseHolofoilLinkStateV1(plan, after), 'exact');
      same(protectedJapaneseHolofoilLinkStateV1(after), protectedJapaneseHolofoilLinkStateV1(before), 'Protected physical/source state changed');
      proof.exact_readback = true;
    }
    assert.equal(japaneseHolofoilLinkCodeBindingV1().fingerprint, plan.code_fingerprint, 'Producer changed');
    same(await readJapaneseHolofoilLinkSchemaV1(c), plan.schema, 'Precommit schema changed');
    revalidate();
    if (mode === 'apply') {
      record('commit_intent',{writes:proof.writes,plan_fingerprint:plan.fingerprint});
      proof.commit_attempted = true;
      const result = await c.query('commit');
      assert.equal(result.command, 'COMMIT', 'Commit acknowledgement missing');
      proof.committed = true; begun = false;
      record('commit_acknowledged',{plan_fingerprint:plan.fingerprint,writes:proof.writes});
      if(!local){proof.independent_readback=await readJapaneseHolofoilLinkOutcomeV1(independentClient,plan,{primaryClient:c});assert.equal(proof.independent_readback.state,'exact');}
    } else {
      const result = await c.query('rollback'); assert.equal(result.command, 'ROLLBACK'); begun = false;
      if (mode === 'rollback') {
        await c.query('begin isolation level repeatable read read only'); begun = true;
        await c.query("set local timezone='UTC'");
        const restored = await readJapaneseHolofoilLinkStateV1(c);
        same(restored, before, 'Rollback did not restore scoped state');
        proof.rollback_state_fingerprint = hash(restored); proof.rollback_proven = true;
        await c.query('rollback'); begun = false;
        if(!local){proof.independent_readback=await readJapaneseHolofoilLinkOutcomeV1(independentClient,plan,{primaryClient:c});assert.equal(proof.independent_readback.state,'before');}
      }
    }
    proof.finished_at = new Date().toISOString();
    return proof;
  } catch (error) {
    if (proof.commit_attempted && !proof.committed) {
      proof.committed = null; proof.commit_uncertain = true;
      // A lost COMMIT response must never be relabelled as a proven rollback.
    } else if (begun) {
      try { assert.equal((await c.query('rollback')).command, 'ROLLBACK'); proof.rollback_proven = true; }
      catch { proof.rollback_uncertain = true; }
    }
    error.execution = proof;
    throw error;
  } finally {
    for (const name of locks.reverse()) await c.query('select pg_advisory_unlock(hashtext($1))', [name]).catch(() => {});
  }
}

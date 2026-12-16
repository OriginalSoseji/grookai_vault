import fs from 'node:fs';import test from 'node:test';import assert from 'node:assert/strict';import {gunzipSync} from 'node:zlib';import {createHash} from 'node:crypto';
import {SHADOWLESS_COMPLETION_REGISTRY_V1 as R,proposeShadowlessCompletionRowsV1,shadowlessCompletionProductV1,
  assertShadowlessSourcePairV1,freezeShadowlessCompletionCandidateV1} from '../../backend/pricing/shadowless_completion_v1.mjs';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
const bytes=fs.readFileSync(new URL('../../docs/catalog/shadowless_completion_v1/reference_state.json.gz',import.meta.url));
assert.equal(createHash('sha256').update(bytes).digest('hex'),'87360bb74d7b7d0b11fb2b1e43e81d08c89da11066ed5380a585e929935bd1f6');
const fixture=JSON.parse(gunzipSync(bytes)),state=()=>structuredClone(fixture.state),options={observedAt:fixture.observed_at};
test('actual retained read-only state yields100 identity/link candidates without admitting production',()=>{
  const s=state(),before=JSON.stringify(s),p=freezeShadowlessCompletionCandidateV1(s,options);
  assert.equal(p.identities.length,100);assert.equal(p.mappings.length,100);assert.equal(p.selected_quote_ids.length,100);
  assert.equal(p.execution_authorized,false);assert.equal(p.production_execution_supported,false);assert.equal(p.current_product_policy_admission,false);
  assert.equal(JSON.stringify(s),before);assert.equal(p.expected.new_parents,0);assert.equal(p.expected.new_printings,0);assert.equal(p.expected.prices,0);
});
test('Pikachu cheek/first-edition/ghost identities never enter the100-target scope',()=>{
  for(const id of [107055,147229])assert.equal(shadowlessCompletionProductV1(id),null);
  assert.ok(R.targets.every(t=>t.printed_number!=='58'&&t.printed_identity_modifier==='print_run:shadowless'));
});
test('all99 retained opposite-edition prices remain unusable for these targets',()=>{
  const s=state();let refused=0;
  for(const p of s.source_products){const wrong=s.source_quotes.find(q=>q.product_id===p.product_id&&/^1st Edition/.test(q.subtype_name));if(!wrong)continue;
    assert.throws(()=>assertShadowlessSourcePairV1(p,wrong,s.source_run,s.source_artifacts.find(a=>a.id===wrong.source_artifact_id),{now:Date.parse(fixture.observed_at)}),/OTHER_EDITION_QUOTE_REFUSED/);refused++;
  }assert.equal(refused,99);
});
test('changed existing parent, printing and active review facts refuse preparation',()=>{
  for(const mutate of [s=>{s.parents[0].printed_identity_modifier='edition:first_edition;print_run:shadowless';},s=>{s.printings[0].is_provisional=true;},s=>{s.reviews[0].public_visibility='hidden_pending_review';}]){const s=state();mutate(s);assert.throws(()=>freezeShadowlessCompletionCandidateV1(s,options),/SHADOWLESS_(EXISTING|PHYSICAL)/);}
});
test('original product/quote bytes, exact amount and current source lineage fail closed',()=>{
  for(const mutate of [
    s=>{s.source_products[0].raw_payload.name='changed';},
    s=>{const t=R.targets[0],q=s.source_quotes.find(q=>q.product_id===t.product_id&&q.subtype_name===t.source_subtype);q.market_price+=1;},
    s=>{s.source_products[0].last_seen_run_id='00000000-0000-4000-8000-000000000000';},
    s=>{s.source_artifacts=[];},
  ]){const s=state();mutate(s);assert.throws(()=>freezeShadowlessCompletionCandidateV1(s,options));}
});
test('null quotes remain unavailable even when an attacker recomputes a row hash',()=>{
  const s=state(),t=R.targets[0],q=s.source_quotes.find(q=>q.product_id===t.product_id&&q.subtype_name===t.source_subtype);q.market_price=null;q.raw_payload.marketPrice=null;q.payload_hash=hash(q.raw_payload);
  assert.throws(()=>freezeShadowlessCompletionCandidateV1(s,options));
});
test('actual native hashes and all current collision dimensions remain required',()=>{
  for(const field of ['identities','identity_uuid_collisions','global_identity_hash_matches','mapping_id_collisions','active_source_mappings','active_printing_mappings','identity_aliases']){const s=state();s[field]=[{id:'a real conflicting row cannot be ignored'}];assert.throws(()=>freezeShadowlessCompletionCandidateV1(s,options),/CURRENT_CONFLICT/);}
  const s=state();s.native_parent_projections[0].projection.identity_key_hash='0'.repeat(64);assert.throws(()=>freezeShadowlessCompletionCandidateV1(s,options),/NATIVE_IDENTITY_PROJECTION_CHANGED/);
});
test('the original36-hour market freshness limit is unchanged',()=>{
  const s=state(),finished=Date.parse(s.source_run.finished_at);
  for(const time of [finished-1,finished+36*3600000])assert.throws(()=>freezeShadowlessCompletionCandidateV1(s,{observedAt:new Date(time).toISOString()}),/SOURCE_STALE_OR_FUTURE/);
});
test('draft identifiers are stable, retain100 actual parent/printing targets and preserve subtypes',()=>{
  const a=proposeShadowlessCompletionRowsV1(),b=proposeShadowlessCompletionRowsV1();assert.deepEqual(a,b);
  assert.equal(new Set(a.identities.map(i=>i.id)).size,100);assert.equal(new Set(a.mappings.map(m=>m.id)).size,100);
  for(const t of R.targets){const m=a.mappings.find(m=>m.external_id===String(t.product_id));assert.equal(m.card_print_id,t.parent_id);assert.equal(m.meta.approved_printing_id,t.printing_id);assert.equal(m.meta.approved_source_subtype,t.source_subtype);assert.equal(m.meta.pricing_publication_authorized,false);}
});

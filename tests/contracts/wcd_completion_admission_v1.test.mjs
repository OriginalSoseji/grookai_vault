import test from'node:test';import assert from'node:assert/strict';
import{WCD_COMPLETION_REGISTRY_V1 as R}from'../../backend/pricing/wcd_completion_v1.mjs';
import{evaluateTcgplayerMarketQualificationWcdCompletionV1 as evaluate,resolveWcdCompletionPublicationV1 as resolve}from'../../backend/pricing/tcgplayer_market_publication_policy_wcd_completion_v1.mjs';
import{evaluateTcgplayerMarketQualificationV3_5 as prior}from'../../backend/pricing/tcgplayer_market_publication_policy_v3_5.mjs';
import{worldCandidate,worldNow}from'../fixtures/wcd_completion_case_builder_v1.mjs';
test('all1617 current unmapped products remain ineligible',()=>{for(const t of R.targets){const row=worldCandidate(t),r=evaluate(row,{now:worldNow});assert.equal(resolve(row),null);assert.equal(r.eligible,false);}});
test('explicitly simulated exact committed identities/mappings/assignments qualify1617 without source or amount rewriting',()=>{for(const t of R.targets){const row=worldCandidate(t,{committed:true}),before=JSON.stringify(row),r=evaluate(row,{now:worldNow});assert.ok(resolve(row),String(t.product_id));assert.equal(r.eligible,true,JSON.stringify({id:t.product_id,reasons:r.reason_codes}));assert.deepEqual(r.reason_codes,[]);assert.equal(JSON.stringify(row),before);}});
const mutations={
 'registry corruption':r=>r.wcd_completion_registry_fingerprint='wrong',
 'different source product label':r=>r.source_product_name+=' Gold Signature',
 'different source group':r=>r.group_id=1,
 'different category':r=>r.category_id=85,
 'changed source number':r=>r.source_product_extended_data.push({name:'Number',value:'WRONG'}),
 'warehouse-only lowercase duplicate Number':r=>r.wcd_source_product_facts.extended_data.push({name:'number',value:'WRONG'}),
 'warehouse-only altered CardType':r=>r.wcd_source_product_facts.extended_data.push({name:'CardType',value:'Booster Box'}),
 'parent fact drift':r=>r.wcd_parent_facts.name='WRONG',
 'different year/deck':r=>r.wcd_parent_facts.set_code='wcd2025-wrong',
 'new stamp/physical identity':r=>r.wcd_parent_facts.variant_key='gold_signature',
 'missing identity':r=>r.wcd_identity_facts=[],
 'unreviewed identity alias':r=>r.wcd_has_identity_alias=true,
 'missing alias observation':r=>delete r.wcd_has_identity_alias,
 'inactive identity':r=>r.wcd_identity_facts[0].is_active=false,
 'multiple active identities':r=>r.wcd_identity_facts.push(r.wcd_identity_facts[0]),
 'ambiguous identity domain':r=>r.identity_domain_count=2,
 'wrong projected identity domain':r=>r.identity_domain='pokemon_jp_standard',
 'identity key drift':r=>r.wcd_identity_facts[0].identity_key_hash='0'.repeat(64),
 'missing mapping':r=>r.source_mapping_count=0,
 'wrong mapping ID':r=>r.source_mapping_id='1',
 'different mapping metadata':r=>r.source_mapping_meta.extra=true,
 'multiple parent mappings':r=>r.card_print_mapping_count=2,
 'ambiguous child':r=>r.card_printing_mapping_count=2,
 'ordinary source child':r=>r.wcd_printing_facts.card_print_id='wrong',
 'provisional printing':r=>r.wcd_printing_facts.is_provisional=true,
 'hidden review':r=>r.wcd_truth_reviews[0].public_visibility='hidden_pending_review',
 'second review':r=>r.wcd_truth_reviews.push(r.wcd_truth_reviews[0]),
 'missing assignment':r=>r.variant_assignment_id=null,
 'assignment linked to another quote':r=>r.wcd_assignment_facts.source_row_id='wrong',
 'wrong assigned finish':r=>r.wcd_assignment_facts.assigned_finish_key='holo',
 'unreviewed assignment result':r=>r.wcd_assignment_facts.variant_assignment_status='single_child_inferred',
 'other authority':r=>r.cross_tcg_source_mapping_id=1,
 'raw quote corruption':r=>r.wcd_source_quote_facts.raw_payload.marketPrice+=1,
 'wrong Market amount':r=>r.market_price+=1,
 'null Market with supporting price':r=>{r.market_price=null;r.mid_price=1000;},
 'nonpositive Market':r=>r.market_price=0,
 'wrong raw source hash':r=>r.source_row_hash='0'.repeat(64),
 'failed source':r=>r.wcd_source_run_facts.failed_count=1,
 'incomplete source':r=>r.wcd_source_run_facts.status='running',
 'old product generation':r=>r.wcd_source_product_facts.last_seen_run_id='wrong',
 'old observation generation':r=>r.wcd_source_quote_facts.last_seen_run_id='wrong',
 'missing group':r=>r.wcd_source_group_facts=null,
 'stale group generation':r=>r.wcd_source_group_facts.last_seen_run_id='wrong',
 'wrong artifact generation':r=>r.wcd_source_artifact_facts.sync_run_id='wrong',
 'wrong artifact URL':r=>r.wcd_source_artifact_facts.request_url='https://example.invalid',
 'failed artifact':r=>r.wcd_source_artifact_facts.http_status=503,
 'duplicate quote':r=>r.duplicate_product_row_count=2,
 'unsupported currency':r=>r.currency='EUR',
};
for(const[name,mutate]of Object.entries(mutations))test('withholds '+name,()=>{const row=worldCandidate(R.targets[0],{committed:true});mutate(row);assert.equal(evaluate(row,{now:worldNow}).eligible,false);});
test('freshness limits cannot be widened by options',()=>{const row=worldCandidate(R.targets[0],{committed:true});const now=new Date(Date.parse(row.source_sync_finished_at)+73*3600000);const r=evaluate(row,{now,freshnessHours:1000,suppressionHours:2000});assert.equal(r.eligible,false);assert.ok(r.reason_codes.includes('source_suppressed_stale'));});
test('unregistered numberless products retain predecessor result',()=>{const row={source_product_id:1,source_group_name:'World Championship Decks'};assert.deepEqual(evaluate(row,{now:worldNow}),prior(row,{now:worldNow}));});

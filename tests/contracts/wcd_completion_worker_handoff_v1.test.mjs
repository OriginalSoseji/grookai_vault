import test from 'node:test';
import assert from 'node:assert/strict';
import {WCD_COMPLETION_REGISTRY_V1 as R} from '../../backend/pricing/wcd_completion_v1.mjs';
import {candidateRows,buildCandidate,buildDecision,evaluateCandidate as evaluate} from '../../scripts/workers/tcgplayer_market_publication_worker_v1.mjs';
import {worldCandidate,worldNow} from '../fixtures/wcd_completion_case_builder_v1.mjs';
import {hydrateWcdCompletionCandidateV1 as hydrate} from '../../backend/pricing/wcd_completion_candidate_evidence_v1.mjs';
const runId='00000000-0000-4000-8000-000000000099',run={id:runId,run_key:'LOCAL_WORLD_HANDOFF_FIXTURE'};
test('real worker preserves all1617 actual unmapped products as ineligible',()=>{
 for(const t of R.targets){const row=worldCandidate(t),before=structuredClone(row),candidate=buildCandidate(row,runId);assert.equal(evaluate(candidate.candidate_payload,{now:worldNow}).eligible,false);assert.deepEqual(row,before);}
});
test('real worker stages and decides explicit local completed fixtures without losing source amounts or physical identity',()=>{
 for(const t of R.targets){const row=worldCandidate(t,{committed:true}),before=structuredClone(row),candidate=JSON.parse(JSON.stringify({...buildCandidate(row,runId),id:runId})),evaluation=evaluate(candidate.candidate_payload,{now:worldNow}),decision=JSON.parse(JSON.stringify(buildDecision(candidate,evaluation,run,runId,worldNow.toISOString())));
  assert.equal(decision.eligible,true,String(t.product_id));assert.equal(decision.code_version,'TCGPLAYER_MARKET_PUBLICATION_WORKER_V1_35');assert.equal(decision.policy_version,'TCGPLAYER_MARKET_PUBLICATION_POLICY_WCD_COMPLETION_V1');assert.equal(decision.card_printing_id,t.expected_printing.id);assert.equal(decision.market_price,row.market_price);assert.equal(decision.source_subtype_name,'Normal');assert.equal(decision.source_row_hash,row.source_row_hash);assert.equal(decision.source_artifact_hash,row.source_artifact_hash);assert.equal(decision.evidence.wcd_completion_authority.identity_id,t.expected_identity.id);assert.deepEqual(row,before);
 }
});
test('both worker query paths request observed identity, review, alias, assignment and source facts',async()=>{
 const target=R.targets[0],row=worldCandidate(target,{committed:true}),queries=[];
 row.wcd_source_observed_on=row.source_observed_on;
 row.source_observed_on=new Date(row.source_observed_on+'T07:00:00.000Z');
 const client={async query(sql,args){queries.push(sql);return{rows:[row],rowCount:1};}};
 const sourceRun={id:row.source_sync_run_id,observed_on:row.source_observed_on};
 const definition={printings:[{source_product_id:row.source_product_id,card_printing_id:row.card_printing_id,source_subtype_name:'Normal',card_print_id:row.card_print_id,gv_id:row.gv_id,printing_gv_id:row.printing_gv_id,expected_finish:'normal'}]};
 const canary=await candidateRows(client,{limit:1,canaryDefinition:definition,sourceRun});
 const pagedClient={async query(sql,args){if(sql.includes('observation_count'))return{rows:[{observation_count:1,product_ids:[row.source_product_id]}]};queries.push(sql);return{rows:[row],rowCount:1};}};
 const paged=await candidateRows(pagedClient,{limit:null,canaryDefinition:null,sourceRun});assert.equal(queries.length,2);
 for(const rows of [canary,paged]){assert.equal(rows[0].source_observed_on,row.wcd_source_observed_on);assert.equal(evaluate(JSON.parse(JSON.stringify(buildCandidate(rows[0],runId))).candidate_payload,{now:worldNow}).eligible,true);}
 assert.ok(row.source_observed_on instanceof Date);
 for(const sql of queries)for(const field of ['wcd_identity_facts','wcd_truth_reviews','wcd_has_identity_alias','wcd_assignment_facts','wcd_source_quote_facts'])assert.ok(sql.includes(field),field);
 for(const sql of queries)assert.ok(sql.includes('candidate.source_observed_on::text as wcd_source_observed_on'));
});

test('calendar-date hydration is bounded to registered World rows and does not relax quote-date correspondence',()=>{
 const row=worldCandidate(R.targets[0],{committed:true});row.wcd_source_observed_on=row.source_observed_on;
 for(const value of [new Date(row.source_observed_on+'T00:00:00Z'),new Date(row.source_observed_on+'T07:00:00Z'),new Date('2026-12-12T15:00:00Z')]){const actual=hydrate({...row,source_observed_on:value});assert.equal(actual.source_observed_on,row.wcd_source_observed_on);assert.equal(evaluate(actual,{now:worldNow}).eligible,true);}
 for(const day of ['2026-12-14','wrong'])assert.equal(evaluate(hydrate({...row,wcd_source_observed_on:day,source_observed_on:'wrong'}),{now:worldNow}).eligible,false);
 const other={...row,wcd_completion_registry_fingerprint:null,source_observed_on:new Date()};assert.equal(hydrate(other),other);
});

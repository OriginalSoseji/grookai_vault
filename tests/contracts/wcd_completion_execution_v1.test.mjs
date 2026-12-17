import test,{mock} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {worldFixture as fixture} from '../fixtures/wcd_completion_case_builder_v1.mjs';
import {WCD_COMPLETION_REGISTRY_V1 as R,freezeWcdCompletionPlanV1} from '../../backend/pricing/wcd_completion_v1.mjs';
import {freezeWcdCompletionExecutionPlanV1,assertWcdCompletionExecutionPlanV1,assertWcdCompletionDatabaseV1,runWcdCompletionExecutionV1} from '../../backend/pricing/wcd_completion_execution_v1.mjs';
import {buildWcdCompletionOutcomeWorkflowV1,validateWcdCompletionOutcomeWorkflowV1,decodeWcdCompletionExecutionPlanV1,buildWcdCompletionOutcomeWorkItemV1} from '../../backend/operations/wcd_completion_outcome_v1.mjs';
import {operationsSha256V1} from '../../backend/operations/operations_control_plane_v1.mjs';
// The retained factual fixture has its own source date. Confine the clock to
// this test process; production freshness and original timestamps stay exact.
mock.timers.enable({apis:['Date'],now:Date.parse(fixture.source_run.finished_at)+3600000});
const ids=new Set(R.targets.map(t=>t.product_id)),schema=JSON.parse(fs.readFileSync(new URL('../../docs/catalog/wcd_completion_v1/schema525.json',import.meta.url))),at=new Date().toISOString();
const state={...fixture,global_identity_hash_matches:[],audit:[],source_products:fixture.source_products.filter(p=>ids.has(p.product_id)).sort((a,b)=>a.product_id-b.product_id),source_quotes:fixture.source_quotes.filter(q=>ids.has(q.product_id)).sort((a,b)=>a.id.localeCompare(b.id))};
delete state.fixture_scope;delete state.source_group;
const base=freezeWcdCompletionPlanV1({schema,state,observedAt:at}),plan=freezeWcdCompletionExecutionPlanV1(base,{qualificationOnly:true});
test('one registered outcome composes exact verify, whole rollback and apply without automatic retries',()=>{const workflow=buildWcdCompletionOutcomeWorkflowV1(plan);assert.equal(workflow.stages.length,3);assert.equal(workflow.automatic_transient_retry,false);assert.ok(workflow.stages.every(s=>s.max_attempts===1));assert.equal(validateWcdCompletionOutcomeWorkflowV1(workflow).fingerprint,plan.fingerprint);});
test('changing a registered stage effect cannot gain authority by rehashing the workflow',()=>{const w=buildWcdCompletionOutcomeWorkflowV1(plan);w.stages[2].expected_effects.parent_mapping_inserts=9999;const s=w.stages[2];delete s.stage_fingerprint;s.stage_fingerprint=operationsSha256V1(s);delete w.workflow_fingerprint;w.workflow_fingerprint=operationsSha256V1(w);assert.throws(()=>validateWcdCompletionOutcomeWorkflowV1(w));});
test('compressed evidence cannot carry a widened mapping even when both outer hashes are recomputed',()=>{const p=structuredClone(plan);p.base_plan.mappings[0].card_print_id=p.base_plan.mappings[1].card_print_id;delete p.base_plan.fingerprint;p.base_plan.fingerprint=hash(p.base_plan);delete p.fingerprint;p.fingerprint=hash(p);assert.throws(()=>decodeWcdCompletionExecutionPlanV1(gzipSync(JSON.stringify(p)).toString('base64')));});
test('qualification flag supplied to production API never enables the local execution branch',async()=>{let queries=0;await assert.rejects(runWcdCompletionExecutionV1({plan,qualification:true,client:{query(){queries++;throw new Error('Unexpected query');}},mode:'apply'}));assert.equal(queries,0);});
test('literal loopback URL cannot qualify a forwarded production database',async()=>{const c={connectionParameters:{host:'127.0.0.1'},query:async()=>({rows:[{name:'postgres',parents:174004,sets:3422,traits:47409}]})};await assert.rejects(assertWcdCompletionDatabaseV1(c,{qualification:true}));});
test('canonical hostname with an unverified TLS stream cannot qualify production',async()=>{const c={connectionParameters:{host:'db.ycdxbpibncqcchqiihfz.supabase.co'},connection:{stream:{authorized:false}},query:async()=>({rows:[{name:'postgres',parents:174004,sets:3422,traits:47409}]})};await assert.rejects(assertWcdCompletionDatabaseV1(c));});
test('changing the source/code binding invalidates the frozen execution plan',()=>{const p=structuredClone(plan);p.code_binding.files[0].sha256='0'.repeat(64);delete p.fingerprint;p.fingerprint=hash(p);assert.throws(()=>assertWcdCompletionExecutionPlanV1(p));});
test('explicit local packaging fixture uses real evidence schema and one complete outcome, without publishing or recording approval',()=>{
 const p=freezeWcdCompletionExecutionPlanV1(base,{qualificationOnly:false});
 const release={version:'WCD_COMPLETION_SOURCE_RELEASE_V1',execution_commit:p.source_commit_sha,code_fingerprint:p.code_binding.fingerprint,evidence_sha256:'1'.repeat(64),normal_commit_passed:true,normal_push_passed:true,hosted_checks_passed:true,exact_head_review_passed:true,merged_source_checks_passed:true,deployed_readback_passed:true};
 const evidence=[{evidence_key:'explicit-local-package-fixture',sha256:'2'.repeat(64),media_type:'text/html',source_uri:'https://example.invalid/private-review',durable_uri:'https://example.invalid/private-review',retention_class:'permanent_review',role:'frozen_plan_review'}];
 const item=buildWcdCompletionOutcomeWorkItemV1({plan:p,release,evidence});assert.equal(item.command_policy.max_attempts,1);assert.equal(item.command_policy.execution_enabled,true);assert.equal(item.requires_recent_auth,true);assert.equal(item.plan_payload.outcome_workflow.stages.length,3);assert.equal(item.evidence[0].sha256,evidence[0].sha256);assert.equal(item.state,undefined);assert.equal(item.decision,undefined);
});

import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {buildFounderOutcomeStageV1,buildFounderOutcomeWorkflowPlanV1,buildFounderOutcomeWorkItemV1,
  validateFounderOutcomeWorkflowPlanV1,buildFounderOutcomeAgentV1,FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1} from './founder_outcome_workflow_v1.mjs';
import {assertShadowlessCompletionExecutionPlanV1,assertShadowlessCompletionReleaseV1,SHADOWLESS_COMPLETION_STAGE_KEYS_V1} from '../pricing/shadowless_completion_execution_v1.mjs';

export const SHADOWLESS_COMPLETION_OUTCOME_AGENT_KEY_V1='pokemon-shadowless-completion-v1';
const exclusions=['No existing row updates or deletes','No parent, printing, review, image, owner or schema changes','No prices or publication changes','No automatic write retries'];
export function encodeShadowlessCompletionExecutionPlanV1(plan){
  assertShadowlessCompletionExecutionPlanV1(plan);return gzipSync(Buffer.from(JSON.stringify(plan)),{level:9}).toString('base64');
}
export function decodeShadowlessCompletionExecutionPlanV1(encoded){
  assert.equal(typeof encoded,'string');assert.ok(encoded.length<6*1024*1024,'SHADOWLESS_FROZEN_PLAN_TOO_LARGE');
  const bytes=Buffer.from(encoded,'base64');assert.equal(bytes.toString('base64'),encoded,'SHADOWLESS_INVALID_PLAN_ENCODING');
  return assertShadowlessCompletionExecutionPlanV1(JSON.parse(gunzipSync(bytes,{maxOutputLength:24*1024*1024})));
}
export function buildShadowlessCompletionOutcomeWorkflowV1(plan){
  assertShadowlessCompletionExecutionPlanV1(plan);const common={execution_plan_fingerprint:plan.fingerprint};
  // Compression transports immutable factual evidence. No decoded field selects
  // SQL, a handler, a network request, environment values or an executable path.
  const effects=[{...common,frozen_plan_gzip_base64:encodeShadowlessCompletionExecutionPlanV1(plan),production_writes:0},
    {...common,whole_transaction_rollback:true,identity_inserts_exercised:100,parent_mapping_inserts_exercised:100,raw_inserts_exercised:1,durable_domain_writes:0},
    {...common,identity_inserts:100,parent_mapping_inserts:100,raw_inserts:1,independent_readback:true}];
  return buildFounderOutcomeWorkflowPlanV1({workflowKey:'pokemon_shadowless_completion_v1',automaticTransientRetry:false,
    stages:SHADOWLESS_COMPLETION_STAGE_KEYS_V1.map((key,i)=>buildFounderOutcomeStageV1({stageKey:key,handlerKey:key,mode:i?'canonical_write':'read_only',expectedEffects:effects[i],exclusions,maxAttempts:1})),
    terminalOutcome:{summary:'Backfill 100 existing verified Shadowless identities and 100 exact reviewed provider links with verified rollback and independent readback.',execution_plan_fingerprint:plan.fingerprint,prices_added:0}});
}
export function validateShadowlessCompletionOutcomeWorkflowV1(workflow,{headSha=null}={}){
  validateFounderOutcomeWorkflowPlanV1(workflow,{registry:FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});assert.equal(workflow.workflow_key,'pokemon_shadowless_completion_v1');
  const plan=decodeShadowlessCompletionExecutionPlanV1(workflow.stages[0]?.expected_effects?.frozen_plan_gzip_base64);
  if(headSha)assert.equal(plan.source_commit_sha,headSha);assert.equal(hash(workflow),hash(buildShadowlessCompletionOutcomeWorkflowV1(plan)),'SHADOWLESS_OUTCOME_STAGES_CHANGED');return plan;
}
export function buildShadowlessCompletionOutcomeWorkItemV1({plan,release,evidence}){
  assertShadowlessCompletionExecutionPlanV1(plan);assert.equal(plan.qualification_only,false);assertShadowlessCompletionReleaseV1(release,plan);
  assert.ok(Array.isArray(evidence)&&evidence.length>0,'SHADOWLESS_CLICKABLE_REVIEW_EVIDENCE_REQUIRED');
  for(const e of evidence){assert.ok(e.evidence_key);assert.match(e.sha256??'',/^[a-f0-9]{64}$/);assert.ok(e.media_type&&e.retention_class&&e.role);}
  assert.ok(evidence.some(e=>{try{return new URL(e.durable_uri??e.source_uri).protocol==='https:';}catch{return false;}}),'SHADOWLESS_MOBILE_REVIEW_LINK_REQUIRED');
  const item=buildFounderOutcomeWorkItemV1({workItemKey:'pokemon-shadowless-completion-'+plan.fingerprint.slice(0,24),agentKey:SHADOWLESS_COMPLETION_OUTCOME_AGENT_KEY_V1,
    title:'Complete 100 existing Shadowless identities and 100 provider links',summary:'Approve one complete outcome: verify frozen facts, exercise the entire transaction and roll it back, then apply once and independently read it back. This creates no cards, printings, prices or publication.',domain:'catalog',riskLevel:'high',
    scope:{project_ref:plan.project_ref,execution_plan_fingerprint:plan.fingerprint,source_release:release,expected:plan.expected},exclusions,
    workflow:buildShadowlessCompletionOutcomeWorkflowV1(plan),sourceCommitSha:plan.source_commit_sha,evidence,costCeilingUsd:0,maxAttempts:1,createdAt:plan.prepared_at,expiresAt:plan.expires_at});
  return {...item,command_policy:{...item.command_policy,retry_policy:'no_automatic_retry_independent_reconciliation_only'}};
}
export function buildShadowlessCompletionOutcomeAgentV1(){return buildFounderOutcomeAgentV1({agentKey:SHADOWLESS_COMPLETION_OUTCOME_AGENT_KEY_V1,displayName:'Pokémon Shadowless completion',domain:'catalog',sourceLocator:'backend/operations/shadowless_completion_outcome_v1.mjs',description:'Exact existing verified Shadowless identity and mapping completion with whole rollback and independent readback.'});}

import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {buildFounderOutcomeStageV1,buildFounderOutcomeWorkflowPlanV1,buildFounderOutcomeWorkItemV1,
  validateFounderOutcomeWorkflowPlanV1,buildFounderOutcomeAgentV1,FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1} from './founder_outcome_workflow_v1.mjs';
import {assertWcdIdentityCompletionExecutionPlanV2,assertWcdIdentityCompletionReleaseV2,WCD_IDENTITY_COMPLETION_STAGE_KEYS_V2} from '../pricing/wcd_identity_completion_execution_v2.mjs';

export const WCD_IDENTITY_COMPLETION_OUTCOME_AGENT_KEY_V2='pokemon-world-identity-completion-v2';
const exclusions=['No existing row updates or deletes','No parent, printing, review, image, owner or schema changes','No prices or publication changes','No changes to original24-card programme','No automatic write retries'];
export function encodeWcdIdentityCompletionExecutionPlanV2(plan){
  assertWcdIdentityCompletionExecutionPlanV2(plan);
  const bytes=gzipSync(Buffer.from(JSON.stringify(plan)),{level:9});
  // RFC 1952 OS=unknown. The Windows preparer and Linux worker must rebuild
  // byte-identical envelopes. Keep the entire stage and payload hash checks.
  assert.equal(bytes[3],0,'WCD_UNEXPECTED_GZIP_FLAGS');
  bytes[9]=255;
  return bytes.toString('base64');
}
export function decodeWcdIdentityCompletionExecutionPlanV2(encoded){
  assert.equal(typeof encoded,'string');assert.ok(encoded.length<6*1024*1024,'WCD_FROZEN_PLAN_TOO_LARGE');
  const bytes=Buffer.from(encoded,'base64');assert.equal(bytes.toString('base64'),encoded,'WCD_INVALID_PLAN_ENCODING');
  return assertWcdIdentityCompletionExecutionPlanV2(JSON.parse(gunzipSync(bytes,{maxOutputLength:32*1024*1024})));
}
export function buildWcdIdentityCompletionOutcomeWorkflowV2(plan){
  assertWcdIdentityCompletionExecutionPlanV2(plan);const common={execution_plan_fingerprint:plan.fingerprint};
  // Compression transports immutable factual evidence. No decoded field selects
  // SQL, a handler, a network request, environment values or an executable path.
  const effects=[{...common,frozen_plan_gzip_base64:encodeWcdIdentityCompletionExecutionPlanV2(plan),production_writes:0},
    {...common,whole_transaction_rollback:true,identity_inserts_exercised:1920,parent_mapping_inserts_exercised:1617,raw_inserts_exercised:1,durable_domain_writes:0},
    {...common,identity_inserts:1920,parent_mapping_inserts:1617,raw_inserts:1,independent_readback:true}];
  return buildFounderOutcomeWorkflowPlanV1({workflowKey:'pokemon_wcd_identity_completion_v2',automaticTransientRetry:false,
    stages:WCD_IDENTITY_COMPLETION_STAGE_KEYS_V2.map((key,i)=>buildFounderOutcomeStageV1({stageKey:key,handlerKey:key,mode:i?'canonical_write':'read_only',expectedEffects:effects[i],exclusions,maxAttempts:1})),
    terminalOutcome:{summary:'Backfill 1,920 existing World replica identities and 1,617 exact reviewed provider links with verified rollback and independent readback.',execution_plan_fingerprint:plan.fingerprint,prices_added:0}});
}
export function validateWcdIdentityCompletionOutcomeWorkflowV2(workflow,{headSha=null}={}){
  validateFounderOutcomeWorkflowPlanV1(workflow,{registry:FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});assert.equal(workflow.workflow_key,'pokemon_wcd_identity_completion_v2');
  const plan=decodeWcdIdentityCompletionExecutionPlanV2(workflow.stages[0]?.expected_effects?.frozen_plan_gzip_base64);
  if(headSha)assert.equal(plan.source_commit_sha,headSha);assert.equal(hash(workflow),hash(buildWcdIdentityCompletionOutcomeWorkflowV2(plan)),'WCD_OUTCOME_STAGES_CHANGED');return plan;
}
export function buildWcdIdentityCompletionOutcomeWorkItemV2({plan,release,evidence}){
  assertWcdIdentityCompletionExecutionPlanV2(plan);assert.equal(plan.qualification_only,false);assertWcdIdentityCompletionReleaseV2(release,plan);
  assert.ok(Array.isArray(evidence)&&evidence.length>0,'WCD_CLICKABLE_REVIEW_EVIDENCE_REQUIRED');
  for(const e of evidence){assert.ok(e.evidence_key);assert.match(e.sha256??'',/^[a-f0-9]{64}$/);assert.ok(e.media_type&&e.retention_class&&e.role);}
  assert.ok(evidence.some(e=>{try{return new URL(e.durable_uri??e.source_uri).protocol==='https:';}catch{return false;}}),'WCD_MOBILE_REVIEW_LINK_REQUIRED');
  const item=buildFounderOutcomeWorkItemV1({workItemKey:'pokemon-world-identity-completion-v2-'+plan.fingerprint.slice(0,24),agentKey:WCD_IDENTITY_COMPLETION_OUTCOME_AGENT_KEY_V2,
    title:'Complete 1,920 existing World identities and 1,617 provider links',summary:'Approve one complete outcome: verify frozen facts, exercise the entire transaction and roll it back, then apply once and independently read it back. This creates no cards, printings, prices or publication. Any missing or null market quotes remain unpriced.',domain:'catalog',riskLevel:'high',
    scope:{project_ref:plan.project_ref,execution_plan_fingerprint:plan.fingerprint,source_release:release,expected:plan.expected},exclusions,
    workflow:buildWcdIdentityCompletionOutcomeWorkflowV2(plan),sourceCommitSha:plan.source_commit_sha,evidence,costCeilingUsd:0,maxAttempts:1,createdAt:plan.prepared_at,expiresAt:plan.expires_at});
  return {...item,command_policy:{...item.command_policy,retry_policy:'no_automatic_retry_independent_reconciliation_only'}};
}
export function buildWcdIdentityCompletionOutcomeAgentV2(){return buildFounderOutcomeAgentV1({agentKey:WCD_IDENTITY_COMPLETION_OUTCOME_AGENT_KEY_V2,displayName:'Pokémon World completion',domain:'catalog',sourceLocator:'backend/operations/wcd_identity_completion_outcome_v2.mjs',description:'Exact existing-replica identity and mapping completion with whole rollback and independent readback.'});}

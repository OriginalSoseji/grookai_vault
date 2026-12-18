import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {buildFounderOutcomeStageV1,buildFounderOutcomeWorkflowPlanV1,buildFounderOutcomeWorkItemV1,
  validateFounderOutcomeWorkflowPlanV1,buildFounderOutcomeAgentV1,FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1} from './founder_outcome_workflow_v1.mjs';
import {assertM6aReleaseCompletionExecutionPlanV1,assertM6aReleaseCompletionReleaseV1,M6A_RELEASE_COMPLETION_STAGE_KEYS_V1} from '../catalog/m6a_release_completion_execution_v1.mjs';

export const M6A_RELEASE_COMPLETION_OUTCOME_AGENT_KEY_V1='pokemon-m6a-release-completion-v1';
const exclusions=['Only176 fixed M6a identities and independently proven holo printings/reviews with176 exact provider links','Only the bound existing-release metadata correction; no other existing-row changes or deletes','Three RGB cards remain explicitly unquoted; no invented price, subtype or source date','No image, owner, price, publication, sequence or schema changes','No automatic write retries'];
export function encodeM6aReleaseCompletionExecutionPlanV1(plan){
  assertM6aReleaseCompletionExecutionPlanV1(plan);return gzipSync(Buffer.from(JSON.stringify(plan)),{level:9}).toString('base64');
}
export function decodeM6aReleaseCompletionExecutionPlanV1(encoded){
  assert.equal(typeof encoded,'string');assert.ok(encoded.length<6*1024*1024,'M6A_FROZEN_PLAN_TOO_LARGE');
  const bytes=Buffer.from(encoded,'base64');assert.equal(bytes.toString('base64'),encoded,'M6A_INVALID_PLAN_ENCODING');
  return assertM6aReleaseCompletionExecutionPlanV1(JSON.parse(gunzipSync(bytes,{maxOutputLength:24*1024*1024})));
}
export function buildM6aReleaseCompletionOutcomeWorkflowV1(plan){
  assertM6aReleaseCompletionExecutionPlanV1(plan);const common={execution_plan_fingerprint:plan.fingerprint};
  // Compression transports immutable factual evidence. No decoded field selects
  // SQL, a handler, a network request, environment values or an executable path.
  const effects=[{...common,frozen_plan_gzip_base64:encodeM6aReleaseCompletionExecutionPlanV1(plan),production_writes:0},
    {...common,whole_transaction_rollback:true,expected_counts_exercised:plan.expected,durable_domain_writes:0},
    {...common,expected_counts:plan.expected,independent_readback:true}];
  return buildFounderOutcomeWorkflowPlanV1({workflowKey:'pokemon_m6a_release_completion_v1',automaticTransientRetry:false,
    stages:M6A_RELEASE_COMPLETION_STAGE_KEYS_V1.map((key,i)=>buildFounderOutcomeStageV1({stageKey:key,handlerKey:key,mode:i?'canonical_write':'read_only',expectedEffects:effects[i],exclusions,maxAttempts:1})),
    terminalOutcome:{summary:'Complete176 M6a identities, proven holo printings/reviews and provider links with the exact existing-release correction, whole rollback and independent readback.',execution_plan_fingerprint:plan.fingerprint,prices_added:0}});
}
export function validateM6aReleaseCompletionOutcomeWorkflowV1(workflow,{headSha=null}={}){
  validateFounderOutcomeWorkflowPlanV1(workflow,{registry:FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});assert.equal(workflow.workflow_key,'pokemon_m6a_release_completion_v1');
  const plan=decodeM6aReleaseCompletionExecutionPlanV1(workflow.stages[0]?.expected_effects?.frozen_plan_gzip_base64);
  if(headSha)assert.equal(plan.source_commit_sha,headSha);assert.equal(hash(workflow),hash(buildM6aReleaseCompletionOutcomeWorkflowV1(plan)),'M6A_OUTCOME_STAGES_CHANGED');return plan;
}
export function buildM6aReleaseCompletionOutcomeWorkItemV1({plan,release,evidence}){
  assertM6aReleaseCompletionExecutionPlanV1(plan);assert.equal(plan.qualification_only,false);assertM6aReleaseCompletionReleaseV1(release,plan);
  assert.ok(Array.isArray(evidence)&&evidence.length>0,'M6A_CLICKABLE_REVIEW_EVIDENCE_REQUIRED');
  for(const e of evidence){assert.ok(e.evidence_key);assert.match(e.sha256??'',/^[a-f0-9]{64}$/);assert.ok(e.media_type&&e.retention_class&&e.role);}
  assert.ok(evidence.some(e=>{try{return new URL(e.durable_uri??e.source_uri).protocol==='https:';}catch{return false;}}),'M6A_MOBILE_REVIEW_LINK_REQUIRED');
  const item=buildFounderOutcomeWorkItemV1({workItemKey:'pokemon-m6a-release-completion-'+plan.fingerprint.slice(0,24),agentKey:M6A_RELEASE_COMPLETION_OUTCOME_AGENT_KEY_V1,
    title:'Complete176 M6a cards, proven printings and provider links',summary:'Approve one complete outcome: verify frozen facts, exercise the entire transaction and roll it back, then apply once and independently read it back. This admits176 parents, native identities, proven holo printings/reviews and176 exact provider links, including3 unquoted RGB cards. Images, price publication and collector readiness remain separate.',domain:'catalog',riskLevel:'high',
    scope:{project_ref:plan.project_ref,execution_plan_fingerprint:plan.fingerprint,source_release:release,expected:plan.expected},exclusions,
    workflow:buildM6aReleaseCompletionOutcomeWorkflowV1(plan),sourceCommitSha:plan.source_commit_sha,evidence,costCeilingUsd:0,maxAttempts:1,createdAt:plan.prepared_at,expiresAt:plan.expires_at});
  return {...item,command_policy:{...item.command_policy,retry_policy:'no_automatic_retry_independent_reconciliation_only'}};
}
export function buildM6aReleaseCompletionOutcomeAgentV1(){return buildFounderOutcomeAgentV1({agentKey:M6A_RELEASE_COMPLETION_OUTCOME_AGENT_KEY_V1,displayName:'Pokémon M6a complete identity and mapping admission',domain:'catalog',sourceLocator:'backend/operations/m6a_release_completion_outcome_v1.mjs',description:'Fixed176 M6a identity, physical and provider-link admission with retained kind/finish evidence, exact release metadata correction, whole rollback and independent readback.'});}

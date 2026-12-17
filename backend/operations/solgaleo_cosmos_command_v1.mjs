import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {validateFounderOutcomeCommandV1,FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1} from './founder_outcome_workflow_v1.mjs';
import {assertCompletionStageReceiptsV1} from './completion_execution_protocol_v1.mjs';

export const SOLGALEO_COSMOS_WORKFLOW_V1='solgaleo_cosmos_admission_v1';
export const SOLGALEO_COSMOS_AGENT_V1='pokemon-solgaleo-cosmos-v1';
export const SOLGALEO_COSMOS_STAGES_V1=Object.freeze(['verify_solgaleo_cosmos_v1','rollback_solgaleo_cosmos_v1','apply_solgaleo_cosmos_v1']);
const same=(a,b,message)=>assert.equal(hash(a),hash(b),message);
const uuid=s=>assert.match(s??'',/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/);

export function assertSolgaleoCosmosReleaseV1(release,plan){
 assert.equal(release?.version,'SOLGALEO_COSMOS_SOURCE_RELEASE_V1');
 assert.equal(release.execution_commit,plan.source_commit_sha);assert.equal(release.code_fingerprint,plan.code_binding.fingerprint);
 for(const key of ['normal_commit_passed','normal_push_passed','hosted_checks_passed','exact_head_review_passed','merged_source_checks_passed','deployed_readback_passed'])assert.equal(release[key],true,'SOLGALEO_SOURCE_RELEASE_REQUIRED:'+key);
 assert.match(release.evidence_sha256??'',/^[a-f0-9]{64}$/);
}

// The runtime calls this only with rows read from the original control plane.
// This pure verifier cannot lease, approve, create a command or run a writer.
export function assertSolgaleoCosmosCommandRecordV1(record,plan,authority,{stageKey,now=Date.now()}={}){
 assert.ok(SOLGALEO_COSMOS_STAGES_V1.includes(stageKey));uuid(authority?.commandId);uuid(authority?.leaseToken);
 assert.equal(authority.headSha,plan.source_commit_sha);const {command:c,decision:d,item:w,agent:a,control,founders,receipts}=record??{};assert.ok(c&&d&&w&&a&&control,'SOLGALEO_ACTUAL_COMMAND_REQUIRED');
 assert.equal(control.execution_paused,false,'SOLGALEO_GLOBAL_EXECUTION_PAUSED');assert.equal(a.is_enabled,true);assert.equal(a.is_paused,false,'SOLGALEO_AGENT_PAUSED');assert.equal(a.agent_key,SOLGALEO_COSMOS_AGENT_V1);assert.equal(c.agent_id,a.id);assert.equal(w.agent_id,a.id);
 const workflow=validateFounderOutcomeCommandV1(c,{headSha:authority.headSha,registry:FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});assert.equal(workflow.workflow_key,SOLGALEO_COSMOS_WORKFLOW_V1);assert.equal(workflow.automatic_transient_retry,false);same(workflow.stages.map(s=>s.stage_key),SOLGALEO_COSMOS_STAGES_V1);
 const encoded=workflow.stages[0]?.expected_effects?.frozen_plan_gzip_base64;assert.equal(typeof encoded,'string');assert.ok(encoded.length<8*1024*1024);const compressed=Buffer.from(encoded,'base64');assert.equal(compressed.toString('base64'),encoded);const frozen=JSON.parse(gunzipSync(compressed,{maxOutputLength:24*1024*1024}));const {fingerprint,...frozenBody}=frozen;assert.equal(hash(frozenBody),fingerprint);assert.equal(fingerprint,plan.fingerprint,'SOLGALEO_APPROVED_EXECUTION_PLAN_CHANGED');
 for(const [i,s]of workflow.stages.entries()){assert.equal(s.handler_key,s.stage_key);assert.equal(s.max_attempts,1);assert.equal(s.mode,i?'canonical_write':'read_only');assert.equal(s.expected_effects.execution_plan_fingerprint,plan.fingerprint);}
 assert.equal(c.id,authority.commandId);assert.ok(['leased','running'].includes(c.status));assert.equal(c.lease_token,authority.leaseToken);assert.equal(c.leased_by,'github-actions:founder-outcome-workflow-v1');assert.equal(c.attempt_count,1);assert.equal(c.max_attempts,1);assert.equal(Number(c.cost_ceiling_usd),0);
 assert.equal(c.work_item_id,w.id);assert.equal(c.decision_id,d.id);assert.equal(d.work_item_id,w.id);assert.equal(w.action_type,c.action_type);assert.equal(w.executor_version,c.executor_version);assert.equal(a.executor_version,c.executor_version);assert.ok(a.allowed_command_actions.includes(c.action_type));assert.ok(a.allowed_work_item_types.includes(w.work_item_type));assert.equal(d.decision,'approve');assert.ok(!d.note,'SOLGALEO_DECISION_NOTE_REQUIRES_RECONCILIATION');assert.equal(w.state,'running');assert.equal(w.version,d.expected_version);assert.equal(w.requires_recent_auth,true);assert.equal(w.command_policy?.execution_enabled,true);assert.equal(w.command_policy.max_attempts,1);assert.equal(w.command_policy.retry_policy,'no_automatic_retry_independent_reconciliation_only');
 assert.equal(w.plan_fingerprint,d.expected_fingerprint);assert.equal(w.plan_fingerprint,c.plan_fingerprint);same(w.plan_payload,c.frozen_scope.plan_payload,'SOLGALEO_APPROVED_OUTCOME_CHANGED');same(w.scope,c.frozen_scope.scope,'SOLGALEO_APPROVED_SCOPE_CHANGED');same(w.exclusions,c.frozen_scope.exclusions,'SOLGALEO_APPROVED_EXCLUSIONS_CHANGED');
 assert.equal(founders.length,1);uuid(founders[0].id);assert.equal(d.actor_user_id,founders[0].id,'SOLGALEO_ACTUAL_FOUNDER_REQUIRED');
 const start=Date.parse(plan.prepared_at),end=Date.parse(plan.expires_at),decisionTime=Date.parse(d.created_at),deadline=Date.parse(c.execution_deadline_at),lease=Date.parse(c.lease_expires_at);assert.ok(Number.isFinite(start)&&start<=now&&end>now);assert.ok(decisionTime>=start&&decisionTime<=now);assert.ok(deadline>now&&deadline<=end);assert.ok(lease>now&&lease<=deadline);assert.ok(Date.parse(w.expires_at)>now&&Date.parse(w.expires_at)<=end);
 assertSolgaleoCosmosReleaseV1(c.frozen_scope.scope?.source_release,plan);
 assertCompletionStageReceiptsV1({receipts,workflow,stageKey,commandId:c.id,planFingerprint:plan.fingerprint,rollbackStageKey:SOLGALEO_COSMOS_STAGES_V1[1]});
 const index=SOLGALEO_COSMOS_STAGES_V1.indexOf(stageKey);
 for(let i=0;i<index;i++){
  const result=receipts.find(r=>r.stage_key===SOLGALEO_COSMOS_STAGES_V1[i]&&r.status==='succeeded').result;
  assert.equal(result.version,'SOLGALEO_COSMOS_EXECUTION_V1');assert.equal(result.qualification_only,plan.qualification_only);assert.equal(result.mode,i?'rollback':'preflight');assert.equal(result.committed,false);assert.equal(result.commit_attempted,false);assert.equal(result.commit_uncertain,false);assert.equal(result.automatic_retry_allowed,false);
  for(const [key,expected]of Object.entries({command_id:c.id,decision_id:d.id,actor_user_id:d.actor_user_id,work_item_id:w.id,stage_key:SOLGALEO_COSMOS_STAGES_V1[i]}))assert.equal(result.authority?.[key],expected,'SOLGALEO_PRIOR_RECEIPT_AUTHORITY_CHANGED:'+key);
  assert.ok(['before','exact'].includes(result.before));const effects=i&&result.before==='before'?plan.expected:{};same(result.writes,effects,'SOLGALEO_PRIOR_RECEIPT_EFFECTS_CHANGED');same(result.native?.exact_insert_counts,effects);same(result.native?.exact_update_counts,{});assert.equal(result.native?.all_other_mutations,0);assert.equal(result.native?.structure_and_sequences_unchanged,true);assert.equal(result.native?.all_public_objects,plan.native_scope.native.objects.length);assert.equal(result.native?.sequences,plan.native_scope.native.sequences.length);assert.equal(result.native?.all_schema_relations,plan.native_scope.counters.length);assert.equal(result.native?.all_user_sequences,plan.native_scope.sequences.length);
  if(i){assert.equal(result.independent_readback?.state,result.before);assert.equal(result.independent_readback?.plan_fingerprint,plan.fingerprint);assert.equal(result.independent_readback?.read_only,true);}
  assert.equal(result.native?.json_existing_row_conservation_proven,true);assert.equal(result.native?.json_global_reference_absence_proven,false);assert.equal(result.native?.json_global_scan_performed,false);
  if(i){assert.equal(result.native?.opaque_same_client_xid,true);assert.equal(result.native?.graph?.pass,true);assert.equal(result.native?.graph?.json_columns,plan.conservation_frame.json_inventory.length);assert.equal(result.native?.graph?.json_relations,plan.conservation_frame.json_structure.length);}
 }
 const active=receipts.find(r=>r.stage_key===stageKey);assert.ok(Date.parse(active.started_at??active.created_at)>=decisionTime&&Date.parse(active.started_at??active.created_at)<=now);
 return {command_id:c.id,decision_id:d.id,actor_user_id:d.actor_user_id,work_item_id:w.id,stage_key:stageKey};
}

export async function readSolgaleoCosmosCommandV1(c,plan,authority,{stageKey,lock=false}={}){
 uuid(authority?.commandId);const record=(await c.query(`select to_jsonb(c)command,to_jsonb(d)decision,to_jsonb(w)item,to_jsonb(a)agent from public.operations_commands c join public.founder_decisions d on d.id=c.decision_id join public.founder_work_items w on w.id=c.work_item_id join public.operations_agents a on a.id=c.agent_id where c.id=$1 ${lock?'for update of c,w,a':''}`,[authority.commandId])).rows[0];assert.ok(record,'SOLGALEO_ACTUAL_COMMAND_REQUIRED');
 record.control=(await c.query('select execution_paused from public.operations_control_state where singleton'+(lock?' for share':''))).rows[0];
 record.founders=(await c.query("select distinct u.id from auth.users u join public.user_entitlements e on e.user_id=u.id or(e.user_id is null and lower(e.email)=lower(u.email)) where e.is_active and e.role='founder'")).rows;
 record.receipts=(await c.query('select to_jsonb(t) row from public.operations_outcome_workflow_stage_receipts t where command_id=$1 order by id',[authority.commandId])).rows.map(r=>r.row);
 return assertSolgaleoCosmosCommandRecordV1(record,plan,authority,{stageKey});
}

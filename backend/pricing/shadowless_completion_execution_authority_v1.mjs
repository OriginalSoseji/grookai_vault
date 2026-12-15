import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {assertExecuteCanonWriteV1} from '../lib/contracts/execute_canon_write_v1.mjs';
import {assertWarehouseTransactionContextV1} from '../warehouse/transaction_context_v1.mjs';
import {validateFounderOutcomeCommandV1,FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1} from '../operations/founder_outcome_workflow_v1.mjs';
import {assertShadowlessCompletionPlanV1} from './shadowless_completion_plan_v1.mjs';
import {SHADOWLESS_COMPLETION_REGISTRY_V1 as R} from './shadowless_completion_v1.mjs';

export const SHADOWLESS_COMPLETION_EXECUTION_V1='SHADOWLESS_COMPLETION_EXECUTION_V1';
export const SHADOWLESS_COMPLETION_QUALIFICATION_DATABASE_V1='grookai_shadowless_execution_qualification_v1';
export const SHADOWLESS_COMPLETION_STAGE_KEYS_V1=Object.freeze(['verify_shadowless_completion_v1','rollback_shadowless_completion_v1','apply_shadowless_completion_v1']);
const root=fileURLToPath(new URL('../../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b,message)=>assert.equal(hash(a),hash(b),message);
const rows=async(c,sql,args=[])=>(await c.query(sql,args)).rows;
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:8e6}).trim();
export async function assertShadowlessCompletionIdleConnectionV1(c){
  assert.ok(c.connection&&typeof c.connection.once==='function','SHADOWLESS_REAL_PG_PROTOCOL_REQUIRED');
  let status;const ready=message=>{status=message.status;};c.connection.once('readyForQuery',ready);
  try{await c.query('select 1 as shadowless_idle_probe');}finally{c.connection.removeListener('readyForQuery',ready);}
  assert.equal(status,'I','SHADOWLESS_CONNECTION_MUST_BE_IDLE');
}

export function shadowlessCompletionCodeBindingV1(){
  const seen=new Map();
  function add(file){
    assert.ok(!file.startsWith('../')&&!path.isAbsolute(file));if(seen.has(file))return;
    const absolute=path.resolve(root,file);assert.ok(absolute.startsWith(path.resolve(root)+path.sep));
    assert.equal(fs.lstatSync(absolute).isSymbolicLink(),false);const bytes=fs.readFileSync(absolute);seen.set(file,{file,sha256:sha(bytes)});
    if(file.endsWith('.mjs'))for(const m of bytes.toString('utf8').matchAll(/(?:from\s*|import\s*)['"](\.{1,2}\/[^'"]+\.(?:mjs|json))['"]/g))add(path.relative(root,path.resolve(path.dirname(absolute),m[1])).replaceAll('\\','/'));
  }
  for(const file of ['backend/pricing/shadowless_completion_execution_v1.mjs','backend/pricing/shadowless_completion_execution_authority_v1.mjs',
    'backend/operations/shadowless_completion_outcome_v1.mjs','scripts/workers/shadowless_completion_outcome_handlers_v1.mjs',
    'scripts/workers/founder_outcome_workflow_executor_v1.mjs','scripts/contracts/certs/supabase-prod-ca-2021.crt',
    'docs/catalog/shadowless_completion_v1/registry.json.gz','docs/catalog/shadowless_completion_v1/reference_state.json.gz',
    'docs/catalog/wcd_completion_v1/schema525.json','docs/CONTRACT_INDEX.md','docs/contracts/SHADOWLESS_COMPLETION_EXECUTION_V1.md',
    'package-lock.json','backend/package-lock.json'])add(file);
  const files=[...seen.values()].sort((a,b)=>a.file.localeCompare(b.file));return {files,fingerprint:hash(files)};
}
export function freezeShadowlessCompletionExecutionPlanV1(basePlan,{sourceCommitSha=git('rev-parse','HEAD'),qualificationOnly=false}={}){
  assertShadowlessCompletionPlanV1(basePlan);assert.match(sourceCommitSha,/^[a-f0-9]{40}$/);
  const prepared=Date.parse(basePlan.observed_at),end=Math.min(prepared+86400000,Date.parse(basePlan.state_before.source_run.finished_at)+36*3600000);
  assert.ok(Number.isFinite(prepared)&&end>prepared);
  const p={version:SHADOWLESS_COMPLETION_EXECUTION_V1,project_ref:R.project_ref,source_commit_sha:sourceCommitSha,
    qualification_only:qualificationOnly,prepared_at:basePlan.observed_at,expires_at:new Date(end).toISOString(),
    registry_fingerprint:R.fingerprint,code_binding:shadowlessCompletionCodeBindingV1(),base_plan:basePlan,expected:basePlan.expected,
    exclusions:{existing_row_updates:0,parents:0,printings:0,reviews:0,owners:0,images:0,prices:0,publication:0,sequences:0,schema:0}};
  return {...p,fingerprint:hash(p)};
}
export function assertShadowlessCompletionExecutionPlanV1(plan,{checkCode=true}={}){
  assert.equal(plan?.version,SHADOWLESS_COMPLETION_EXECUTION_V1);const {fingerprint,...body}=plan;assert.equal(hash(body),fingerprint,'SHADOWLESS_EXECUTION_PLAN_CHANGED');
  assertShadowlessCompletionPlanV1(plan.base_plan);assert.equal(plan.project_ref,R.project_ref);assert.equal(plan.registry_fingerprint,R.fingerprint);
  const expected=freezeShadowlessCompletionExecutionPlanV1(plan.base_plan,{sourceCommitSha:plan.source_commit_sha,qualificationOnly:plan.qualification_only});
  if(checkCode)same(plan,expected,'SHADOWLESS_PRODUCER_OR_SCOPE_CHANGED');else same({...plan,code_binding:expected.code_binding,fingerprint:undefined},{...expected,fingerprint:undefined},'SHADOWLESS_EXECUTION_SCOPE_CHANGED');
  assert.ok(Date.now()<Date.parse(plan.expires_at),'SHADOWLESS_EXECUTION_PLAN_EXPIRED');return plan;
}
export function assertShadowlessCompletionCommittedSourceV1(plan){
  assertShadowlessCompletionExecutionPlanV1(plan);assert.equal(plan.qualification_only,false,'SHADOWLESS_QUALIFICATION_PLAN_CANNOT_EXECUTE_PRODUCTION');
  assert.equal(git('rev-parse','HEAD'),plan.source_commit_sha);assert.equal(git('status','--porcelain','--untracked-files=no'),'','SHADOWLESS_CLEAN_COMMITTED_SOURCE_REQUIRED');
  for(const pin of plan.code_binding.files)assert.equal(sha(execFileSync('git',['show','HEAD:'+pin.file],{cwd:root,maxBuffer:32e6})),pin.sha256,'SHADOWLESS_SOURCE_NOT_COMMITTED:'+pin.file);
}
export function assertShadowlessCompletionReleaseV1(release,plan){
  assert.equal(release?.version,'SHADOWLESS_COMPLETION_SOURCE_RELEASE_V1');assert.equal(release.execution_commit,plan.source_commit_sha);
  assert.equal(release.code_fingerprint,plan.code_binding.fingerprint);
  for(const key of ['normal_commit_passed','normal_push_passed','hosted_checks_passed','exact_head_review_passed','merged_source_checks_passed','deployed_readback_passed'])assert.equal(release[key],true,'SHADOWLESS_SOURCE_RELEASE_REQUIRED:'+key);
  assert.match(release.evidence_sha256??'',/^[a-f0-9]{64}$/,'SHADOWLESS_SOURCE_RELEASE_EVIDENCE_REQUIRED');
}
export async function assertShadowlessCompletionDatabaseV1(c,{qualification=false}={}){
  const local=['127.0.0.1','localhost','::1','/tmp'].includes(c.connectionParameters?.host);
  const facts=(await rows(c,"select current_database() name,(select count(*)::int from public.card_prints) parents,(select count(*)::int from public.sets) sets,(select count(*)::int from public.card_print_traits) traits"))[0];
  assert.ok(facts.parents>=40000&&facts.sets>=150&&facts.traits>=5000,'SHADOWLESS_CANONICAL_MATURITY_REQUIRED');
  if(qualification){assert.equal(c.connectionParameters?.host,'127.0.0.1','SHADOWLESS_LITERAL_LOOPBACK_REQUIRED');assert.equal(facts.name,SHADOWLESS_COMPLETION_QUALIFICATION_DATABASE_V1);assert.equal((await rows(c,'select count(*)::int n from auth.users'))[0].n,0,'SHADOWLESS_OWNED_FIXTURE_HAS_AUTH_USERS');}
  else{assert.equal(local,false);assert.equal(c.connectionParameters?.host,'db.ycdxbpibncqcchqiihfz.supabase.co');assert.equal(facts.name,'postgres');assert.equal(c.connection?.stream?.authorized,true,'SHADOWLESS_VERIFIED_PRODUCTION_TLS_REQUIRED');}
  return facts;
}
export async function assertShadowlessCompletionCommandV1(c,plan,authority,{stageKey,lock=true,qualification=false}={}){
  assert.ok(SHADOWLESS_COMPLETION_STAGE_KEYS_V1.includes(stageKey));await assertShadowlessCompletionDatabaseV1(c,{qualification});
  if(qualification){assert.equal(plan.qualification_only,true);assert.equal(authority?.qualification_database,SHADOWLESS_COMPLETION_QUALIFICATION_DATABASE_V1);return {command_id:'00000000-0000-4000-8000-000000000901',decision_id:'00000000-0000-4000-8000-000000000902',actor_user_id:'00000000-0000-4000-8000-000000000903',qualification_only:true};}
  assertShadowlessCompletionCommittedSourceV1(plan);assert.equal(authority?.headSha,plan.source_commit_sha);
  const record=(await rows(c,`select to_jsonb(c)command,to_jsonb(d)decision,to_jsonb(w)item from public.operations_commands c join public.founder_decisions d on d.id=c.decision_id join public.founder_work_items w on w.id=c.work_item_id where c.id=$1 ${lock?'for update of c,w':''}`,[authority.commandId]))[0];
  assert.ok(record,'SHADOWLESS_ACTUAL_EXECUTION_COMMAND_REQUIRED');const {command,decision,item}=record;
  validateFounderOutcomeCommandV1(command,{headSha:authority.headSha,registry:FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});
  const workflow=command.frozen_scope?.plan_payload?.outcome_workflow;
  assert.equal(workflow?.workflow_key,'pokemon_shadowless_completion_v1');assert.equal(workflow.automatic_transient_retry,false);
  assert.deepEqual(workflow.stages.map(s=>s.stage_key),SHADOWLESS_COMPLETION_STAGE_KEYS_V1);
  for(const s of workflow.stages){assert.equal(s.handler_key,s.stage_key);assert.equal(s.max_attempts,1);assert.equal(s.expected_effects.execution_plan_fingerprint,plan.fingerprint);}
  assert.equal(workflow.stages[0].mode,'read_only');assert.equal(workflow.stages[1].mode,'canonical_write');assert.equal(workflow.stages[2].mode,'canonical_write');
  assertShadowlessCompletionReleaseV1(command.frozen_scope.scope?.source_release,plan);
  assert.ok(['leased','running'].includes(command.status));assert.equal(command.lease_token,authority.leaseToken);
  assert.equal(command.leased_by,'github-actions:founder-outcome-workflow-v1');assert.equal(command.attempt_count,1);assert.equal(command.max_attempts,1);assert.equal(Number(command.cost_ceiling_usd),0);
  assert.equal(item.command_policy?.execution_enabled,true);assert.equal(item.command_policy.max_attempts,1);assert.equal(item.requires_recent_auth,true);assert.equal(item.state,'running');assert.equal(item.version,decision.expected_version);
  assert.equal(decision.decision,'approve');assert.ok(!decision.note,'SHADOWLESS_DECISION_NOTE_REQUIRES_RECONCILIATION');assert.equal(item.id,decision.work_item_id);
  assert.equal(item.plan_fingerprint,decision.expected_fingerprint);assert.equal(item.plan_fingerprint,command.plan_fingerprint);
  same(item.plan_payload,command.frozen_scope.plan_payload,'SHADOWLESS_APPROVED_OUTCOME_CHANGED');same(item.scope,command.frozen_scope.scope,'SHADOWLESS_APPROVED_SCOPE_CHANGED');same(item.exclusions,command.frozen_scope.exclusions,'SHADOWLESS_APPROVED_EXCLUSIONS_CHANGED');
  assert.ok(Date.parse(command.lease_expires_at)>Date.now()&&Date.parse(command.execution_deadline_at)>Date.now());
  assert.ok(Date.parse(decision.created_at)>=Date.parse(plan.prepared_at)&&Date.parse(decision.created_at)<=Date.now()+300000);assert.ok(Date.parse(command.execution_deadline_at)<=Date.parse(plan.expires_at));
  const founders=await rows(c,"select distinct u.id from auth.users u join public.user_entitlements e on e.user_id=u.id or(e.user_id is null and lower(e.email)=lower(u.email)) where e.is_active and e.role='founder'");assert.equal(founders.length,1);assert.equal(founders[0].id,decision.actor_user_id);
  const receipts=await rows(c,'select to_jsonb(t) row from public.operations_outcome_workflow_stage_receipts t where command_id=$1 order by id',[command.id]);const all=receipts.map(r=>r.row),index=SHADOWLESS_COMPLETION_STAGE_KEYS_V1.indexOf(stageKey),active=all.filter(r=>r.stage_key===stageKey);assert.equal(active.length,1);assert.equal(active[0].status,'started');assert.equal(active[0].attempt_number,1);assert.equal(active[0].stage_index,index);assert.equal(active[0].stage_fingerprint,workflow.stages[index].stage_fingerprint);
  for(const previous of workflow.stages.slice(0,index)){const done=all.filter(r=>r.stage_key===previous.stage_key);assert.equal(done.length,1);assert.equal(done[0].status,'succeeded');assert.equal(done[0].stage_fingerprint,previous.stage_fingerprint);assert.equal(done[0].result.reconciled,true);assert.equal(done[0].result.plan_fingerprint,plan.fingerprint);if(previous.stage_key==='rollback_shadowless_completion_v1'){assert.equal(done[0].result.rollback_proven,true);assert.ok(Date.now()-Date.parse(done[0].result.finished_at)<3600000);}}
  return {command_id:command.id,decision_id:decision.id,actor_user_id:decision.actor_user_id,qualification_only:false};
}

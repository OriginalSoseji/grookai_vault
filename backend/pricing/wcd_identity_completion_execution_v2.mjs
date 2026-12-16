import {assertCompletionStageReceiptsV1} from '../operations/completion_execution_protocol_v1.mjs';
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
import {assertWcdCompletionSchemaV1,readWcdCompletionSchemaV1,WCD_COMPLETION_REGISTRY_V1 as R} from './wcd_completion_v1.mjs';
import {assertWcdIdentityCompletionPlanV2,readWcdIdentityCompletionStateV2,classifyWcdIdentityCompletionStateV2} from './wcd_identity_completion_v2.mjs';
import {readM6aTransactionPreservationV2,assertM6aTransactionPreservationV2,createM6aCommitReceiptWriterV2} from '../catalog/m6a_transaction_preservation_v2.mjs';

export const WCD_IDENTITY_COMPLETION_EXECUTION_V2='WCD_IDENTITY_COMPLETION_EXECUTION_V2';
export const WCD_IDENTITY_COMPLETION_QUALIFICATION_DATABASE_V2='grookai_world_identity_completion_qualification_v3';
export const WCD_IDENTITY_COMPLETION_STAGE_KEYS_V2=Object.freeze(['verify_wcd_identity_completion_v2','rollback_wcd_identity_completion_v2','apply_wcd_identity_completion_v2']);
const root=fileURLToPath(new URL('../../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b,message)=>assert.equal(hash(a),hash(b),message);
const stateFingerprint=s=>hash({...s,sanity:{card_prints:s.sanity.card_prints,sets:s.sanity.sets,traits:s.sanity.traits}});
const rows=async(c,sql,args=[])=>(await c.query(sql,args)).rows;
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',windowsHide:true,maxBuffer:8e6}).trim();
export async function assertWcdIdentityCompletionIdleConnectionV2(c){
  assert.ok(c.connection&&typeof c.connection.once==='function','WCD_REAL_PG_PROTOCOL_REQUIRED');
  let status;const ready=message=>{status=message.status;};c.connection.once('readyForQuery',ready);
  try{await c.query('select 1 as wcd_idle_probe');}finally{c.connection.removeListener('readyForQuery',ready);}
  assert.equal(status,'I','WCD_CONNECTION_MUST_BE_IDLE');
}

export function wcdIdentityCompletionCodeBindingV2(){
  const seen=new Map();
  function add(file){
    assert.ok(!file.startsWith('../')&&!path.isAbsolute(file));if(seen.has(file))return;
    const absolute=path.resolve(root,file);assert.ok(absolute.startsWith(path.resolve(root)+path.sep));
    assert.equal(fs.lstatSync(absolute).isSymbolicLink(),false);const bytes=fs.readFileSync(absolute);seen.set(file,{file,sha256:sha(bytes)});
    if(file.endsWith('.mjs'))for(const m of bytes.toString('utf8').matchAll(/(?:from\s*|import\s*)['"](\.{1,2}\/[^'"]+\.(?:mjs|json))['"]/g))add(path.relative(root,path.resolve(path.dirname(absolute),m[1])).replaceAll('\\','/'));
  }
  for(const file of ['backend/pricing/wcd_identity_completion_execution_v2.mjs','backend/operations/wcd_identity_completion_outcome_v2.mjs',
    'scripts/workers/wcd_identity_completion_outcome_handlers_v2.mjs','scripts/workers/founder_outcome_workflow_executor_v1.mjs',
    'scripts/audits/wcd_identity_completion_execution_v2.mjs','scripts/contracts/certs/supabase-prod-ca-2021.crt','backend/pricing/tcgplayer_market_publication_policy_wcd_completion_v1.mjs',
    'backend/pricing/wcd_completion_candidate_evidence_v1.mjs','scripts/workers/tcgplayer_market_publication_worker_v1.mjs',
    'docs/CONTRACT_INDEX.md','docs/contracts/WCD_IDENTITY_COMPLETION_EXECUTION_V2.md',
    'docs/catalog/wcd_completion_v1/registry.json.gz','docs/catalog/wcd_completion_v1/schema525.json',
    'docs/catalog/wcd_completion_v1/legacy_number_adjudication.json','docs/catalog/wcd_identity_quote_scope_v2/products.original.json.gz','docs/catalog/wcd_identity_quote_scope_v2/prices.original.json.gz','docs/catalog/wcd_identity_quote_scope_v2/captured_source_scope.json.gz','docs/catalog/wcd_identity_quote_scope_v2/PROVENANCE.json','package-lock.json','backend/package-lock.json'])add(file);
  for(const pin of R.source_evidence_files){const file='docs/audits/master_index_world_championship_decks_v1/'+pin.file;add(file);assert.equal(seen.get(file).sha256,pin.sha256,'WCD_MASTER_EVIDENCE_CHANGED');}
  assert.equal(seen.get('docs/catalog/wcd_completion_v1/legacy_number_adjudication.json').sha256,R.number_adjudication_sha256);
  const files=[...seen.values()].sort((a,b)=>a.file.localeCompare(b.file));return {files,fingerprint:hash(files)};
}
export function freezeWcdIdentityCompletionExecutionPlanV2(basePlan,{sourceCommitSha=git('rev-parse','HEAD'),qualificationOnly=false}={}){
  assertWcdIdentityCompletionPlanV2(basePlan);assert.match(sourceCommitSha,/^[a-f0-9]{40}$/);
  const prepared=Date.parse(basePlan.observed_at),end=Math.min(prepared+86400000,Date.parse(basePlan.state_before.source_run.finished_at)+36*3600000);
  assert.ok(Number.isFinite(prepared)&&end>prepared);
  const p={version:WCD_IDENTITY_COMPLETION_EXECUTION_V2,project_ref:R.project_ref,source_commit_sha:sourceCommitSha,
    qualification_only:qualificationOnly,prepared_at:basePlan.observed_at,expires_at:new Date(end).toISOString(),
    registry_fingerprint:R.fingerprint,code_binding:wcdIdentityCompletionCodeBindingV2(),base_plan:basePlan,expected:basePlan.expected,
    exclusions:{existing_row_updates:0,parents:0,printings:0,reviews:0,owners:0,images:0,prices:0,publication:0,sequences:0,schema:0}};
  return {...p,fingerprint:hash(p)};
}
export function assertWcdIdentityCompletionExecutionPlanV2(plan,{checkCode=true}={}){
  assert.equal(plan?.version,WCD_IDENTITY_COMPLETION_EXECUTION_V2);const {fingerprint,...body}=plan;assert.equal(hash(body),fingerprint,'WCD_EXECUTION_PLAN_CHANGED');
  assertWcdIdentityCompletionPlanV2(plan.base_plan);assert.equal(plan.project_ref,R.project_ref);assert.equal(plan.registry_fingerprint,R.fingerprint);
  const expected=freezeWcdIdentityCompletionExecutionPlanV2(plan.base_plan,{sourceCommitSha:plan.source_commit_sha,qualificationOnly:plan.qualification_only});
  if(checkCode)same(plan,expected,'WCD_PRODUCER_OR_SCOPE_CHANGED');else same({...plan,code_binding:expected.code_binding,fingerprint:undefined},{...expected,fingerprint:undefined},'WCD_EXECUTION_SCOPE_CHANGED');
  assert.ok(Date.now()<Date.parse(plan.expires_at),'WCD_EXECUTION_PLAN_EXPIRED');return plan;
}
export function assertWcdIdentityCompletionCommittedSourceV2(plan){
  assertWcdIdentityCompletionExecutionPlanV2(plan);assert.equal(plan.qualification_only,false,'WCD_QUALIFICATION_PLAN_CANNOT_EXECUTE_PRODUCTION');
  assert.equal(git('rev-parse','HEAD'),plan.source_commit_sha);assert.equal(git('status','--porcelain','--untracked-files=no'),'','WCD_CLEAN_COMMITTED_SOURCE_REQUIRED');
  for(const pin of plan.code_binding.files)assert.equal(sha(execFileSync('git',['show','HEAD:'+pin.file],{cwd:root,maxBuffer:32e6})),pin.sha256,'WCD_SOURCE_NOT_COMMITTED:'+pin.file);
}
export function assertWcdIdentityCompletionReleaseV2(release,plan){
  assert.equal(release?.version,'WCD_IDENTITY_COMPLETION_SOURCE_RELEASE_V2');assert.equal(release.execution_commit,plan.source_commit_sha);
  assert.equal(release.code_fingerprint,plan.code_binding.fingerprint);
  for(const key of ['normal_commit_passed','normal_push_passed','hosted_checks_passed','exact_head_review_passed','merged_source_checks_passed','deployed_readback_passed'])assert.equal(release[key],true,'WCD_SOURCE_RELEASE_REQUIRED:'+key);
  assert.match(release.evidence_sha256??'',/^[a-f0-9]{64}$/,'WCD_SOURCE_RELEASE_EVIDENCE_REQUIRED');
}
export async function assertWcdIdentityCompletionDatabaseV2(c,{qualification=false}={}){
  const local=['127.0.0.1','localhost','::1','/tmp'].includes(c.connectionParameters?.host);
  const facts=(await rows(c,"select current_database() name,(select count(*)::int from public.card_prints) parents,(select count(*)::int from public.sets) sets,(select count(*)::int from public.card_print_traits) traits"))[0];
  assert.ok(facts.parents>=40000&&facts.sets>=150&&facts.traits>=5000,'WCD_CANONICAL_MATURITY_REQUIRED');
  if(qualification){assert.equal(local,true);assert.equal(facts.name,WCD_IDENTITY_COMPLETION_QUALIFICATION_DATABASE_V2);}
  else{assert.equal(local,false);assert.equal(c.connectionParameters?.host,'db.ycdxbpibncqcchqiihfz.supabase.co');assert.equal(facts.name,'postgres');assert.equal(c.connection?.stream?.authorized,true,'WCD_VERIFIED_PRODUCTION_TLS_REQUIRED');}
  return facts;
}
export async function assertWcdIdentityCompletionCommandV2(c,plan,authority,{stageKey,lock=true,qualification=false}={}){
  assert.ok(WCD_IDENTITY_COMPLETION_STAGE_KEYS_V2.includes(stageKey));await assertWcdIdentityCompletionDatabaseV2(c,{qualification});
  if(qualification){assert.equal(plan.qualification_only,true);assert.equal(authority?.qualification_database,WCD_IDENTITY_COMPLETION_QUALIFICATION_DATABASE_V2);return {command_id:'00000000-0000-4000-8000-000000000901',decision_id:'00000000-0000-4000-8000-000000000902',actor_user_id:'00000000-0000-4000-8000-000000000903',qualification_only:true};}
  assertWcdIdentityCompletionCommittedSourceV2(plan);assert.equal(authority?.headSha,plan.source_commit_sha);
  const record=(await rows(c,`select to_jsonb(c)command,to_jsonb(d)decision,to_jsonb(w)item from public.operations_commands c join public.founder_decisions d on d.id=c.decision_id join public.founder_work_items w on w.id=c.work_item_id where c.id=$1 ${lock?'for update of c,w':''}`,[authority.commandId]))[0];
  assert.ok(record,'WCD_ACTUAL_EXECUTION_COMMAND_REQUIRED');const {command,decision,item}=record;
  validateFounderOutcomeCommandV1(command,{headSha:authority.headSha,registry:FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});
  const workflow=command.frozen_scope?.plan_payload?.outcome_workflow;
  assert.equal(workflow?.workflow_key,'pokemon_wcd_identity_completion_v2');assert.equal(workflow.automatic_transient_retry,false);
  assert.deepEqual(workflow.stages.map(s=>s.stage_key),WCD_IDENTITY_COMPLETION_STAGE_KEYS_V2);
  for(const s of workflow.stages){assert.equal(s.handler_key,s.stage_key);assert.equal(s.max_attempts,1);assert.equal(s.expected_effects.execution_plan_fingerprint,plan.fingerprint);}
  assert.equal(workflow.stages[0].mode,'read_only');assert.equal(workflow.stages[1].mode,'canonical_write');assert.equal(workflow.stages[2].mode,'canonical_write');
  assertWcdIdentityCompletionReleaseV2(command.frozen_scope.scope?.source_release,plan);
  assert.ok(['leased','running'].includes(command.status));assert.equal(command.lease_token,authority.leaseToken);
  assert.equal(command.leased_by,'github-actions:founder-outcome-workflow-v1');assert.equal(command.attempt_count,1);assert.equal(command.max_attempts,1);assert.equal(Number(command.cost_ceiling_usd),0);
  assert.equal(item.command_policy?.execution_enabled,true);assert.equal(item.command_policy.max_attempts,1);assert.equal(item.requires_recent_auth,true);assert.equal(item.state,'running');assert.equal(item.version,decision.expected_version);
  assert.equal(decision.decision,'approve');assert.ok(!decision.note,'WCD_DECISION_NOTE_REQUIRES_RECONCILIATION');assert.equal(item.id,decision.work_item_id);
  assert.equal(item.plan_fingerprint,decision.expected_fingerprint);assert.equal(item.plan_fingerprint,command.plan_fingerprint);
  same(item.plan_payload,command.frozen_scope.plan_payload,'WCD_APPROVED_OUTCOME_CHANGED');same(item.scope,command.frozen_scope.scope,'WCD_APPROVED_SCOPE_CHANGED');same(item.exclusions,command.frozen_scope.exclusions,'WCD_APPROVED_EXCLUSIONS_CHANGED');
  assert.ok(Date.parse(command.lease_expires_at)>Date.now()&&Date.parse(command.execution_deadline_at)>Date.now());
  assert.ok(Date.parse(decision.created_at)>=Date.parse(plan.prepared_at)&&Date.parse(decision.created_at)<=Date.now()+300000);assert.ok(Date.parse(command.execution_deadline_at)<=Date.parse(plan.expires_at));
  const founders=await rows(c,"select distinct u.id from auth.users u join public.user_entitlements e on e.user_id=u.id or(e.user_id is null and lower(e.email)=lower(u.email)) where e.is_active and e.role='founder'");assert.equal(founders.length,1);assert.equal(founders[0].id,decision.actor_user_id);
  const receipts=await rows(c,'select to_jsonb(t) row from public.operations_outcome_workflow_stage_receipts t where command_id=$1 order by id',[command.id]);
  assertCompletionStageReceiptsV1({receipts:receipts.map(r=>r.row),workflow,stageKey,commandId:command.id,planFingerprint:plan.fingerprint,rollbackStageKey:'rollback_wcd_identity_completion_v2'});
  return {command_id:command.id,decision_id:decision.id,actor_user_id:decision.actor_user_id,qualification_only:false};
}
function auditFor(plan,decision){const a=structuredClone(plan.base_plan.audit);a.payload.execution_authority={version:WCD_IDENTITY_COMPLETION_EXECUTION_V2,plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_binding.fingerprint,source_commit_sha:plan.source_commit_sha,...decision};return a;}
function classify(plan,state,decision){
  const s=structuredClone(state);if(s.audit.length){const a=s.audit[0],expected=auditFor(plan,decision);same(Object.fromEntries(Object.keys(expected).map(k=>[k,a[k]])),expected,'WCD_EXECUTION_AUDIT_CHANGED');s.audit[0].payload=plan.base_plan.audit.payload;}
  return classifyWcdIdentityCompletionStateV2(plan.base_plan,s);
}
export async function readWcdIdentityCompletionExecutionOutcomeV2(c,plan,decision){
  // Commit reconciliation proves persisted effects. A later source refresh is
  // diagnostic here; it cannot authorize another write or create a new quote.
  assertWcdIdentityCompletionPlanV2(plan.base_plan);const {fingerprint,...body}=plan;assert.equal(hash(body),fingerprint,'WCD_READBACK_PLAN_CHANGED');await assertWcdIdentityCompletionIdleConnectionV2(c);
  await c.query('begin isolation level repeatable read read only');try{
    await c.query("set local timezone='UTC'");assert.equal((await rows(c,"select current_setting('transaction_read_only') value"))[0].value,'on','WCD_READBACK_REQUIRES_READ_ONLY_TRANSACTION');assertWcdCompletionSchemaV1(await readWcdCompletionSchemaV1(c));const s=await readWcdIdentityCompletionStateV2(c);
    const sorted=rs=>[...rs].sort((a,b)=>String(a.id).localeCompare(String(b.id))),equalRows=(a,b,label)=>same(sorted(a),sorted(b),label);
    assert.ok(s.sanity.card_prints>=40000&&s.sanity.sets>=150&&s.sanity.traits>=5000);
    for(const [key,expected]of [['parents',R.protected_parents],['parent_projections',R.expected_parent_projections],['printings',R.protected_printings],['reviews',R.protected_reviews],['identity_aliases',R.protected_identity_aliases]])equalRows(s[key],expected,'WCD_COMMIT_PROTECTED_DRIFT:'+key);
    assert.equal(s.printing_mappings.length,0);assert.equal(s.original_v1_audit.length,0,'WCD_V2_ORIGINAL_V1_AUDIT_CHANGED');const phase=s.identities.length===24&&s.parent_mappings.length===24?'before':'exact';
    const identityKeys=['id','card_print_id','identity_domain','set_code_identity','printed_number','normalized_printed_name','source_name_raw','identity_payload','identity_key_version','identity_key_hash','is_active'],identity=r=>Object.fromEntries(identityKeys.map(k=>[k,r[k]]));
    equalRows(s.identities.map(identity),(phase==='exact'?[...R.protected_pilot_identity_rows,...R.identities]:R.protected_pilot_identity_rows).map(identity),'WCD_COMMIT_IDENTITIES_CHANGED');
    equalRows(s.identities.filter(i=>R.protected_pilot_identity_rows.some(p=>p.id===i.id)),R.protected_pilot_identity_rows,'WCD_COMMIT_PILOT_CHANGED');
    equalRows(s.global_identity_hash_matches.map(identity),phase==='exact'?R.identities:[],'WCD_COMMIT_IDENTITY_COLLISION');
    equalRows(s.parent_mappings,phase==='exact'?[...R.protected_pilot_mapping_rows,...plan.base_plan.mappings]:R.protected_pilot_mapping_rows,'WCD_COMMIT_MAPPINGS_CHANGED');
    if(phase==='before')assert.equal(s.audit.length,0);else{assert.equal(s.audit.length,1);const expected=auditFor(plan,decision);same(Object.fromEntries(Object.keys(expected).map(k=>[k,s.audit[0][k]])),expected,'WCD_COMMIT_AUDIT_CHANGED');}
    await c.query('rollback');return {state:phase,fingerprint:stateFingerprint(s),read_only:true,execution_source_run_id:plan.base_plan.state_before.source_run.id,current_source_run_id:s.source_run.id,current_market_eligibility_proven:false};
  }catch(e){await c.query('rollback').catch(()=>{});throw e;}
}
async function transaction({client:c,independentClient,plan,authority,mode,beforeCommit=async()=>{},qualification=false,fault=null}){
  assert.ok(['preflight','rollback','apply','readback'].includes(mode));assertWcdIdentityCompletionExecutionPlanV2(plan);assert.equal(plan.qualification_only,qualification);assert.ok(!fault||(qualification&&['duplicate_audit','printing_drift'].includes(fault)));
  await assertWcdIdentityCompletionIdleConnectionV2(c);await assertWcdIdentityCompletionDatabaseV2(c,{qualification});if(!qualification)assertWcdIdentityCompletionCommittedSourceV2(plan);
  if(['rollback','apply'].includes(mode)&&!qualification)assert.ok(independentClient&&independentClient!==c,'WCD_INDEPENDENT_CONNECTION_REQUIRED');
  const write=['rollback','apply'].includes(mode),locks=[],proof={version:WCD_IDENTITY_COMPLETION_EXECUTION_V2,mode,plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_binding.fingerprint,qualification_only:qualification,writes:{identity_inserts:0,parent_mapping_inserts:0,raw_inserts:0},committed:false,commit_attempted:false,commit_uncertain:false,rollback_proven:false,automatic_retry_allowed:false};let begun=false;
  try{
    if(write)for(const key of ['grookai:tcgcsv:current:v1','tcgplayer_market_publication_v1']){assert.equal((await rows(c,'select pg_try_advisory_lock(hashtext($1)) acquired',[key]))[0].acquired,true,'WCD_COMPETING_SOURCE_OR_PUBLICATION_WRITER');locks.push(key);}
    await c.query('begin isolation level serializable'+(write?'':' read only'));begun=true;await c.query("set local timezone='UTC'");assert.equal((await rows(c,"select current_setting('transaction_read_only') value"))[0].value,write?'off':'on','WCD_TRANSACTION_MODE_REQUIRED');await c.query("set local lock_timeout='5s'");await c.query("set local statement_timeout='60s'");
    if(write)await c.query('lock table public.card_print_identity,public.external_mappings,public.raw_imports in share row exclusive mode');
    const stageKey=mode==='apply'?'apply_wcd_identity_completion_v2':mode==='rollback'?'rollback_wcd_identity_completion_v2':'verify_wcd_identity_completion_v2';
    const decision=await assertWcdIdentityCompletionCommandV2(c,plan,authority,{stageKey,lock:write,qualification});proof.authority=decision;
    assertWcdCompletionSchemaV1(await readWcdCompletionSchemaV1(c));const before=await readWcdIdentityCompletionStateV2(c);proof.before=classify(plan,before,decision);proof.before_state_fingerprint=stateFingerprint(before);
    if(mode==='readback')assert.equal(proof.before,'exact');
    const preservationContext=write?await readM6aTransactionPreservationV2(c):null;
    if(write&&proof.before==='before'){
      await assertWarehouseTransactionContextV1(c,{serializable:true});
      const expected=plan.expected,audit=auditFor(plan,decision),insertAudit=()=>c.query('insert into public.raw_imports(id,source,status,notes,payload)values($1::bigint,$2,$3,$4,$5::jsonb)',[audit.id,audit.source,audit.status,audit.notes,JSON.stringify(audit.payload)]);
      await assertExecuteCanonWriteV1({execution_name:'wcd_identity_completion_execution_v2',payload_snapshot:{plan_fingerprint:plan.fingerprint,expected},contract_assertions:[],write_target:c,audit_target:c,ledger_target:c,transaction_control:'external',actor_type:'founder',actor_id:decision.actor_user_id,source_worker:WCD_IDENTITY_COMPLETION_EXECUTION_V2,
        proofs:[{contract_name:'WCD_IDENTITY_COMPLETION_EXECUTION_V2',async run(client){assertWcdCompletionSchemaV1(await readWcdCompletionSchemaV1(client));const after=await readWcdIdentityCompletionStateV2(client);assert.equal(classify(plan,after,decision),'exact');proof.native_transaction_preservation=await assertM6aTransactionPreservationV2(client,preservationContext,{inserts:{raw_imports:1,card_print_identity:1920,external_mappings:1617}});return {ok:true};}}],
        async write(client){
          proof.writes.raw_inserts=(await insertAudit()).rowCount;
          proof.writes.identity_inserts=(await client.query('insert into public.card_print_identity(id,card_print_id,identity_domain,set_code_identity,printed_number,normalized_printed_name,source_name_raw,identity_payload,identity_key_version,identity_key_hash,is_active)select id,card_print_id,identity_domain,set_code_identity,printed_number,normalized_printed_name,source_name_raw,identity_payload,identity_key_version,identity_key_hash,is_active from jsonb_populate_recordset(null::public.card_print_identity,$1::jsonb)',[JSON.stringify(plan.base_plan.identities)])).rowCount;
          proof.writes.parent_mapping_inserts=(await client.query('insert into public.external_mappings(id,card_print_id,source,external_id,meta,synced_at,active)select id,card_print_id,source,external_id,meta,synced_at,active from jsonb_populate_recordset(null::public.external_mappings,$1::jsonb)',[JSON.stringify(plan.base_plan.mappings)])).rowCount;
          same(proof.writes,expected,'WCD_EXACT_INSERT_COUNTS_REQUIRED');if(fault==='duplicate_audit')await insertAudit();if(fault==='printing_drift')await client.query("update public.card_printings set image_note='LOCAL_FAULT'where id=$1::uuid",[R.targets[0].expected_printing.id]);
        }});
    }
    assertWcdIdentityCompletionExecutionPlanV2(plan);if(!qualification)await assertWcdIdentityCompletionCommandV2(c,plan,authority,{stageKey,lock:write});
    const proposed={...proof,readback_state:proof.before==='exact'||write?'exact':proof.before};await beforeCommit(proposed);
    assertWcdIdentityCompletionExecutionPlanV2(plan);
    assertWcdCompletionSchemaV1(await readWcdCompletionSchemaV1(c));
    const finalState=await readWcdIdentityCompletionStateV2(c);
    assert.equal(classify(plan,finalState,decision),write?'exact':proof.before,'WCD_V2_LATE_COMPLETE_OUTCOME_DRIFT');
    if(write)proof.native_transaction_preservation=await assertM6aTransactionPreservationV2(c,preservationContext,{inserts:proof.before==='before'?{raw_imports:1,card_print_identity:1920,external_mappings:1617}:{}});
    if(!qualification)await assertWcdIdentityCompletionCommandV2(c,plan,authority,{stageKey,lock:write});
    if(mode==='apply'){proof.commit_attempted=true;assert.equal((await c.query('commit')).command,'COMMIT','WCD_COMMIT_ACKNOWLEDGEMENT_REQUIRED');proof.committed=true;begun=false;}
    else{assert.equal((await c.query('rollback')).command,'ROLLBACK');begun=false;if(mode==='rollback'){const restored=await readWcdIdentityCompletionExecutionOutcomeV2(c,plan,decision);assert.equal(restored.state,proof.before);assert.equal(restored.fingerprint,stateFingerprint(before));proof.rollback_proven=true;}}
    if(independentClient){const readback=await readWcdIdentityCompletionExecutionOutcomeV2(independentClient,plan,decision);assert.equal(readback.state,mode==='apply'?'exact':proof.before);proof.independent_readback=readback;}
    proof.reconciled=true;proof.finished_at=new Date().toISOString();return proof;
  }catch(error){if(proof.commit_attempted&&!proof.committed){proof.committed=null;proof.commit_uncertain=true;}else if(begun){try{assert.equal((await c.query('rollback')).command,'ROLLBACK');proof.rollback_proven=true;}catch{proof.rollback_uncertain=true;}}error.execution=proof;throw error;
  }finally{for(const key of locks.reverse())await c.query('select pg_advisory_unlock(hashtext($1))',[key]).catch(()=>{});}
}
export function runWcdIdentityCompletionExecutionV2(options){
  assert.ok(!Object.hasOwn(options,'beforeCommit'),'WCD_V2_PRODUCTION_CALLBACK_FORBIDDEN');
  assert.ok(!Object.hasOwn(options,'fault'),'WCD_V2_PRODUCTION_FAULT_FORBIDDEN');
  const beforeCommit=createM6aCommitReceiptWriterV2({outDir:options.outDir,mode:options.mode});
  return transaction({...options,beforeCommit,qualification:false,fault:null});
}
export function qualifyWcdIdentityCompletionExecutionV2(options){return transaction({...options,qualification:true});}
export async function reconcileWcdIdentityCompletionExecutionFailureV2(audit,plan,error,{mode}={}){
  const execution=error.execution;assert.ok(execution&&execution.authority,'WCD_DURABLE_EXECUTION_CONTEXT_REQUIRED');
  assert.equal(execution.plan_fingerprint,plan.fingerprint);assert.ok(['apply','rollback'].includes(mode));
  const outcome=await readWcdIdentityCompletionExecutionOutcomeV2(audit,plan,execution.authority);
  if(mode==='apply'){
    assert.ok(execution.commit_uncertain===true||execution.committed===true,'WCD_COMMIT_ATTEMPT_REQUIRED');assert.equal(outcome.state,'exact');
    return {...execution,committed:true,commit_uncertain:false,original_commit_response_lost:execution.commit_uncertain===true,
      independent_readback:outcome,reconciled:true,reconciled_without_writes:true,automatic_retry_allowed:false,finished_at:new Date().toISOString()};
  }
  assert.equal(execution.commit_attempted,false);assert.equal(outcome.state,execution.before);assert.equal(outcome.fingerprint,execution.before_state_fingerprint,'WCD_WHOLE_ROLLBACK_NOT_PROVEN');
  return {...execution,committed:false,rollback_proven:true,rollback_uncertain:false,independent_readback:outcome,
    reconciled:true,reconciled_without_writes:true,automatic_retry_allowed:false,finished_at:new Date().toISOString()};
}

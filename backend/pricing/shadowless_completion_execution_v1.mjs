import assert from 'node:assert/strict';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {assertExecuteCanonWriteV1} from '../lib/contracts/execute_canon_write_v1.mjs';
import {assertWarehouseTransactionContextV1} from '../warehouse/transaction_context_v1.mjs';
import {SHADOWLESS_COMPLETION_REGISTRY_V1 as R,assertShadowlessSourcePairV1} from './shadowless_completion_v1.mjs';
import {readShadowlessCompletionStateV1} from './shadowless_completion_state_v1.mjs';
import {readWcdCompletionSchemaV1} from './wcd_completion_schema_v1.mjs';
import {assertShadowlessCompletionPlanV1,assertShadowlessCompletionSchemaV1,shadowlessCompletionAuditV1,classifyShadowlessCompletionStateV1} from './shadowless_completion_plan_v1.mjs';
import {SHADOWLESS_COMPLETION_EXECUTION_V1,assertShadowlessCompletionExecutionPlanV1,assertShadowlessCompletionCommittedSourceV1,assertShadowlessCompletionIdleConnectionV1,assertShadowlessCompletionDatabaseV1,assertShadowlessCompletionCommandV1} from './shadowless_completion_execution_authority_v1.mjs';
export * from './shadowless_completion_execution_authority_v1.mjs';

const sorted=rs=>[...rs].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
const inserted=s=>({identities:sorted(s.identities),mappings:sorted(s.mapping_id_collisions),audit:s.audit});
// Global maturity counts may grow independently. Every target and source fact
// remains part of the comparison; only these three aggregate counters vary.
const stateFingerprint=s=>hash({...s,sanity:{parents:s.sanity.parents,sets:s.sanity.sets,traits:s.sanity.traits}});
function context(plan,decision){return {version:SHADOWLESS_COMPLETION_EXECUTION_V1,plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_binding.fingerprint,source_commit_sha:plan.source_commit_sha,...decision};}
function fresh(s){for(const t of R.targets){const p=s.source_products.find(p=>p.product_id===t.product_id),q=s.source_quotes.find(q=>q.product_id===t.product_id&&q.subtype_name===t.source_subtype);assertShadowlessSourcePairV1(p,q,s.source_run,s.source_artifacts.find(a=>a.id===q?.source_artifact_id),{now:Date.now()});}}
function classify(plan,s,decision,options={}){
  const phase=classifyShadowlessCompletionStateV1(plan.base_plan,s,context(plan,decision),options);
  if(phase==='exact'){const time=Date.parse(s.audit[0].ingested_at);assert.ok(time>=Date.parse(plan.prepared_at)&&time<=Date.parse(plan.expires_at),'SHADOWLESS_AUDIT_OUTSIDE_EXECUTION_WINDOW');}
  return phase;
}
export async function readShadowlessCompletionExecutionOutcomeV1(c,plan,decision,{expectedAfter=null}={}){
  // Historical acknowledgement reconciliation does not grant fresh market or
  // write authority. An expired plan can still identify its own durable rows.
  const {fingerprint,...body}=plan;assert.equal(hash(body),fingerprint,'SHADOWLESS_READBACK_PLAN_CHANGED');assertShadowlessCompletionPlanV1(plan.base_plan);
  assert.equal(plan.version,SHADOWLESS_COMPLETION_EXECUTION_V1);assert.equal(plan.project_ref,R.project_ref);assert.equal(plan.registry_fingerprint,R.fingerprint);
  await assertShadowlessCompletionIdleConnectionV1(c);await assertShadowlessCompletionDatabaseV1(c,{qualification:plan.qualification_only});
  await c.query('begin isolation level repeatable read read only');try{
    await c.query("set local timezone='UTC'");assertShadowlessCompletionSchemaV1(await readWcdCompletionSchemaV1(c));
    const s=await readShadowlessCompletionStateV1(c),phase=classify(plan,s,decision,{historical:true,expectedAfter});
    await c.query('rollback');return {state:phase,fingerprint:stateFingerprint(s),read_only:true,full_inserted_rows:phase==='exact'?inserted(s):null,execution_source_run_id:plan.base_plan.state_before.source_run.id,current_source_run_id:s.source_run.id,current_market_eligibility_proven:false};
  }catch(e){await c.query('rollback').catch(()=>{});throw e;}
}
async function transaction({client:c,independentClient,plan,authority,mode,beforeCommit=async()=>{},qualification=false}){
  assert.ok(['preflight','rollback','apply','readback'].includes(mode));assertShadowlessCompletionExecutionPlanV1(plan);assert.equal(plan.qualification_only,qualification);
  await assertShadowlessCompletionIdleConnectionV1(c);await assertShadowlessCompletionDatabaseV1(c,{qualification});if(!qualification)assertShadowlessCompletionCommittedSourceV1(plan);
  const write=['rollback','apply'].includes(mode);if(write)assert.ok(independentClient&&independentClient!==c,'SHADOWLESS_INDEPENDENT_CONNECTION_REQUIRED');
  if(independentClient){await assertShadowlessCompletionIdleConnectionV1(independentClient);await assertShadowlessCompletionDatabaseV1(independentClient,{qualification});}
  const locks=[],proof={version:SHADOWLESS_COMPLETION_EXECUTION_V1,mode,plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_binding.fingerprint,qualification_only:qualification,writes:{identity_inserts:0,parent_mapping_inserts:0,raw_inserts:0},committed:false,commit_attempted:false,commit_uncertain:false,rollback_proven:false,automatic_retry_allowed:false};let begun=false;
  try{
    if(write)for(const key of ['grookai:tcgcsv:current:v1','tcgplayer_market_publication_v1']){assert.equal((await c.query('select pg_try_advisory_lock(hashtext($1)) acquired',[key])).rows[0].acquired,true,'SHADOWLESS_COMPETING_SOURCE_OR_PUBLICATION_WRITER');locks.push(key);}
    await c.query('begin isolation level serializable'+(write?'':' read only'));begun=true;await c.query("set local timezone='UTC'");await c.query("set local lock_timeout='5s'");await c.query("set local statement_timeout='60s'");
    assert.equal((await c.query("select current_setting('transaction_read_only') value")).rows[0].value,write?'off':'on');
    if(write)await c.query('lock table public.card_print_identity,public.external_mappings,public.raw_imports in share row exclusive mode');
    const stageKey=mode==='apply'?'apply_shadowless_completion_v1':mode==='rollback'?'rollback_shadowless_completion_v1':'verify_shadowless_completion_v1';
    const decision=await assertShadowlessCompletionCommandV1(c,plan,authority,{stageKey,lock:write,qualification});proof.authority=decision;
    assertShadowlessCompletionSchemaV1(await readWcdCompletionSchemaV1(c));const before=await readShadowlessCompletionStateV1(c);fresh(before);proof.before=classify(plan,before,decision);proof.before_state_fingerprint=stateFingerprint(before);
    if(mode==='readback')assert.equal(proof.before,'exact');
    if(write&&proof.before==='before'){
      await assertWarehouseTransactionContextV1(c,{serializable:true});const audit=shadowlessCompletionAuditV1(plan.base_plan,context(plan,decision));
      await assertExecuteCanonWriteV1({execution_name:'shadowless_completion_execution_v1',payload_snapshot:{plan_fingerprint:plan.fingerprint,expected:plan.expected},contract_assertions:[],write_target:c,audit_target:c,ledger_target:c,transaction_control:'external',actor_type:'founder',actor_id:decision.actor_user_id,source_worker:SHADOWLESS_COMPLETION_EXECUTION_V1,
        proofs:[{contract_name:'SHADOWLESS_COMPLETION_EXECUTION_V1',async run(client){assertShadowlessCompletionSchemaV1(await readWcdCompletionSchemaV1(client));assert.equal(classify(plan,await readShadowlessCompletionStateV1(client),decision),'exact');return {ok:true};}}],
        async write(client){
          proof.writes.raw_inserts=(await client.query('insert into public.raw_imports(id,source,status,notes,payload)values($1::bigint,$2,$3,$4,$5::jsonb)',[audit.id,audit.source,audit.status,audit.notes,JSON.stringify(audit.payload)])).rowCount;
          for(const [table,records,countKey]of [['card_print_identity',plan.base_plan.identities,'identity_inserts'],['external_mappings',plan.base_plan.mappings,'parent_mapping_inserts']]){const cols=Object.keys(records[0]).join(',');proof.writes[countKey]=(await client.query('insert into public.'+table+'('+cols+')select '+cols+' from jsonb_populate_recordset(null::public.'+table+',$1::jsonb)',[JSON.stringify(records)])).rowCount;}
          assert.deepEqual(proof.writes,plan.expected,'SHADOWLESS_EXACT_INSERT_COUNTS_REQUIRED');
        }});
    }
    proof.expected_after=inserted(await readShadowlessCompletionStateV1(c));await beforeCommit({...proof,readback_state:write||proof.before==='exact'?'exact':'before'});
    // The receipt callback cannot introduce a late source, target, schema or
    // authority change after the final proof.
    assertShadowlessCompletionExecutionPlanV1(plan);await assertShadowlessCompletionCommandV1(c,plan,authority,{stageKey,lock:write,qualification});
    assertShadowlessCompletionSchemaV1(await readWcdCompletionSchemaV1(c));const final=await readShadowlessCompletionStateV1(c);fresh(final);assert.equal(classify(plan,final,decision,{expectedAfter:write||proof.before==='exact'?proof.expected_after:null}),write?'exact':proof.before);
    if(mode==='apply'){proof.commit_attempted=true;assert.equal((await c.query('commit')).command,'COMMIT','SHADOWLESS_COMMIT_ACKNOWLEDGEMENT_REQUIRED');begun=false;proof.committed=true;}
    else{assert.equal((await c.query('rollback')).command,'ROLLBACK');begun=false;}
    if(independentClient){const readback=await readShadowlessCompletionExecutionOutcomeV1(independentClient,plan,decision,{expectedAfter:mode==='apply'||proof.before==='exact'?proof.expected_after:null});assert.equal(readback.state,mode==='apply'?'exact':proof.before);if(mode==='rollback')assert.equal(readback.fingerprint,proof.before_state_fingerprint,'SHADOWLESS_WHOLE_ROLLBACK_NOT_PROVEN');proof.independent_readback=readback;}
    if(mode==='rollback')proof.rollback_proven=true;proof.reconciled=true;proof.finished_at=new Date().toISOString();return proof;
  }catch(error){if(proof.commit_attempted&&!proof.committed){proof.committed=null;proof.commit_uncertain=true;}else if(begun){try{assert.equal((await c.query('rollback')).command,'ROLLBACK');proof.rollback_proven=true;}catch{proof.rollback_uncertain=true;}}error.execution=proof;throw error;}
  finally{for(const key of locks.reverse())await c.query('select pg_advisory_unlock(hashtext($1))',[key]).catch(()=>{});}
}
export function runShadowlessCompletionExecutionV1(options){return transaction({...options,qualification:false});}
export function qualifyShadowlessCompletionExecutionV1(options){return transaction({...options,qualification:true});}
export async function reconcileShadowlessCompletionExecutionFailureV1(audit,plan,error,{mode}={}){
  const execution=error.execution;assert.ok(execution?.authority,'SHADOWLESS_DURABLE_EXECUTION_CONTEXT_REQUIRED');assert.equal(execution.plan_fingerprint,plan.fingerprint);assert.ok(['apply','rollback'].includes(mode));
  const outcome=await readShadowlessCompletionExecutionOutcomeV1(audit,plan,execution.authority,{expectedAfter:mode==='apply'?execution.expected_after:null});
  if(mode==='apply'){assert.ok(execution.commit_uncertain===true||execution.committed===true,'SHADOWLESS_COMMIT_ATTEMPT_REQUIRED');assert.equal(outcome.state,'exact');return {...execution,committed:true,commit_uncertain:false,original_commit_response_lost:execution.commit_uncertain===true,independent_readback:outcome,reconciled:true,reconciled_without_writes:true,automatic_retry_allowed:false,finished_at:new Date().toISOString()};}
  assert.equal(execution.commit_attempted,false);assert.equal(outcome.state,execution.before);assert.equal(outcome.fingerprint,execution.before_state_fingerprint,'SHADOWLESS_WHOLE_ROLLBACK_NOT_PROVEN');return {...execution,committed:false,rollback_proven:true,rollback_uncertain:false,independent_readback:outcome,reconciled:true,reconciled_without_writes:true,automatic_retry_allowed:false,finished_at:new Date().toISOString()};
}

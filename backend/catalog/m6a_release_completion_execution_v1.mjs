import assert from 'node:assert/strict';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
import {M6A_PARENT_REGISTRY_V1 as R,M6A_REFERENCE_SOURCE_V1 as S} from './m6a_parent_admission_v1.mjs';
import {assertM6aParentCurrentSourceV1} from './m6a_parent_qualification_v1.mjs';
import {proposeM6aReleaseCompletionV1,readM6aReleaseStateV1,classifyM6aReleaseStateV1,protectM6aReleasePriorRowsV1,assertM6aReleaseNativeHashesV1} from './m6a_release_completion_v1.mjs';
import {readM6aReleaseSchemaV1} from './m6a_release_schema_v1.mjs';
import {assertM6aReleaseCompletionPlanV1,assertM6aReleaseSchemaPinV1} from './m6a_release_execution_plan_v1.mjs';
import {assertExecuteCanonWriteV1} from '../lib/contracts/execute_canon_write_v1.mjs';
import {assertWarehouseTransactionContextV1} from '../warehouse/transaction_context_v1.mjs';
import {M6A_RELEASE_COMPLETION_EXECUTION_V1,assertM6aReleaseCompletionExecutionPlanV1,assertM6aReleaseCompletionCommittedSourceV1,assertM6aReleaseCompletionIdleConnectionV1,assertM6aReleaseCompletionDatabaseV1,assertM6aReleaseCompletionCommandV1} from './m6a_release_completion_execution_authority_v1.mjs';
export * from './m6a_release_completion_execution_authority_v1.mjs';

const same=(a,b,m)=>assert.equal(hash(a),hash(b),m),qi=v=>{assert.match(v,/^[a-z0-9_]+$/);return '"'+v+'"';};
function scoped(plan,decision){const p=proposeM6aReleaseCompletionV1();return{...p,raw:{...p.raw,payload:{...p.raw.payload,execution_context:{version:M6A_RELEASE_COMPLETION_EXECUTION_V1,plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_binding.fingerprint,source_commit_sha:plan.source_commit_sha,...decision}}}};}
async function outcome(c,plan,decision,{fresh=false,expectedAfter=null,enforcePrior=true}={}){
 const p=scoped(plan,decision),schema=assertM6aReleaseSchemaPinV1(await readM6aReleaseSchemaV1(c));await assertM6aReleaseNativeHashesV1(c,p);
 if(enforcePrior){assert.ok(Array.isArray(decision.prior_rows)&&decision.prior_rows.length>=415,'M6A_RELEASE_TRANSACTION_PRIOR_INVENTORY_REQUIRED');same(await protectM6aReleasePriorRowsV1(c,p),decision.prior_rows,'M6A_RELEASE_PRIOR_ROWS_OR_SEQUENCES_CHANGED');}
 if(fresh)await assertM6aParentCurrentSourceV1(c);const state=await readM6aReleaseStateV1(c,p),phase=await classifyM6aReleaseStateV1(c,state,p,schema);
 if(phase==='exact'){const time=Date.parse(state.raw_imports[0].ingested_at);assert.ok(time>=Date.parse(plan.prepared_at)&&time<=Date.parse(plan.expires_at),'M6A_RELEASE_AUDIT_OUTSIDE_WINDOW');}if(expectedAfter)same(state,expectedAfter,'M6A_RELEASE_FULL_DURABLE_OUTCOME_CHANGED');return{phase,state};
}
export async function readM6aReleaseCompletionExecutionOutcomeV1(c,plan,decision,{expectedAfter=null}={}){
 const {fingerprint,...body}=plan;assert.equal(hash(body),fingerprint,'M6A_RELEASE_READBACK_PLAN_CHANGED');assertM6aReleaseCompletionPlanV1(plan.base_plan);assert.equal(plan.version,M6A_RELEASE_COMPLETION_EXECUTION_V1);assert.equal(plan.project_ref,R.project_ref);assert.equal(plan.registry_fingerprint,proposeM6aReleaseCompletionV1().scope_fingerprint);
 await assertM6aReleaseCompletionIdleConnectionV1(c);await assertM6aReleaseCompletionDatabaseV1(c,{qualification:plan.qualification_only});await c.query('begin isolation level repeatable read read only');
 try{const {phase,state}=await outcome(c,plan,decision,{expectedAfter,enforcePrior:false});await c.query('rollback');return{state:phase,fingerprint:hash(state),read_only:true,full_inserted_rows:phase==='exact'?state:null,execution_source_run_id:S.source_run.id,current_market_eligibility_proven:false,prior_row_conservation_rechecked_after_transaction:false};}catch(e){await c.query('rollback').catch(()=>{});throw e;}
}
async function transaction({client:c,independentClient,plan,authority,mode,beforeCommit=async()=>{},qualification=false}){
 assert.ok(['preflight','rollback','apply','readback'].includes(mode));assertM6aReleaseCompletionExecutionPlanV1(plan);assert.equal(plan.qualification_only,qualification);await assertM6aReleaseCompletionIdleConnectionV1(c);await assertM6aReleaseCompletionDatabaseV1(c,{qualification});if(!qualification)assertM6aReleaseCompletionCommittedSourceV1(plan);
 const write=['rollback','apply'].includes(mode);if(write)assert.ok(independentClient&&independentClient!==c,'M6A_RELEASE_INDEPENDENT_CONNECTION_REQUIRED');if(independentClient){await assertM6aReleaseCompletionIdleConnectionV1(independentClient);await assertM6aReleaseCompletionDatabaseV1(independentClient,{qualification});}
 const programme=proposeM6aReleaseCompletionV1(),locks=[],proof={version:M6A_RELEASE_COMPLETION_EXECUTION_V1,mode,plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_binding.fingerprint,qualification_only:qualification,writes:Object.fromEntries(Object.keys(programme.expected).map(k=>[k,0])),existing_set_metadata_updates:0,committed:false,commit_attempted:false,commit_uncertain:false,rollback_proven:false,automatic_retry_allowed:false};let begun=false;
 try{
  if(write)for(const key of['grookai:tcgcsv:current:v1','tcgplayer_market_publication_v1']){assert.equal((await c.query('select pg_try_advisory_lock(hashtext($1)) acquired',[key])).rows[0].acquired,true,'M6A_RELEASE_COMPETING_SOURCE_OR_PUBLICATION_WRITER');locks.push(key);}
  await c.query('begin isolation level serializable'+(write?'':' read only'));begun=true;await c.query("set local timezone='UTC'");await c.query("set local lock_timeout='5s'");await c.query("set local statement_timeout='120s'");assert.equal((await c.query("select current_setting('transaction_read_only') value")).rows[0].value,write?'off':'on');
  if(write)await c.query('lock table '+['sets','raw_imports',...Object.keys(programme.records)].map(t=>'public.'+qi(t)).join(',')+' in share row exclusive mode');
  const stageKey=mode==='apply'?'apply_m6a_release_completion_v1':mode==='rollback'?'rollback_m6a_release_completion_v1':'verify_m6a_release_completion_v1',authorized=await assertM6aReleaseCompletionCommandV1(c,plan,authority,{stageKey,lock:write,qualification}),decision={...authorized,prior_rows:await protectM6aReleasePriorRowsV1(c,programme)};proof.authority=decision;
  const before=await outcome(c,plan,decision,{fresh:true});proof.before=before.phase;proof.before_state_fingerprint=hash(before.state);if(mode==='readback')assert.equal(proof.before,'exact');
  const p=scoped(plan,decision),schema=plan.base_plan.schema,prove=async client=>{const actual=await outcome(client,plan,decision,{fresh:true});assert.equal(actual.phase,'exact');return{ok:true};};
  if(write&&proof.before==='before'){
   await assertWarehouseTransactionContextV1(c,{serializable:true});
   await assertExecuteCanonWriteV1({execution_name:'m6a_release_completion_execution_v1',payload_snapshot:{plan_fingerprint:plan.fingerprint,expected:plan.expected},contract_assertions:[],write_target:c,audit_target:c,ledger_target:c,transaction_control:'external',actor_type:'founder',actor_id:decision.actor_user_id,source_worker:M6A_RELEASE_COMPLETION_EXECUTION_V1,proofs:[{contract_name:'M6A_RELEASE_COMPLETION_V1',run:prove}],async write(client){
    const a=p.raw;proof.writes.raw_imports=(await client.query('insert into public.raw_imports(id,source,status,notes,payload)values($1::bigint,$2,$3,$4,$5::jsonb)',[a.id,a.source,a.status,a.notes,JSON.stringify(a.payload)])).rowCount;
    proof.existing_set_metadata_updates=(await client.query('update public.sets set printed_total=$2,printed_set_abbrev=$3,release_date=$4::date,updated_at=(select ingested_at from public.raw_imports where id=$5::bigint)where id=$1',[R.existing_set_before.id,R.set_metadata_patch.printed_total,R.set_metadata_patch.printed_set_abbrev,R.set_metadata_patch.release_date,a.id])).rowCount;assert.equal(proof.existing_set_metadata_updates,1);
    for(const[t,data]of Object.entries(p.records)){const columns=Object.keys(data[0]).filter(k=>schema.tables[t].columns.find(c=>c.column_name===k)?.is_generated==='NEVER');assert.ok(columns.every(k=>schema.tables[t].columns.some(c=>c.column_name===k&&c.is_identity==='NO')));const list=columns.map(qi).join(',');proof.writes[t]=(await client.query('insert into public.'+qi(t)+'('+list+')select '+list+' from jsonb_populate_recordset(null::public.'+qi(t)+',$1::jsonb)',[JSON.stringify(data)])).rowCount;}
    same(proof.writes,p.expected,'M6A_RELEASE_EXACT_WRITE_COUNTS_REQUIRED');return proof.writes;
   }});
  }
  proof.expected_after=await readM6aReleaseStateV1(c,p);await beforeCommit({...proof,readback_state:write||proof.before==='exact'?'exact':'before'});
  assertM6aReleaseCompletionExecutionPlanV1(plan);await assertM6aReleaseCompletionCommandV1(c,plan,authority,{stageKey,lock:write,qualification});if(!qualification)assertM6aReleaseCompletionCommittedSourceV1(plan);
  const final=await outcome(c,plan,decision,{fresh:true,expectedAfter:proof.expected_after});assert.equal(final.phase,write?'exact':proof.before);proof.prior_rows_conserved_inside_transaction=true;
  if(mode==='apply'){proof.commit_attempted=true;assert.equal((await c.query('commit')).command,'COMMIT','M6A_RELEASE_COMMIT_ACK_REQUIRED');begun=false;proof.committed=true;}else{assert.equal((await c.query('rollback')).command,'ROLLBACK');begun=false;}
  if(independentClient){const readback=await readM6aReleaseCompletionExecutionOutcomeV1(independentClient,plan,decision,{expectedAfter:mode==='apply'||proof.before==='exact'?proof.expected_after:null});assert.equal(readback.state,mode==='apply'?'exact':proof.before);if(mode==='rollback')assert.equal(readback.fingerprint,proof.before_state_fingerprint,'M6A_RELEASE_WHOLE_ROLLBACK_NOT_PROVEN');proof.independent_readback=readback;}
  if(mode==='rollback')proof.rollback_proven=true;proof.reconciled=true;proof.finished_at=new Date().toISOString();return proof;
 }catch(error){if(proof.commit_attempted&&!proof.committed){proof.committed=null;proof.commit_uncertain=true;}else if(begun)try{assert.equal((await c.query('rollback')).command,'ROLLBACK');proof.rollback_proven=true;}catch{proof.rollback_uncertain=true;}error.execution=proof;throw error;}finally{for(const key of locks.reverse())await c.query('select pg_advisory_unlock(hashtext($1))',[key]).catch(()=>{});}
}
export function runM6aReleaseCompletionExecutionV1(options){return transaction({...options,qualification:false});}
export function qualifyM6aReleaseCompletionExecutionV1(options){return transaction({...options,qualification:true});}
export async function reconcileM6aReleaseCompletionExecutionFailureV1(c,plan,error,{mode}={}){
 const execution=error.execution;assert.ok(execution?.authority,'M6A_RELEASE_DURABLE_CONTEXT_REQUIRED');assert.equal(execution.plan_fingerprint,plan.fingerprint);assert.ok(['apply','rollback'].includes(mode));const readback=await readM6aReleaseCompletionExecutionOutcomeV1(c,plan,execution.authority,{expectedAfter:mode==='apply'?execution.expected_after:null});
 if(mode==='apply'){assert.ok(execution.commit_uncertain===true||execution.committed===true,'M6A_RELEASE_COMMIT_ATTEMPT_REQUIRED');assert.equal(readback.state,'exact');return{...execution,committed:true,commit_uncertain:false,original_commit_response_lost:execution.commit_uncertain===true,independent_readback:readback,reconciled:true,reconciled_without_writes:true,automatic_retry_allowed:false,finished_at:new Date().toISOString()};}
 assert.equal(execution.commit_attempted,false);assert.equal(readback.state,execution.before);assert.equal(readback.fingerprint,execution.before_state_fingerprint,'M6A_RELEASE_WHOLE_ROLLBACK_NOT_PROVEN');return{...execution,committed:false,rollback_proven:true,rollback_uncertain:false,independent_readback:readback,reconciled:true,reconciled_without_writes:true,automatic_retry_allowed:false,finished_at:new Date().toISOString()};
}

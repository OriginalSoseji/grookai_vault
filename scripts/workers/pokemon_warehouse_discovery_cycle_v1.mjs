import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import {pokemonCoverageDatabaseTarget} from '../../backend/catalog/pokemon_warehouse_coverage_v1.mjs';
import {assertIntakePlan} from '../../backend/catalog/pokemon_warehouse_discovery_intake_v1.mjs';
import {CYCLE_VERSION,sha256,verifyRuntimeRelease,authorizeRecurringPlan,persistCycleRun,compressCompletedCoverage,claimCycleMarker,completeCycleMarker} from '../../backend/catalog/pokemon_warehouse_discovery_runtime_v1.mjs';

const DEFAULT_ROOT=fileURLToPath(new URL('../../',import.meta.url));
export async function runPokemonDiscoveryCycleV1({argv=process.argv.slice(2),root=DEFAULT_ROOT,env=process.env,createClient=config=>new pg.Client(config),invokeChild=null,invocationId=env.INVOCATION_ID}={}) {
const args=new Map();
for(const arg of argv){const m=arg.match(/^--(policy|state-dir|ca-file)=(.+)$/);assert.ok(m&&!args.has(m[1]));args.set(m[1],m[2]);}
for(const key of ['policy','state-dir','ca-file'])assert.ok(args.get(key),`missing_${key}`);
const policyBytes=fs.readFileSync(args.get('policy')),policy=JSON.parse(policyBytes),producer=/^[a-f0-9]{40}$/.test(policy.producer_commit??'')?policy.producer_commit:null;
const manifestFile=path.join(root,'release-manifest.json'),manifestBytes=fs.readFileSync(manifestFile),manifest=JSON.parse(manifestBytes);
const state=fs.realpathSync(args.get('state-dir')),runId=randomUUID(),runDir=path.join(state,'runs',runId);
fs.mkdirSync(runDir,{mode:0o700});const save=(name,value)=>fs.writeFileSync(path.join(runDir,name),JSON.stringify(value,null,2)+'\n',{flag:'wx',mode:0o600});
const systemdInvocationId=typeof invocationId==='string'&&/^[a-f0-9]{32}$/.test(invocationId)?invocationId:null;
const run={diagnostic_version:'POKEMON_DISCOVERY_CYCLE_DIAGNOSTICS_V1',systemd_invocation_id:systemdInvocationId,version:CYCLE_VERSION,run_id:runId,producer_commit:producer,policy_sha256:sha256(policyBytes),started_at:new Date().toISOString(),artifact_dir:runDir};
let jobId=null,db,locked=false,lockRefused=false,connected=false,runtimeVerified=false,policyVerified=false,stage='invocation_identity';
const inflight=path.join(state,'inflight.json');let ownsInflight=false;
try{
 assert.ok(invocationId==null||systemdInvocationId!==null,'invalid_systemd_invocation_identity');
 stage='release_verification';verifyRuntimeRelease(root,manifest,producer);assert.equal(sha256(manifestBytes),policy.release_manifest_sha256);runtimeVerified=true;
 stage='policy_scope';authorizeRecurringPlan(policy,{entries:[],canonical_writes:0,pricing_writes:0,warehouse_promotion_writes:0},{producer,manifestSha:sha256(manifestBytes)});policyVerified=true;
 stage='connection';
 assert.equal(new URL(env.SUPABASE_URL).hostname,'ycdxbpibncqcchqiihfz.supabase.co');
 const ca=fs.readFileSync(args.get('ca-file'),'utf8');assert.ok(ca.includes('-----BEGIN CERTIFICATE-----'),'verified_CA_required');
 const target=pokemonCoverageDatabaseTarget(env.SUPABASE_DB_URL);target.port='5432'; // Session locks require a session connection, never transaction pooling.
 db=createClient({connectionString:target.toString(),ssl:{rejectUnauthorized:true,ca,servername:target.hostname},connectionTimeoutMillis:15000,application_name:'pokemon_discovery_cycle_v1',options:'-c default_transaction_read_only=on'});await db.connect();connected=true;assert.equal(db.connection?.stream?.authorized,true,'verified_TLS_required');
 stage='advisory_lock';locked=(await db.query("select pg_try_advisory_lock(hashtext('pokemon_discovery_cycle_v1')) locked")).rows[0].locked;lockRefused=locked===false;assert.equal(locked,true,'recurring_intake_already_running');
 stage='interrupted_run_guard';claimCycleMarker(state,run);ownsInflight=true;
 stage='cycle_ledger_start';await db.query('begin read write');jobId=await persistCycleRun(db,{status:'running',payload:{...run,stage}});await db.query('commit');save('start.json',{...run,job_id:jobId});
 const childEnv={...env,SUPABASE_DB_CA_CERT:ca,DOTENV_CONFIG_PATH:path.join(root,'no-local-env')};
 async function invoke(mode,extra=[]){
  if(invokeChild)return invokeChild({mode,extra,runDir,program:path.join(root,'scripts/workers/pokemon_warehouse_discovery_intake_v1.mjs')});
  const log=fs.openSync(path.join(runDir,`${mode}.log`),'wx',0o600);
  try{execFileSync(process.execPath,[path.join(root,'scripts/workers/pokemon_warehouse_discovery_intake_v1.mjs'),`--mode=${mode}`,`--out-dir=${path.join(runDir,mode)}`,...extra],{cwd:root,env:childEnv,stdio:['ignore',log,log],timeout:15*60*1000});}finally{fs.closeSync(log);}
 }
 stage='plan';await invoke('plan');const planPath=path.join(runDir,'plan','plan.json'),plan=assertIntakePlan(JSON.parse(fs.readFileSync(planPath,'utf8')));
 stage='authorization';const authorization=authorizeRecurringPlan(policy,plan,{producer,manifestSha:sha256(manifestBytes)});save('authorization.json',authorization);
 let result,archive=null;
 if(plan.entries.length===0){
  stage='no_eligible_entries';
  result={status:'passed',plan_fingerprint:plan.fingerprint,verified:0,inserted:0,job_id:null,before:null,after:null,coverage:plan.coverage_summary,no_op:true};
 }else{
  stage='apply';await invoke('apply',[`--plan=${planPath}`,`--authorization=${path.join(runDir,'authorization.json')}`,`--producer-commit=${producer}`,`--release-manifest=${manifestFile}`]);
  result=JSON.parse(fs.readFileSync(path.join(runDir,'apply','complete.json'),'utf8'));assert.equal(result.status,'passed');assert.equal(result.plan_fingerprint,plan.fingerprint);assert.equal(result.verified,plan.entries.length);
  stage='archive';archive=compressCompletedCoverage(runDir);
 }
 const concurrentCatalogChanges=result.before&&result.after?['cards','sets','traits','printings'].filter(key=>result.before[key]!==result.after[key]).map(key=>({key,before:result.before[key],after:result.after[key]})):[];
 const completed={...run,stage:'complete',finished_at:new Date().toISOString(),job_id:jobId,intake_job_id:result.job_id,plan_fingerprint:plan.fingerprint,eligible:plan.entries.length,held:plan.held.length,inserted:result.inserted,verified:result.verified,coverage:result.coverage,no_op:result.no_op===true,source_snapshot_at:plan.observed_at,archive,concurrent_catalog_count_changes:concurrentCatalogChanges,canonical_writes:0,pricing_writes:0};
 await db.query('begin read write');await persistCycleRun(db,{jobId,status:'succeeded',payload:completed});await db.query('commit');save('complete.json',{status:'passed',...completed});
 const pointer=path.join(state,`last-run-${runId}.tmp`);fs.writeFileSync(pointer,JSON.stringify({status:'passed',...completed},null,2)+'\n',{flag:'wx',mode:0o600});fs.renameSync(pointer,path.join(state,'last-run.json'));
 completeCycleMarker(inflight,runId);ownsInflight=false;
 return {status:'passed',...completed};
}catch(error){
 const failure={...run,stage,job_id:jobId,interrupted_guard_retained:ownsInflight||fs.existsSync(inflight),finished_at:new Date().toISOString(),error_code:'POKEMON_CYCLE_STAGE_'+stage.toUpperCase(),error_detail:'Scheduled discovery stopped;inspect the source-bound receipt and independent readback before retry.',expected_refusal:stage==='advisory_lock'&&lockRefused?'ADVISORY_LOCK_REFUSED':stage==='interrupted_run_guard'&&!ownsInflight&&fs.existsSync(inflight)?'PREVIOUS_RUN_REQUIRES_RECONCILIATION':null,recovery:'Inspect child pending/commit receipts and independent readback before any retry; no automatic replay. Clear only the exact reconciled inflight marker.'};
 if(db&&connected&&locked&&ownsInflight&&runtimeVerified&&policyVerified){try{await db.query('rollback');await db.query('begin read write');jobId=await persistCycleRun(db,{jobId,status:'failed',payload:failure});await db.query('commit');failure.job_id=jobId;}catch(e){failure.failure_persistence_error='CYCLE_FAILURE_LEDGER_WRITE_FAILED';}}
 save('failure.json',failure);
 if(ownsInflight||!fs.existsSync(inflight)){const pointer=path.join(state,`failed-${runId}.tmp`);fs.writeFileSync(pointer,JSON.stringify({status:'failed',...failure},null,2)+'\n',{flag:'wx',mode:0o600});fs.renameSync(pointer,path.join(state,'last-run.json'));}
 return {status:'failed',...failure};
}finally{if(db){if(locked)await db.query("select pg_advisory_unlock(hashtext('pokemon_discovery_cycle_v1'))").catch(()=>{});await db.end();}}

}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
 runPokemonDiscoveryCycleV1().then(report=>{console.log(JSON.stringify({status:report.status,run_id:report.run_id,job_id:report.job_id,stage:report.stage,error_code:report.error_code}));if(report.status!=='passed')process.exitCode=1;}).catch(()=>{console.error('Pokemon discovery cycle could not qualify its startup;no automatic retry.');process.exitCode=1;});
}

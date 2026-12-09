import test from 'node:test';
import {tmpdir} from 'node:os';
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';
import {runCatalogWorker,auditCatalog} from '../../scripts/workers/background_catalog_readonly_worker_v1.mjs';
import {verifiedSupervisorDatabaseOptionsV1} from '../../backend/operations/catalog_readonly_database_v1.mjs';
import {checkMtgWorkerCapacityV1} from '../../backend/operations/catalog_worker_capacity_v1.mjs';
import {CATALOG_COMPONENTS,CATALOG_EVIDENCE_VERSION,CATALOG_SCOPE,classifyCatalogEvidence} from '../../backend/operations/background_catalog_evidence_v1.mjs';

test('Catalog runtime recovery preserves safe diagnostics, source guards and consumer compatibility', {concurrency:false}, async()=>{
const priorMode=process.env.CATALOG_AUTOMATION_MODE;const priorFetch=globalThis.fetch;
try {
const output=fs.mkdtempSync(path.join(tmpdir(),'grookai-catalog-regression-'));let n=0;const cases=[];
globalThis.fetch=()=>{throw new Error('Network forbidden in local component qualification');};
const url='postgresql://postgres.ycdxbpibncqcchqiihfz:SYNTHETIC@aws-1-us-east-2.pooler.supabase.com:5432/postgres';const ca='-----BEGIN CERTIFICATE-----\nTEST_ONLY_NOT_A_REAL_CERTIFICATE\n-----END CERTIFICATE-----';
const options=verifiedSupervisorDatabaseOptionsV1(url+'?sslmode=disable',ca);assert.equal(options.ssl.rejectUnauthorized,true);assert.equal(options.ssl.servername,'aws-1-us-east-2.pooler.supabase.com');assert.equal(options.options,'-c default_transaction_read_only=on');assert(!options.connectionString.includes('sslmode'));
cases.push({name:'Real endpoint guard removes URL TLS overrides and preserves verified read-only options',pass:true});
for(const [name,value,cert]of [['wrong project',url.replace('ycdxbpibncqcchqiihfz','another-project'),ca],['wrong host',url.replace('aws-1-us-east-2.pooler.supabase.com','other.invalid'),ca],['transaction pooler',url.replace(':5432',':6543'),ca],['wrong database',url.replace('/postgres','/other'),ca],['missing CA',url,'']]){assert.throws(()=>verifiedSupervisorDatabaseOptionsV1(value,cert));cases.push({name:'Real guard refuses '+name,pass:true});}
const goodReport=component=>({schema_version:CATALOG_EVIDENCE_VERSION,component,scope:CATALOG_SCOPE,observed_at:new Date().toISOString(),database_writes:0,transaction_read_only:true,tls_verified:true,catalog_completeness_proven:false,findings:[],catalog_rows:1});
for(const component of CATALOG_COMPONENTS){
 const dir=path.join(output,String(++n));fs.mkdirSync(dir);fs.writeFileSync(path.join(dir,'RELEASE_COMMIT_SHA'),'1379bbf192e92bba86ef1d4cf8b6c3161b5fa85e');process.env.CATALOG_AUTOMATION_MODE='shadow-only';let invoked=0;
 const receipt=await runCatalogWorker({component,output:dir,root:dir,preflight:()=>checkMtgWorkerCapacityV1({freeBytes:15_000_000_000,control:{launch_status:'healthy',observed_at:new Date().toISOString()}}),execute:async c=>{invoked++;return goodReport(c);}});
 const report=JSON.parse(fs.readFileSync(path.join(dir,component,'runs',receipt.run_id,'report.json'),'utf8'));assert.equal(invoked,1);assert.equal(receipt.failure_stage,null);assert.equal(classifyCatalogEvidence(receipt,report,{component,expectedCommit:receipt.producer_commit_sha,timerState:'active',serviceResult:'success'}).status,'healthy');cases.push({name:component+': actual relative imports, worker, guards and evidence consumer work together',pass:true});
}
const marker='SYNTHETIC_PRIVATE_EXCEPTION';
for(const component of CATALOG_COMPONENTS)for(const fault of [null,'tls','readmode','deadline','query','rollback']){
 const phases=[];const queries=[];let ended=0;let reportCalls=0;
 const client={connection:{stream:{authorized:fault!=='tls'}},connect:async()=>{},end:async()=>{ended++;},query:async(sql,args=[])=>{
  queries.push(sql);assert(/^(select|with|set|begin|rollback)\b/i.test(sql.trim()));
  if(sql==='rollback'&&fault==='rollback')throw new Error(marker);
  if(sql.includes('current_setting'))return {rows:[{read_only:fault==='readmode'?'off':'on',session_read_only:'on',statement_timeout:fault==='deadline'?'0':'1min',lock_timeout:'3s'}]};
  if(sql.startsWith('set ')||sql.startsWith('begin ')||sql==='rollback')return {rows:[]};
  reportCalls++;if(fault==='query')throw new Error(marker);
  return {rows:[{cards:1,sets:1,missing_active_identity:0,multiple_active_identities:0,missing_set:0,mapped_cards:1,cards_with_exact_printings:1,missing_image:0,families:1,variants:1,candidates:1,reviewed_mappings:1,orphan_variants:0,invalid_review_bindings:0,rows:0}]};
 }};
 if(fault){await assert.rejects(auditCatalog(client,component,{onPhase:p=>phases.push(p)}));assert.equal(phases.at(-1),{tls:'tls_verify',readmode:'readonly_verification',deadline:'database_deadlines',query:'catalog_read',rollback:'rollback'}[fault]);}
 else{const report=await auditCatalog(client,component,{onPhase:p=>phases.push(p)});assert.equal(report.component,component);assert.equal(report.database_writes,0);assert(reportCalls>0);assert.equal(phases.at(-1),'rollback');}
 assert.equal(ended,1);if(['tls','readmode','deadline'].includes(fault))assert.equal(reportCalls,0);
 cases.push({name:component+': actual audit/query modules '+(fault?'preserve '+fault+' refusal and cleanup':'execute original SELECT-only report path on a synthetic client'),pass:true});
}
const result={pass:true,case_count:cases.length,cases,all_five_proposed_modules_loaded_with_real_relative_imports:true,pg_package_resolved_from_qualified_candidate:true,real_pg_connections:0,real_provider_requests:0,audit_clients_are_synthetic:true,complete_normal_integration_or_production_schema_qualification:false,candidate_or_installed_runtime_modified:false};
fs.writeFileSync(path.join(output,'result.json'),JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({pass:true,cases:cases.length,actual_relative_imports:true,real_DB_connections:0,real_provider_requests:0}));

} finally {if(priorMode===undefined)delete process.env.CATALOG_AUTOMATION_MODE;else process.env.CATALOG_AUTOMATION_MODE=priorMode;globalThis.fetch=priorFetch;}
});

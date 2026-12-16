import fs from 'node:fs';
import assert from 'node:assert/strict';
import {parseArgs} from 'node:util';
import {createHash,X509Certificate} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import pg from 'pg';
import dotenv from 'dotenv';
import {marketPipelineDatabaseConfigV1} from '../../backend/pricing/market_pipeline_database_config_v1.mjs';
import {createWcdCompletionArtifactDirectoryV1,writeWcdCompletionArtifactV1} from '../../backend/pricing/wcd_completion_artifacts_v1.mjs';
import {readWcdCompletionSchemaV1,assertWcdCompletionSchemaV1} from '../../backend/pricing/wcd_completion_v1.mjs';
import {readWcdIdentityCompletionStateV2,freezeWcdIdentityCompletionPlanV2,classifyWcdIdentityCompletionStateV2} from '../../backend/pricing/wcd_identity_completion_v2.mjs';
import {freezeWcdIdentityCompletionExecutionPlanV2,assertWcdIdentityCompletionExecutionPlanV2,assertWcdIdentityCompletionCommittedSourceV2,assertWcdIdentityCompletionDatabaseV2,readWcdIdentityCompletionExecutionOutcomeV2} from '../../backend/pricing/wcd_identity_completion_execution_v2.mjs';
import {buildWcdIdentityCompletionOutcomeWorkItemV2,buildWcdIdentityCompletionOutcomeAgentV2} from '../../backend/operations/wcd_identity_completion_outcome_v2.mjs';
const {values}=parseArgs({options:{mode:{type:'string'},'out-dir':{type:'string'},'env-file':{type:'string'},plan:{type:'string'},release:{type:'string'},receipt:{type:'string'},'original-products':{type:'string'},'original-prices':{type:'string'},'evidence-url':{type:'string'},'evidence-sha256':{type:'string'}}});
assert.ok(['prepare','preflight','package','readback'].includes(values.mode),'WCD_OPERATOR_CLI_IS_READ_ONLY');assert.ok(values['out-dir']&&values['env-file']);
const root=fileURLToPath(new URL('../../',import.meta.url)),out=createWcdCompletionArtifactDirectoryV1(root,values['out-dir']);
const write=(name,value)=>writeWcdCompletionArtifactV1(out,name,value),report={version:'WCD_IDENTITY_COMPLETION_EXECUTION_V2',mode:values.mode,started_at:new Date().toISOString(),production_writes:0,execution_authorized:false,automatic_retry_allowed:false};write('STARTED.json',report);
const read=file=>JSON.parse(file.endsWith('.gz')?gunzipSync(fs.readFileSync(file)):fs.readFileSync(file));let c,begun=false;
try{
  const env=dotenv.parse(fs.readFileSync(values['env-file']));assert.equal(env.SUPABASE_URL,'https://ycdxbpibncqcchqiihfz.supabase.co');
  const ca=fs.readFileSync(new URL('../contracts/certs/supabase-prod-ca-2021.crt',import.meta.url));assert.equal(createHash('sha256').update(ca).digest('hex'),'700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7');const cert=new X509Certificate(ca);assert.ok(cert.ca&&Date.now()>=Date.parse(cert.validFrom)&&Date.now()<Date.parse(cert.validTo));env.SUPABASE_DB_CA_CERT=ca.toString();
  if(values.mode==='package'){
    const plan=assertWcdIdentityCompletionExecutionPlanV2(read(values.plan));assertWcdIdentityCompletionCommittedSourceV2(plan);const release=read(values.release),evidence=[{evidence_key:'pokemon-world-completion:'+plan.fingerprint,sha256:values['evidence-sha256'],media_type:'text/html',source_uri:values['evidence-url'],durable_uri:values['evidence-url'],retention_class:'permanent_review',role:'frozen_plan_review',summary:'Frozen World completion scope and verification',metadata:{execution_plan_fingerprint:plan.fingerprint}}];
    const item=buildWcdIdentityCompletionOutcomeWorkItemV2({plan,release,evidence});write('agent.json',buildWcdIdentityCompletionOutcomeAgentV2());write('work-item.private.json',item);report.plan_fingerprint=plan.fingerprint;report.prepared_work_items=1;report.published_work_items=0;
  }else{
    c=new pg.Client({...marketPipelineDatabaseConfigV1(env.SUPABASE_DB_URL,env,{readOnly:true,applicationName:'grookai_wcd_execution_preparation'}),statement_timeout:45000,query_timeout:47000});await c.connect();await assertWcdIdentityCompletionDatabaseV2(c);
    if(values.mode==='readback'){
      const plan=read(values.plan),receipt=read(values.receipt);assert.equal(plan.qualification_only,false);assert.ok(receipt.authority);report.outcome=await readWcdIdentityCompletionExecutionOutcomeV2(c,plan,receipt.authority);assert.equal(report.outcome.state,'exact');report.plan_fingerprint=plan.fingerprint;
    }else{
    await c.query('begin isolation level repeatable read read only');begun=true;await c.query("set local timezone='UTC'");const schema=assertWcdCompletionSchemaV1(await readWcdCompletionSchemaV1(c)),state=await readWcdIdentityCompletionStateV2(c);assert.equal(state.sanity.read_only,'on');
    let plan;if(values.mode==='prepare'){const originalResponses={};for(const[kind,arg]of [['products','productsBytes'],['prices','pricesBytes']]){const file=values['original-'+kind];assert.ok(file,'WCD_V2_EXACT_ORIGINAL_RESPONSES_REQUIRED');assert.ok(fs.statSync(file).size>0&&fs.statSync(file).size<5_000_000,'WCD_V2_ORIGINAL_RESPONSE_SIZE');originalResponses[arg]=fs.readFileSync(file);}plan=freezeWcdIdentityCompletionExecutionPlanV2(freezeWcdIdentityCompletionPlanV2({schema,state,originalResponses}));assertWcdIdentityCompletionCommittedSourceV2(plan);write('plan.private.json.gz',gzipSync(JSON.stringify(plan),{level:9}));}
    else plan=assertWcdIdentityCompletionExecutionPlanV2(read(values.plan));
    report.observed_state=classifyWcdIdentityCompletionStateV2(plan.base_plan,state);report.plan_fingerprint=plan.fingerprint;report.code_fingerprint=plan.code_binding.fingerprint;report.expected=plan.expected;await c.query('rollback');begun=false;}
  }
  report.passed=true;
}catch(error){report.error={name:error.name,code:error.code,message:String(error.message).split('\n')[0].slice(0,1000)};process.exitCode=1;}
finally{if(begun)await c.query('rollback').catch(()=>{});if(c)await c.end().catch(()=>{});report.finished_at=new Date().toISOString();write('RESULT.json',report);console.log(JSON.stringify(report));}

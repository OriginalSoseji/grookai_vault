import {completionCanonicalProductionUrlV1} from '../../backend/operations/completion_execution_protocol_v1.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import {createHash,X509Certificate} from 'node:crypto';
import {marketPipelineDatabaseConfigV1} from '../../backend/pricing/market_pipeline_database_config_v1.mjs';
import {validateWcdIdentityCompletionOutcomeWorkflowV2} from '../../backend/operations/wcd_identity_completion_outcome_v2.mjs';
import {assertWcdIdentityCompletionDatabaseV2,runWcdIdentityCompletionExecutionV2,reconcileWcdIdentityCompletionExecutionFailureV2} from '../../backend/pricing/wcd_identity_completion_execution_v2.mjs';

export function createWcdIdentityCompletionOutcomeHandlersV2({headSha,outDir,command,leaseToken}){
  const authority={headSha,commandId:command.id,leaseToken};
  async function connect(readOnly){
    completionCanonicalProductionUrlV1(process.env);
    const ca=fs.readFileSync(new URL('../contracts/certs/supabase-prod-ca-2021.crt',import.meta.url));assert.equal(createHash('sha256').update(ca).digest('hex'),'700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7');const cert=new X509Certificate(ca);assert.ok(cert.ca&&Date.now()>=Date.parse(cert.validFrom)&&Date.now()<Date.parse(cert.validTo));
    const env={...process.env,SUPABASE_DB_CA_CERT:ca.toString()};
    const c=new pg.Client({...marketPipelineDatabaseConfigV1(env.SUPABASE_DB_URL,env,{readOnly,applicationName:'grookai_wcd_completion_outcome'}),connectionTimeoutMillis:15000,statement_timeout:60000,query_timeout:65000});
    try{await c.connect();await assertWcdIdentityCompletionDatabaseV2(c);return c;}catch(e){await c.end().catch(()=>{});throw e;}
  }
  function save(name,value){fs.mkdirSync(outDir,{recursive:true});const file=path.join(outDir,name),fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(value,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}}
  async function execute(workflow,mode){
    const plan=validateWcdIdentityCompletionOutcomeWorkflowV2(workflow,{headSha}),c=await connect(mode==='preflight');let audit;
    try{if(mode!=='preflight')audit=await connect(true);const result=await runWcdIdentityCompletionExecutionV2({client:c,independentClient:audit,plan,authority,mode,outDir});save(mode+'-result.json',result);return result;}
    catch(error){const execution=error.execution??{};
      if(audit&&((mode==='apply'&&(execution.commit_uncertain||execution.committed===true))||(mode==='rollback'&&execution.rollback_uncertain))){
        try{const recovered=await reconcileWcdIdentityCompletionExecutionFailureV2(audit,plan,error,{mode});save(mode+'-reconciled-without-writes.json',recovered);return recovered;}catch{/* Preserve the original uncertain outcome; never retry a write. */}
      }
      save(mode+'-failure.json',{error_code:'WCD_OUTCOME_RECONCILIATION_REQUIRED',committed:execution.committed??false,commit_uncertain:execution.commit_uncertain??false,rollback_uncertain:execution.rollback_uncertain??false,automatic_retry_allowed:false,plan_fingerprint:plan.fingerprint});const safe=new Error('WCD_OUTCOME_RECONCILIATION_REQUIRED');safe.committed=execution.committed;safe.commit_uncertain=execution.commit_uncertain;throw safe;}
    finally{await c.end().catch(()=>{});if(audit)await audit.end().catch(()=>{});}
  }
  return {verify_wcd_identity_completion_v2:({workflow})=>execute(workflow,'preflight'),rollback_wcd_identity_completion_v2:({workflow})=>execute(workflow,'rollback'),apply_wcd_identity_completion_v2:({workflow})=>execute(workflow,'apply')};
}

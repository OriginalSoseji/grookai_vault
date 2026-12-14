import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {VERSION,PROJECT,assertJapaneseHolofoilLinkPlanV1,assertJapaneseHolofoilLinkOutcomePlanV1,
  japaneseHolofoilLinkCodeBindingV1,executeJapaneseHolofoilLinksV1,readJapaneseHolofoilLinkOutcomeV1}
  from '../../backend/pricing/japanese_existing_review_holofoil_links_v1.mjs';
import {japaneseHolofoilPriceLinkProductionConfigV1,readJapaneseHolofoilPriceLinkAdmissionV1,
  readJapaneseHolofoilPriceLinkAuthorityV1,assertJapaneseHolofoilPriceLinkRollbackV1,assertJapaneseHolofoilPriceLinkClientV1}
  from '../../backend/pricing/japanese_holofoil_price_link_execution_guard_v1.mjs';
import {createPriceLinkExecutionJournalV1,priceLinkExecutionErrorV1}
  from '../../backend/pricing/price_link_execution_journal_v1.mjs';

const {values:v}=parseArgs({options:Object.fromEntries(
  ['mode','env-file','plan','admission','authority','rollback-receipt','output-dir'].map(k=>[k,{type:'string'}]))});
assert.ok(['rollback','apply','readback'].includes(v.mode),'Explicit rollback, apply or readback mode required');
assert.ok(v.plan&&v['env-file']&&v['output-dir'],'Plan, env file and new output directory required');
const output=path.resolve(v['output-dir']),repo=fileURLToPath(new URL('../../',import.meta.url));
const relative=path.relative(repo,output);
assert.ok(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative),'Keep execution artifacts outside released source');
fs.mkdirSync(output,{recursive:false}); // Never overwrite or append an old attempt.
const runId=randomUUID(),started_at=new Date().toISOString();
const journal=createPriceLinkExecutionJournalV1(path.join(output,'execution.sqlite'),{
  runId,binding:{programme:VERSION,project_ref:PROJECT,mode:v.mode,started_at}});
const req=createRequire(new URL('../../backend/package.json',import.meta.url));
let c,reader,env={},receipt={version:VERSION,project_ref:PROJECT,environment:'production',run_id:runId,
  mode:v.mode,started_at,committed:false,commit_uncertain:false},failed=false;
try{
  const plan=JSON.parse(gunzipSync(fs.readFileSync(v.plan)));
  if(v.mode==='readback')assertJapaneseHolofoilLinkOutcomePlanV1(plan);
  else{
    assert.equal(process.env.GROOKAI_PREFLIGHT_ACK,'1','Scoped GROOKAI_PREFLIGHT_ACK=1 required');
    assertJapaneseHolofoilLinkPlanV1(plan);
    const codeFingerprint=japaneseHolofoilLinkCodeBindingV1().fingerprint;
    readJapaneseHolofoilPriceLinkAdmissionV1(v.admission,{plan,codeFingerprint});
    const {authority}=readJapaneseHolofoilPriceLinkAuthorityV1(v.authority,{plan,mode:v.mode,codeFingerprint});
    if(v.mode==='apply')assertJapaneseHolofoilPriceLinkRollbackV1(JSON.parse(fs.readFileSync(v['rollback-receipt'])),{
      plan,codeFingerprint,authorityFingerprint:authority.fingerprint});
  }
  receipt.plan_fingerprint=plan.fingerprint;receipt.code_fingerprint=plan.code_fingerprint;
  journal.append('inputs_validated',{plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_fingerprint});
  env=req('dotenv').parse(fs.readFileSync(v['env-file']));
  assert.equal(new URL(env.SUPABASE_URL).hostname,PROJECT+'.supabase.co');
  const {Client}=req('pg');
  c=new Client(japaneseHolofoilPriceLinkProductionConfigV1(env.SUPABASE_DB_URL,{readOnly:v.mode==='readback'}));
  await c.connect();assertJapaneseHolofoilPriceLinkClientV1(c);
  if(v.mode!=='readback'){
    reader=new Client(japaneseHolofoilPriceLinkProductionConfigV1(env.SUPABASE_DB_URL));
    await reader.connect();assertJapaneseHolofoilPriceLinkClientV1(reader);
  }
  const result=await executeJapaneseHolofoilLinksV1({client:c,independentClient:reader,plan,planFile:v.plan,mode:v.mode,journal,
    admissionFile:v.admission,authorityFile:v.authority,rollbackReceiptFile:v['rollback-receipt']});
  Object.assign(receipt,result);receipt.finished_at=new Date().toISOString();
  journal.finish('success',receipt);
}catch(error){
  failed=true;process.exitCode=1;
  Object.assign(receipt,error.execution??{});
  receipt.error=priceLinkExecutionErrorV1(error,Object.values(env));
  // Never retry inserts or issue a compensating ROLLBACK after COMMIT intent.
  // Observation can establish durable rows without asserting a lost response.
  if(receipt.commit_attempted&&reader){
    try{
      const plan=assertJapaneseHolofoilLinkOutcomePlanV1(JSON.parse(gunzipSync(fs.readFileSync(v.plan))));
      receipt.reconciliation_readback=await readJapaneseHolofoilLinkOutcomeV1(reader,plan,{primaryClient:c});
    }catch(readError){receipt.reconciliation_error=priceLinkExecutionErrorV1(readError,Object.values(env));}
  }
  receipt.finished_at=new Date().toISOString();
  try{journal.finish(receipt.commit_uncertain?'uncertain':'failure',receipt);}
  catch(journalError){receipt.journal_error=priceLinkExecutionErrorV1(journalError);}
}finally{
  await Promise.allSettled([c?.end(),reader?.end()]);
  journal.close();
  fs.writeFileSync(path.join(output,'receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({run_id:runId,mode:v.mode,failed,committed:receipt.committed,
    commit_uncertain:receipt.commit_uncertain,readback:receipt.independent_readback?.state,error:receipt.error,
    receipt:path.join(output,'receipt.json')}));
}

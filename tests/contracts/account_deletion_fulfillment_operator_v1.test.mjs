import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseFulfillmentArgsV1, admitFulfillmentInputV1 } from '../../scripts/ops/account_deletion_fulfillment_v1.mjs';
import { requestIdForSubject } from '../../backend/account_deletion/account_deletion_request_v1.mjs';
const subjectId='fde00000-0000-4000-8000-000000000001';
const packet=Buffer.from(JSON.stringify({version:1,project_ref:'ycdxbpibncqcchqiihfz',subjectId,requestId:await requestIdForSubject(subjectId)}));
const sha=createHash('sha256').update(packet).digest('hex');
const env={SUPABASE_DB_URL:'postgresql://postgres:synthetic-password@db.ycdxbpibncqcchqiihfz.supabase.co:5432/postgres'};
test('operator defaults to offline dry-run without reading credentials or files',async()=>{
  let reads=0;const result=await admitFulfillmentInputV1(parseFulfillmentArgsV1([]),{},()=>{reads++;throw Error('unexpected');});
  assert.deepEqual(result,{dryRun:true,mode:'queue',connects:0,writes:0});assert.equal(reads,0);
});
test('operator refuses unknown,duplicate and unsupported apply arguments',()=>{
  for(const args of[['--apply','--apply'],['--mode=delete-user'],['--mode=queue','--apply'],['--mode=queue','--mode=plan'],['--user-id=raw-subject']])assert.throws(()=>parseFulfillmentArgsV1(args));
});
test('read-only queue admits only canonical verified TLS profile',async()=>{
  const result=await admitFulfillmentInputV1(parseFulfillmentArgsV1(['--connect']),env);
  assert.equal(result.mutatingPrivateStore,false);assert.equal(result.config.ssl.rejectUnauthorized,true);assert.match(result.config.options,/default_transaction_read_only=on/);
});
test('every private-store write requires exact packet plus explicit apply and ACK',async()=>{
  for(const mode of['review','claim','complete','confirm']){
    const base={mode,connect:true,packet:'private-case.json','expected-packet-sha256':sha};
    await assert.rejects(admitFulfillmentInputV1(base,{...env,GROOKAI_DELETION_PRIVATE_STORE_ACK:sha},()=>packet),/ack/);
    await assert.rejects(admitFulfillmentInputV1({...base,apply:true},env,()=>packet),/ack/);
    await assert.rejects(admitFulfillmentInputV1({...base,apply:true,'expected-packet-sha256':'b'.repeat(64)},{...env,GROOKAI_DELETION_PRIVATE_STORE_ACK:sha},()=>packet),/ack/);
    const result=await admitFulfillmentInputV1({...base,apply:true},{...env,GROOKAI_DELETION_PRIVATE_STORE_ACK:sha},()=>packet);assert(result.mutatingPrivateStore);
  }
});
test('private packet must bind project,subject and deterministic request before connection',async()=>{
  const args={mode:'plan',connect:true,packet:'private-case.json'};
  for(const patch of[{project_ref:'other-project'},{subjectId:'bad-user'},{requestId:'fde00000-0000-4000-8000-000000000002'}]){
    const body=Buffer.from(JSON.stringify({...JSON.parse(packet),...patch}));await assert.rejects(admitFulfillmentInputV1(args,env,()=>body));
  }
});
test('packet size and insecure route rejected before any dependency/client is initialized',async()=>{
  const args={mode:'plan',connect:true,packet:'private-case.json'};
  await assert.rejects(admitFulfillmentInputV1(args,env,()=>Buffer.alloc(1048577)),/size/);
  await assert.rejects(admitFulfillmentInputV1(args,{SUPABASE_DB_URL:'postgresql://postgres:secret@localhost/postgres'},()=>packet),/route/);
});
test('canonical CA pin accepts CRLF and LF checkouts and refuses altered certificate bytes',async()=>{
  const root=await fs.mkdtemp(path.join(os.tmpdir(),'grookai-deletion-CA-portability-'));
  const source=await fs.readFile(new URL('../../backend/account_deletion/account_deletion_planning_tls_v2.mjs',import.meta.url));
  const ca=(await fs.readFile(new URL('../../scripts/contracts/certs/supabase-prod-ca-2021.crt',import.meta.url),'utf8')).replaceAll('\r\n','\n');
  for(const [variant,bytes,accepted]of[['LF',ca,true],['CRLF',ca.replaceAll('\n','\r\n'),true],['altered','\n'+ca,false]]){
    const base=path.join(root,variant);await fs.mkdir(path.join(base,'backend/account_deletion'),{recursive:true});await fs.mkdir(path.join(base,'scripts/contracts/certs'),{recursive:true});
    const module=path.join(base,'backend/account_deletion/account_deletion_planning_tls_v2.mjs');await fs.writeFile(module,source);await fs.writeFile(path.join(base,'scripts/contracts/certs/supabase-prod-ca-2021.crt'),bytes);
    const helper=await import(pathToFileURL(module).href);
    if(accepted)assert.equal(helper.deletionPlanningDatabaseConfigV2(env.SUPABASE_DB_URL).ssl.rejectUnauthorized,true);
    else assert.throws(()=>helper.deletionPlanningDatabaseConfigV2(env.SUPABASE_DB_URL),/CA_pin_mismatch/);
  }
});

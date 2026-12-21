import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {DatabaseSync} from 'node:sqlite';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {freezeJapaneseLinkPlanV5,assertJapaneseLinkPlanV5,assertJapaneseLinkOutcomePlanV5,
  readJapaneseLinkOutcomeV5,executeJapaneseLinksV5,VERSION,PROJECT}
  from '../../backend/pricing/japanese_existing_review_price_links_v5.mjs';
import {japanesePriceLinkProductionConfigV5,assertJapanesePriceLinkAuthorityV5,
  assertJapanesePriceLinkRollbackV5,readJapanesePriceLinkAdmissionV5,revalidateJapanesePriceLinkFilesV5,
  JAPANESE_LINK_REQUIRED_CHECKS_V5} from '../../backend/pricing/japanese_price_link_execution_guard_v5.mjs';
import {createPriceLinkExecutionJournalV1,readPriceLinkExecutionJournalV1,
  assertPriceLinkExecutionJournalV1,priceLinkExecutionErrorV1,priceLinkExecutionOutputDirectoryV1} from '../../backend/pricing/price_link_execution_journal_v1.mjs';

const fixture=JSON.parse(gunzipSync(fs.readFileSync(new URL('../fixtures/japanese_existing_review_333_public_v5.json.gz',import.meta.url))));
const schema=JSON.parse(fs.readFileSync(new URL('../../docs/catalog/japanese_existing_review_price_links_v5/schema525.json',import.meta.url)));
const now=Date.parse(fixture.source.run.finished_at)+3600000;
const plan=freezeJapaneseLinkPlanV5({schema,state:fixture,observedAt:new Date(now).toISOString()});
const seal=body=>({...body,fingerprint:hash(body)});
const authority=()=>seal({version:'JAPANESE_PRICE_LINK_EXECUTION_AUTHORITY_V5',status:'explicit_founder_approval',
  project_ref:PROJECT,programme:VERSION,plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_fingerprint,
  expected:plan.expected,boundaries:plan.boundaries,modes:['rollback','apply'],scoped_preflight_ack_authorized:true,
  owner_decision_sha256:'a'.repeat(64),issued_at:new Date(now-1000).toISOString(),expires_at:new Date(now+3600000).toISOString()});
const check=a=>assertJapanesePriceLinkAuthorityV5(a,{plan,mode:'apply',codeFingerprint:plan.code_fingerprint,now});
test('authority binds the exact plan, code, effects, expiry and scoped ACK',()=>assert.doesNotThrow(()=>check(authority())));
const badAuthorities={
  'self-labelled test evidence':a=>{a.test_fixture=true;},
  'wrong programme':a=>{a.programme='old427';},'other project':a=>{a.project_ref='another';},
  'changed plan':a=>{a.plan_fingerprint='b'.repeat(64);},'changed producer':a=>{a.code_fingerprint='b'.repeat(64);},
  'extra inserts':a=>{a.expected={...a.expected,printing_mapping_inserts:334};},
  'existing-row update':a=>{a.boundaries={...a.boundaries,existing_row_updates:1};},
  'unscoped ACK':a=>{a.scoped_preflight_ack_authorized=false;},
  'expired decision':a=>{a.expires_at=new Date(now).toISOString();},
  'future decision':a=>{a.issued_at=new Date(now+1).toISOString();},
  'over24h decision':a=>{a.expires_at=new Date(now+24*3600000).toISOString();},
  'wrong modes':a=>{a.modes=['apply'];}
};
for(const [name,mutate]of Object.entries(badAuthorities))test('rejects '+name,()=>{
  const {fingerprint,...a}=authority();mutate(a);assert.throws(()=>check(seal(a)));
});
test('decision tampering fails checksum before use',()=>{const a=authority();a.status='claimed';assert.throws(()=>check(a));});
const rollback=()=>({version:VERSION,environment:'production',project_ref:PROJECT,mode:'rollback',
  plan_fingerprint:plan.fingerprint,code_fingerprint:plan.code_fingerprint,authority_fingerprint:authority().fingerprint,
  committed:false,commit_uncertain:false,rollback_proven:true,independent_readback:{state:'before',separate_connection:true},
  before_state_fingerprint:'a'.repeat(64),rollback_state_fingerprint:'a'.repeat(64),writes:plan.expected,
  finished_at:new Date(now-1000).toISOString()});
const checkRollback=r=>assertJapanesePriceLinkRollbackV5(r,{plan,codeFingerprint:plan.code_fingerprint,authorityFingerprint:authority().fingerprint,now});
test('fresh actual exact-scope rollback is accepted',()=>assert.doesNotThrow(()=>checkRollback(rollback())));
for(const [name,mutate]of Object.entries({
  local:r=>{r.environment='local_qualification';},uncertain:r=>{r.commit_uncertain=true;},
  stale:r=>{r.finished_at=new Date(now-3600000).toISOString();},
  future:r=>{r.finished_at=new Date(now+1).toISOString();},
  changedPlan:r=>{r.plan_fingerprint='b'.repeat(64);},
  sameConnection:r=>{r.independent_readback.separate_connection=false;},
  notRestored:r=>{r.rollback_state_fingerprint='b'.repeat(64);},
  noWrites:r=>{r.writes={printing_mapping_inserts:0,raw_inserts:0};}
}))test('rollback rejects '+name,()=>{const r=rollback();mutate(r);assert.throws(()=>checkRollback(r));});

test('production config requires canonical direct route and verified pinned TLS',()=>{
  const c=japanesePriceLinkProductionConfigV5(`postgresql://postgres:example@db.${PROJECT}.supabase.co:5432/postgres?sslmode=require`);
  assert.equal(c.ssl.rejectUnauthorized,true);assert.match(c.options,/default_transaction_read_only=on/);
  assert.match(japanesePriceLinkProductionConfigV5(`postgres://postgres:example@db.${PROJECT}.supabase.co/postgres`,{readOnly:false}).options,/read_only=off/);
  for(const route of ['postgres://postgres:example@127.0.0.1/postgres',
    `postgres://anon:example@db.${PROJECT}.supabase.co/postgres`,
    `postgres://postgres:example@db.${PROJECT}.supabase.co/other`,
    `postgres://postgres:example@db.${PROJECT}.supabase.co/postgres?options=anything`,
    `postgres://postgres:example@db.${PROJECT}.supabase.co/postgres?sslmode=disable`])assert.throws(()=>japanesePriceLinkProductionConfigV5(route));
});
test('required hosted checks retain all thirteen exact App identities',()=>{
  assert.equal(JAPANESE_LINK_REQUIRED_CHECKS_V5.length,13);
  assert.equal(new Set(JAPANESE_LINK_REQUIRED_CHECKS_V5.map(c=>c.context)).size,13);
  assert.equal(JAPANESE_LINK_REQUIRED_CHECKS_V5.find(c=>c.context==='CodeQL').app_id,57789);
});
test('no admission document cannot authorize production',()=>assert.throws(()=>readJapanesePriceLinkAdmissionV5(null,{plan,codeFingerprint:plan.code_fingerprint})));
test('unqualified production path executes no SQL',async()=>{
  let queries=0;
  await assert.rejects(executeJapaneseLinksV5({client:{query(){queries++;}},plan,mode:'apply'}),/journal/i);
  assert.equal(queries,0);
});
test('readback accepts old producer plan but the write validator refuses it',()=>{
  const old=structuredClone(plan);old.code_fingerprint='b'.repeat(64);old.raw.payload.code_fingerprint=old.code_fingerprint;
  const {fingerprint,...body}=old;const frozen=seal(body);
  assert.doesNotThrow(()=>assertJapaneseLinkOutcomePlanV5(frozen));assert.throws(()=>assertJapaneseLinkPlanV5(frozen));
});
test('outcome readback does not depend on current provider quote availability',async()=>{
  const queries=[];const c={query:async(sql)=>{
    queries.push(sql);if(sql.includes('external_printing_mappings'))return {rows:plan.mappings.map(row=>({row}))};
    if(sql.includes('raw_imports'))return {rows:[{row:plan.raw}]};
    return {rows:[],command:sql==='rollback'?'ROLLBACK':'BEGIN'};
  }};
  assert.equal((await readJapaneseLinkOutcomeV5(c,plan)).state,'exact');
  assert.ok(!queries.some(q=>q.includes('tcgcsv_source')));
});
test('partial durable outcome cannot be called complete',async()=>{
  const c={query:async(sql)=>({rows:sql.includes('external_printing_mappings')?[{row:plan.mappings[0]}]:[],command:'ROLLBACK'})};
  await assert.rejects(readJapaneseLinkOutcomeV5(c,plan),/Partial/);
});
test('independent readback rejects same database session',async()=>{
  const c={processID:10};await assert.rejects(readJapaneseLinkOutcomeV5(c,plan,{primaryClient:{processID:10}}),/Separate/);
});

const temp=t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-jp333-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;};
test('journal persists failure and uncertain outcomes across reopen',t=>{
  const dir=temp(t);
  for(const outcome of ['failure','uncertain','success']){
    const file=path.join(dir,outcome+'.sqlite'),j=createPriceLinkExecutionJournalV1(file,{runId:randomUUID(),binding:{test_fixture:true}});
    assertPriceLinkExecutionJournalV1(j);j.append('write_intent',{expected:333});j.finish(outcome,{committed:outcome==='uncertain'?null:false});j.close();
    const r=readPriceLinkExecutionJournalV1(file);assert.equal(r.terminal,true);assert.equal(r.events.at(-1).event,outcome);
    assert.throws(()=>j.append('late_event'));assert.throws(()=>createPriceLinkExecutionJournalV1(file,{runId:randomUUID(),binding:{}}),/EEXIST/);
  }
});
test('journal rejects SQL update/delete and forged in-memory callbacks',t=>{
  const file=path.join(temp(t),'events.sqlite'),j=createPriceLinkExecutionJournalV1(file,{runId:randomUUID(),binding:{test_fixture:true}});
  j.close();const db=new DatabaseSync(file);
  try{assert.throws(()=>db.exec("update events set event='success'"),/append_only/);assert.throws(()=>db.exec('delete from events'),/append_only/);}finally{db.close();}
  assert.throws(()=>assertPriceLinkExecutionJournalV1({append(){}}),/journal/);
  assert.throws(()=>{j.append=()=>{};},TypeError);
});
test('changed frozen file fails immediately',t=>{
  const file=path.join(temp(t),'input.json');fs.writeFileSync(file,'changed');
  assert.throws(()=>revalidateJapanesePriceLinkFilesV5([{file,sha256:'a'.repeat(64)}]),/changed/);
});
test('failure detail redacts credentials before truncation, including short passwords',()=>{
  const secret='s3cr3t',e=priceLinkExecutionErrorV1(Error('postgres://postgres:password@host/db '+secret+' eyJhbGci.fake '+ 'x'.repeat(5000)),[secret]);
  assert.ok(!e.error_detail.includes(secret)&&!e.error_detail.includes('password')&&!e.error_detail.includes('eyJhbGci'));
  assert.ok(e.error_detail.length<=4000);
});

function outputFixture(t) {
  const base=fs.realpathSync(os.tmpdir()),root=fs.mkdtempSync(path.join(base,'grookai-output-boundary-'));
  t.after(()=>{
    assert.equal(path.dirname(fs.realpathSync(root)),base);
    assert.ok(path.basename(root).startsWith('grookai-output-boundary-'));
    fs.rmSync(root,{recursive:true,force:true});
  });
  const repo=path.join(root,'source'),outside=path.join(root,'operator');
  fs.mkdirSync(repo);fs.mkdirSync(outside);
  return {root,repo,outside};
}
const directoryLink=(target,link)=>fs.symlinkSync(target,link,process.platform==='win32'?'junction':'dir');
test('output guard permits a fresh external directory without creating it',t=>{
  const {repo,outside}=outputFixture(t),output=path.join(outside,'attempt');
  assert.equal(priceLinkExecutionOutputDirectoryV1(path.relative(process.cwd(),output),{repo}),output);
  assert.equal(fs.existsSync(output),false);
});
test('output guard refuses source root and direct descendants before creating artifacts',t=>{
  const {repo}=outputFixture(t);
  for(const output of [repo,path.join(repo,'attempt'),path.toNamespacedPath(path.join(repo,'attempt'))])
    assert.throws(()=>priceLinkExecutionOutputDirectoryV1(output,{repo}),/outside released source/);
  assert.deepEqual(fs.readdirSync(repo),[]);
});
test('output guard refuses an external directory junction into source, including chained links',t=>{
  const {repo,outside}=outputFixture(t),first=path.join(outside,'redirect'),second=path.join(outside,'chained');
  directoryLink(repo,first);directoryLink(first,second);
  for(const parent of [first,second,path.toNamespacedPath(first)])
    assert.throws(()=>priceLinkExecutionOutputDirectoryV1(path.join(parent,'attempt'),{repo}),/outside released source/);
  assert.deepEqual(fs.readdirSync(repo),[]);
});
test('output guard resolves the released source root through its own alias',t=>{
  const {repo,outside}=outputFixture(t),alias=path.join(outside,'source-alias');directoryLink(repo,alias);
  assert.throws(()=>priceLinkExecutionOutputDirectoryV1(path.join(repo,'attempt'),{repo:alias}),/outside released source/);
});
test('output guard preserves lexical source exclusion when an internal junction points outside',t=>{
  const {repo,outside}=outputFixture(t),alias=path.join(repo,'external-alias');directoryLink(outside,alias);
  assert.throws(()=>priceLinkExecutionOutputDirectoryV1(path.join(alias,'attempt'),{repo}),/outside released source/);
  assert.deepEqual(fs.readdirSync(outside),[]);
});
test('output guard returns the physical external parent instead of retaining an input junction',t=>{
  const {repo,outside,root}=outputFixture(t),alias=path.join(root,'operator-alias');directoryLink(outside,alias);
  assert.equal(priceLinkExecutionOutputDirectoryV1(path.join(alias,'attempt'),{repo}),path.join(outside,'attempt'));
  assert.deepEqual(fs.readdirSync(outside),[]);
});
test('output guard refuses existing files, directories and dangling directory links',t=>{
  const {repo,outside}=outputFixture(t),file=path.join(outside,'file'),dir=path.join(outside,'dir'),link=path.join(outside,'dangling');
  fs.writeFileSync(file,'preserve');fs.mkdirSync(dir);directoryLink(path.join(outside,'missing'),link);
  for(const output of [file,dir,link])assert.throws(()=>priceLinkExecutionOutputDirectoryV1(output,{repo}),/new directory/);
  assert.equal(fs.readFileSync(file,'utf8'),'preserve');assert.ok(fs.lstatSync(link).isSymbolicLink());
});
test('output guard refuses absent or non-directory parents without creating ancestors',t=>{
  const {repo,outside}=outputFixture(t),file=path.join(outside,'file');fs.writeFileSync(file,'preserve');
  for(const output of [path.join(outside,'missing','attempt'),path.join(file,'attempt')])
    assert.throws(()=>priceLinkExecutionOutputDirectoryV1(output,{repo}));
  assert.equal(fs.existsSync(path.join(outside,'missing')),false);
});
test('333 execution CLI refuses a source-directed junction before opening plan, env or journal',t=>{
  const {outside}=outputFixture(t),repo=fileURLToPath(new URL('../../',import.meta.url));
  const alias=path.join(outside,'source-alias'),name='refused-output-'+randomUUID();directoryLink(repo,alias);
  const result=spawnSync(process.execPath,['--',fileURLToPath(new URL('../../scripts/audits/japanese_existing_review_price_links_execute_v5.mjs',import.meta.url)),
    '--mode','readback','--plan',path.join(outside,'absent-plan'),'--env-file',path.join(outside,'absent-env'),
    '--output-dir',path.join(alias,name)],{encoding:'utf8',timeout:15000,
    env:Object.fromEntries(['PATH','SystemRoot','TEMP','TMP'].filter(k=>process.env[k]).map(k=>[k,process.env[k]]))});
  assert.equal(result.error,undefined);assert.notEqual(result.status,0);
  assert.match(result.stderr,/Keep execution artifacts outside released source/);assert.equal(result.stdout,'');
  assert.equal(fs.existsSync(path.join(repo,name)),false);
});

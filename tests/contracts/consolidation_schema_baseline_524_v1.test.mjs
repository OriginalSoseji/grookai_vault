import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {spawnSync} from 'node:child_process';
import {BINDING_SHA256,SCHEMAS,sha256,validateInvocation,verifyPin,validateHistory,validateLedger,validateSession,validateRoute,validateEnvironment,validateLab,validateLocalState,requireParity,validateOriginalGate} from '../../scripts/schema/consolidation_schema_baseline_524_policy_v1.mjs';
import {originalGate as removeQualified525Scope} from '../../scripts/schema/consolidation_release_525_to531_policy_v1.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const binding=JSON.parse(fs.readFileSync(new URL('../../scripts/schema/consolidation_schema_baseline_524_v1.json',import.meta.url),'utf8'));
const clone=v=>JSON.parse(JSON.stringify(v));const empty=()=>Object.fromEntries(SCHEMAS.map(s=>[s,'']));
const session={database:'postgres',read_only:'on',default_read_only:'on'};

test('binding uses exactly the repository canonical LF bytes',()=>{
 const p=fileURLToPath(new URL('../../scripts/schema/consolidation_schema_baseline_524_v1.json',import.meta.url));verifyPin({path:p,sha256:BINDING_SHA256});assert.equal(fs.readFileSync(p,'utf8').includes('\r'),false);
});

test('only exact unchanged524 source and ledger qualify',()=>{
 validateHistory(binding.history,binding.history);validateLedger(Object.keys(binding.history).sort().map(n=>({version:n.match(/^\d+/)[0]})),binding.history);
 for(const kind of ['changed','missing','extra']){const h=clone(binding.history),first=Object.keys(h)[0];if(kind==='changed')h[first]='0'.repeat(64);if(kind==='missing')delete h[first];if(kind==='extra')h['20990101000000_unapproved.sql']='0'.repeat(64);assert.throws(()=>validateHistory(h,binding.history));}
 assert.throws(()=>validateLedger([],binding.history));assert.throws(()=>validateLedger([...Object.keys(binding.history).sort().map(n=>({version:n.match(/^\d+/)[0]})),{version:'20990101000000'}],binding.history));
});
test('changed retained proof bytes reject',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-524-proof-negative-')),p=path.join(dir,'receipt.json');fs.writeFileSync(p,'original');const pin={path:p,sha256:sha256('original')};verifyPin(pin);fs.writeFileSync(p,'mutated');assert.throws(()=>verifyPin(pin),/changed_proof/);
});
test('wrong canonical project, URL options and credential overrides reject before connecting',()=>{
 const owner={SUPABASE_URL:'https://ycdxbpibncqcchqiihfz.supabase.co',SUPABASE_DB_URL:'postgresql://postgres:synthetic@db.ycdxbpibncqcchqiihfz.supabase.co:5432/postgres'};validateRoute(owner);
 assert.throws(()=>validateRoute({...owner,SUPABASE_URL:'https://other.supabase.co'}));assert.throws(()=>validateRoute({...owner,SUPABASE_DB_URL:owner.SUPABASE_DB_URL.replace('db.ycdxbpibncqcchqiihfz','db.other')}));assert.throws(()=>validateRoute({...owner,SUPABASE_DB_URL:owner.SUPABASE_DB_URL+'?sslmode=disable'}));
 for(const key of ['SUPABASE_DB_URL','SUPABASE_DB_PASSWORD','PGHOST','PGPASSWORD','PGOPTIONS','PGSSLMODE','DATABASE_URL'])assert.throws(()=>validateEnvironment({[key]:'synthetic-override'}));assert.throws(()=>validateEnvironment({NODE_TLS_REJECT_UNAUTHORIZED:'0'}));validateEnvironment({});
});
test('non-read-only session and unverified TLS reject',()=>{
 validateSession(session,true);assert.throws(()=>validateSession(session,false));for(const key of ['read_only','default_read_only'])assert.throws(()=>validateSession({...session,[key]:'off'},true));assert.throws(()=>validateSession({...session,database:'other'},true));
});
test('wrong or changed lab identity, ownership, network, mounts and exposure reject',()=>{
 const db={Id:binding.database.id,Image:binding.database.image_id,Created:binding.database.created,State:{Running:true},NetworkSettings:{Networks:{[binding.projectName]:{}}},Mounts:binding.database.mounts.map(m=>({Type:m.type,Name:m.name,Source:m.source,Destination:m.destination}))};
 const net={Name:binding.projectName,Internal:true,Labels:{'grookai.consolidation.owner':binding.projectName}},relay={NetworkSettings:{Ports:{'61960/tcp':[{HostIp:'127.0.0.1'}]}}};validateLab(db,net,relay,binding);
 for(const key of ['Id','Image','Created'])assert.throws(()=>validateLab({...db,[key]:'changed'},net,relay,binding));assert.throws(()=>validateLab(db,{...net,Internal:false},relay,binding));assert.throws(()=>validateLab(db,{...net,Labels:{}},relay,binding));assert.throws(()=>validateLab({...db,Mounts:[]},net,relay,binding));assert.throws(()=>validateLab({...db,NetworkSettings:{Networks:{bridge:{}}}},net,relay,binding));assert.throws(()=>validateLab(db,net,{NetworkSettings:{Ports:{port:[{HostIp:'0.0.0.0'}]}}},binding));
});
test('new users/copies, changed fixture size and enabled workers reject',()=>{
 const s={...binding.expectedLocalState,ledger:Object.keys(binding.history).sort().map(n=>n.match(/^\d+/)[0])};validateLocalState(s,binding);for(const key of ['users','copies','cards','aliases','workers'])assert.throws(()=>validateLocalState({...s,[key]:-1},binding));
});
test('schema SQL, omitted schema, ownership, ACL, RLS and function-definition differences reject',()=>{
 const security={objects:[{kind:'function',owner:'postgres',acl:['postgres=X/postgres'],facts:{definition:'exact raw text',rls:true}}]};requireParity(empty(),security,clone(security));assert.throws(()=>requireParity({...empty(),public:'alter table public.card_prints drop column id;'},security,security));const missing=empty();delete missing.grookai_square;assert.throws(()=>requireParity(missing,security,security));
 for(const kind of ['owner','acl','rls','definition']){const other=clone(security);if(kind==='owner')other.objects[0].owner='anon';if(kind==='acl')other.objects[0].acl.push('anon=X/postgres');if(kind==='rls')other.objects[0].facts.rls=false;if(kind==='definition')other.objects[0].facts.definition+=' ';assert.throws(()=>requireParity(empty(),security,other));}
});
test('default and earlier gate source remains byte-exact with both attested additive scopes',()=>{
 let s=fs.readFileSync(new URL('../../scripts/migration_preflight_strict.ps1',import.meta.url),'utf8');
 if(s.includes('[switch]$ConsolidationRelease525To531V1,'))s=removeQualified525Scope(s);
 if(s.includes('[switch]$SquarePriceBatchReleaseV1,')){
  const raw=fs.readFileSync(new URL('./helpers/square_strict_entry_additions_v1.json',import.meta.url),'utf8');assert.equal(sha256(raw.replaceAll('\r\n','\n')),'1252c9f2a3127821dfadd753a14b69c7835f90bd52d1349ab1743503860fd6fd');
  const nl=s.includes('\r\n')?'\r\n':'\n';for(const chunk of JSON.parse(raw).chunks){const exact=chunk.replaceAll('\n',nl);assert.equal(s.split(exact).length,2,'attested_square_addition_changed');s=s.replace(exact,'');}
 }
 // The bound gate is the Windows operator file; reconstruct its CRLF bytes
 // when this test runs from a canonical LF Git checkout on another platform.
 if(!s.includes('\r\n'))s=s.replaceAll('\n','\r\n');
 validateOriginalGate(s,binding.originalStrictGateSha256);assert.throws(()=>validateOriginalGate(s.replace('No remote-only migration drift','Unexpected replacement'),binding.originalStrictGateSha256));
});
test('bounded output and direct node PrePush/extra arguments reject',()=>{
 const base=binding.operatorBase;assert.throws(()=>validateInvocation(['PrePush','--out-dir='+base+'/qualification/baseline-524-gate-negative'],base));assert.throws(()=>validateInvocation(['AuditLinkedSchema','--out-dir='+base+'/qualification/../outside'],base));assert.throws(()=>validateInvocation(['AuditLinkedSchema','--out-dir='+base+'/qualification/baseline-524-gate-negative','--db-url=x'],base));
});
test('real strict entry rejects mixed scopes, pending IDs and target overrides before Node execution',()=>{
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/SUPABASE|^PG|^POSTGRES|^DATABASE|SECRET|TOKEN|PASSWORD|API_KEY/i.test(k))));
 const cases=[['-Phase','PrePush'],['-Phase','AuditLinkedSchema','-ExpectedLocalOnlyIds','20990101000000'],['-Phase','AuditLinkedSchema','-MarketPriceRetentionReleaseV1'],['-Phase','AuditLinkedSchema','-AuditEnvFile','synthetic'],['-Phase','AuditLinkedSchema','-InspectionDeps','synthetic']];
 for(const args of cases){const r=spawnSync('pwsh',['-NoProfile','-File',path.join(root,'scripts/migration_preflight_strict.ps1'),'-ConsolidationSchemaBaseline524V1','-AuditOutDir',binding.operatorBase+'/qualification/baseline-524-gate-negative-unused',...args],{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:15000});assert.equal(r.error,undefined);assert.notEqual(r.status,0);assert.match(r.stderr+r.stdout,/Consolidation524 is exact-history AuditLinkedSchema only/);}
});

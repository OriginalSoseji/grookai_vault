import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import{fileURLToPath}from'node:url';import{spawnSync}from'node:child_process';
import{BASE,EXACT_IDS,READONLY_STARTUP_OPTIONS,sha,verifyPin,invocation,originalGate,inventory,ledger,localQualification,dryRunPlan,cliEnvironment,cliArguments,cliTransport,releaseDependencies,validateRoute,validateSession,validateEnvironment,requireParity,SCHEMAS}from'../../scripts/schema/consolidation_release_525_to531_policy_v1.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),binding=JSON.parse(fs.readFileSync(new URL('../../scripts/schema/consolidation_release_525_to531_v1.json',import.meta.url))),clone=x=>JSON.parse(JSON.stringify(x));
const all={...binding.history,...binding.price,...binding.pending},baseline={...binding.history,...binding.price};
const fixtureRoot=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-525-contract-fixtures-'));let fixtureCounter=0;
const fixturePin=data=>{const p=path.join(fixtureRoot,String(fixtureCounter++)+'.json'),bytes=JSON.stringify(data);fs.writeFileSync(p,bytes);return{path:p,sha256:sha(bytes)};};
test('new scope removes exactly to the preserved old strict gate',()=>{
 const raw=fs.readFileSync(root+'/scripts/migration_preflight_strict.ps1');originalGate(raw);assert.throws(()=>originalGate(Buffer.from(raw.toString().replace('No remote-only migration drift','Unapproved semantic replacement'))));
});
test('exact531 immutable inventory partitions525 plus original six, no renumber or extra file',()=>{
 assert.deepEqual(inventory(all,binding),baseline);
 for(const kind of ['old-edit','new-edit','missing','extra','rename']){const x=clone(all),old=Object.keys(binding.history)[0],pending=Object.keys(binding.pending)[0];if(kind==='old-edit')x[old]='0'.repeat(64);if(kind==='new-edit')x[pending]='0'.repeat(64);if(kind==='missing')delete x[pending];if(kind==='extra')x['20990101000000_extra.sql']='0'.repeat(64);if(kind==='rename'){x['20990101000000_renamed.sql']=x[pending];delete x[pending];}assert.throws(()=>inventory(x,binding),undefined,kind);}
});
test('full production names and statements are protected in addition to IDs',()=>{
 const expected=Object.keys(baseline).sort().map(n=>({version:n.match(/^\d+/)[0],name:n,statements:['immutable SQL']}));ledger(clone(expected),expected,baseline);
 for(const key of ['name','statements','version']){const rows=clone(expected);rows[0][key]='changed';assert.throws(()=>ledger(rows,expected,baseline));}assert.throws(()=>ledger(expected.slice(1),expected,baseline));assert.throws(()=>ledger([...expected,{version:'20990101000000'}],expected,baseline));
});
test('absent or partial genuine owned replay proof cannot become a gate pass',()=>{
 assert.throws(()=>localQualification(null,binding),/genuine_owned/);assert.throws(()=>localQualification({pass:true},binding));assert.equal(binding.productionApplyAuthority,false);
});
test('actualCLI transport must prove startup readonly and each TLS rejection boundary',()=>{
 assert.throws(()=>cliTransport(null),/verified_cli_tls/);
 const q={pass:true,productionConnections:0,cli:{sha256:'31c2a25bd590a36ad803a7c669cf76a62eac3cd5aa7112eeb2e1c5f308c8b39c'},receipts:[fixturePin({pass:true}),fixturePin({expectedPositive:true,exitCode:0,startup:[{readonly:true,options:READONLY_STARTUP_OPTIONS}]}),...Array.from({length:4},()=>fixturePin({expectedNegative:true,exitCode:1,upstreamConnections:0}))]};
 const keys=['exactCliHash','actualStartupReadOnlyCaptured','verifyFullTrustedCaAccepted','wrongCaRefusedBeforeAuthentication','wrongHostnameRefusedBeforeAuthentication','plaintextRefused','noExternalTarget'];for(const k of keys)q[k]=true;cliTransport(q);
 for(const k of keys){const x=clone(q);x[k]=false;assert.throws(()=>cliTransport(x),undefined,k);}
 const absent=clone(q);absent.receipts[1]=fixturePin({expectedPositive:true,exitCode:0,startup:[{readonly:false,options:''}]});assert.throws(()=>cliTransport(absent));
 const reached=clone(q);reached.receipts[2]=fixturePin({expectedNegative:true,exitCode:1,upstreamConnections:1});assert.throws(()=>cliTransport(reached));
});
test('metadata parity rejects SQL, ACL, ownership, RLS and raw definition drift',()=>{
 const diffs=Object.fromEntries(SCHEMAS.map(n=>[n,''])),security={objects:[{owner:'postgres',acl:['postgres=X/postgres'],facts:{rls:true,definition:'exact raw function'}}]};requireParity(diffs,security,clone(security));
 for(const key of ['owner','acl','rls','definition']){const x=clone(security);if(key==='owner')x.objects[0].owner='anon';else if(key==='acl')x.objects[0].acl.push('anon=X/postgres');else x.objects[0].facts[key]='changed';assert.throws(()=>requireParity(diffs,security,x));}
 assert.throws(()=>requireParity({...diffs,public:'alter table public.card_prints drop column id;'},security,security));const x={...diffs};delete x.grookai_square;assert.throws(()=>requireParity(x,security,security));
});
test('fixed direct target, verified TLS and startup plus transaction readonly are compulsory',()=>{
 const owner={SUPABASE_URL:'https://ycdxbpibncqcchqiihfz.supabase.co',SUPABASE_DB_URL:'postgresql://postgres:synthetic@db.ycdxbpibncqcchqiihfz.supabase.co:5432/postgres'};validateRoute(owner);
 assert.throws(()=>validateRoute({...owner,SUPABASE_URL:'https://other.supabase.co'}));assert.throws(()=>validateRoute({...owner,SUPABASE_DB_URL:owner.SUPABASE_DB_URL+'?sslmode=disable'}));
 const session={database:'postgres',read_only:'on',default_read_only:'on'};validateSession(session,true);for(const key of ['read_only','default_read_only'])assert.throws(()=>validateSession({...session,[key]:'off'},true));assert.throws(()=>validateSession(session,false));
 for(const key of ['PGHOST','PGPORT','PGOPTIONS','PGSSLMODE','PGSSLROOTCERT','SUPABASE_DB_URL','DATABASE_URL'])assert.throws(()=>validateEnvironment({[key]:'untrusted'}));
});
test('CLI child environment contains no inherited credentials and cannot lose readonly/TLS settings',()=>{
 const e=cliEnvironment({PATH:'synthetic',PGHOST:'wrong',SUPABASE_ACCESS_TOKEN:'secret',SUPABASE_DB_URL:'secret',GROOKAI_PREFLIGHT_ACK:'1'},'pinned-ca.pem');assert.equal(e.PGHOST,undefined);assert.equal(e.SUPABASE_ACCESS_TOKEN,undefined);assert.equal(e.GROOKAI_PREFLIGHT_ACK,undefined);assert.equal(e.PGSSLMODE,'verify-full');assert.equal(e.PGSSLROOTCERT,'pinned-ca.pem');assert.match(e.PGOPTIONS,/default_transaction_read_only=on/);
 const url='postgresql://postgres:synthetic@db.ycdxbpibncqcchqiihfz.supabase.co:5432/postgres',args=cliArguments(url,'new-packet'),generated=new URL(args[5]);assert.deepEqual(args.slice(0,5),['db','push','--dry-run','--include-all','--db-url']);assert.equal(generated.hostname,new URL(url).hostname);assert.equal(generated.username,new URL(url).username);assert.equal(generated.password,new URL(url).password);assert.equal(generated.searchParams.get('options'),READONLY_STARTUP_OPTIONS);assert.deepEqual([...generated.searchParams.keys()],['options']);assert.deepEqual(args.slice(6),['--workdir','new-packet']);assert.throws(()=>cliArguments(url.replace('db.ycdxbpibncqcchqiihfz','db.other'),'packet'));assert.throws(()=>cliArguments(url+'?options=unsafe','packet'));
});
test('official plan must contain exactlysix in order, no duplicate, seed, role, prompt or apply',()=>{
 const names=Object.keys(binding.pending),log='DRY RUN: migrations will *not* be pushed to the database.\nWould push these migrations:\n'+names.map(n=>' • '+n).join('\n');assert.deepEqual(dryRunPlan(log,0,binding.pending),names);
 for(const text of [log.replace(names[0],names[1]),log+'\n • 20990101000000_unknown.sql',log+'\nApplying migration',log+'\nWould seed',log+'\nWould create custom roles',log+'\nDo you want',log.replace('DRY RUN:','EXECUTE:')])assert.throws(()=>dryRunPlan(text,0,binding.pending));assert.throws(()=>dryRunPlan(log,1,binding.pending));
});
test('normal/hosted/review/runtime/market acceptance cannot be waived by a named scope',()=>{
 const keys=['independentReview','allRequiredHostedChecks','normalPreCommit','normalPrePush','pricingConsumerAccepted','naturalRefreshVerified','exactRuntimeInputsQualified','releaseControlsVerified'];const q={pass:true,sourceTree:'tree',sourceHead:'head',reviewAuthor:'reviewer',implementationAuthor:'author',observedAt:new Date().toISOString(),receipts:Array(8).fill(fixturePin({syntheticUnitFixture:true}))};for(const k of keys)q[k]=true;releaseDependencies(q,{tree:'tree',head:'head'});
 for(const k of keys){const p=clone(q);p[k]=false;assert.throws(()=>releaseDependencies(p,{tree:'tree',head:'head'}));}assert.throws(()=>releaseDependencies({...q,reviewAuthor:'author'},{tree:'tree',head:'head'}));assert.throws(()=>releaseDependencies({...q,observedAt:'2020-01-01T00:00:00Z'},{tree:'tree',head:'head'}));
});
test('changed proof bytes fail rather than accepting an earlier pass claim',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-525-proof-')),p=path.join(dir,'proof.json');fs.writeFileSync(p,'original');const pin={path:p,sha256:sha('original')};verifyPin(pin);fs.writeFileSync(p,'changed');assert.throws(()=>verifyPin(pin));
});
test('direct Node invocation rejects mismatched phase, IDs and target/output overrides',()=>{
 invocation(['AuditLinkedSchema','--out-dir='+BASE+'/qualification/release525-to531-gate-negative-unused']);invocation(['PrePush','--out-dir='+BASE+'/qualification/release525-to531-gate-negative-unused','--expected-ids='+EXACT_IDS.join(',')]);
 invocation(['AuditLinkedSchema',('--out-dir='+BASE+'/qualification/release525-to531-gate-negative-unused').replaceAll('/','\\')]);
 for(const args of [['Apply','--out-dir=x'],['AuditLinkedSchema','--out-dir='+BASE+'/qualification/../outside'],['PrePush','--out-dir='+BASE+'/qualification/release525-to531-gate-negative-unused','--expected-ids=20990101000000'],['AuditLinkedSchema','--out-dir='+BASE+'/qualification/release525-to531-gate-negative-unused','--db-url=x']])assert.throws(()=>invocation(args));
});
test('real strict entry refuses mixed flags and wrong pending IDs before child execution',()=>{
 const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>!(/SUPABASE|^PG|^POSTGRES|^DATABASE|SECRET|TOKEN|PASSWORD|API_KEY/i.test(k))));
 for(const tail of [['-Phase','AuditLinkedSchema','-ExpectedLocalOnlyIds',EXACT_IDS[0]],['-Phase','AuditLinkedSchema','-ConsolidationSchemaBaseline524V1'],['-Phase','AuditLinkedSchema','-SquarePriceBatchReleaseV1'],['-Phase','AuditLinkedSchema','-AuditEnvFile','synthetic'],['-Phase','PrePush','-ExpectedLocalOnlyIds','20990101000000']]){
  const p=spawnSync('pwsh',['-NoProfile','-File',root+'/scripts/migration_preflight_strict.ps1','-ConsolidationRelease525To531V1','-AuditOutDir',BASE+'/qualification/release525-to531-gate-negative-unused',...tail],{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:15000});assert.ifError(p.error);assert.notEqual(p.status,0);assert.match(p.stdout+p.stderr,/Consolidation525To531 permits only/);
 }
});

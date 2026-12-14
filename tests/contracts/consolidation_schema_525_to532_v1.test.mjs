import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn,spawnSync} from 'node:child_process';
import * as p from '../../scripts/schema/consolidation_schema_525_to532_policy_v1.mjs';
import * as old from '../../scripts/schema/consolidation_release_525_to531_policy_v1.mjs';
const binding=JSON.parse(fs.readFileSync(new URL('../../scripts/schema/consolidation_schema_525_to532_v1.json',import.meta.url)));
const original=JSON.parse(fs.readFileSync(new URL('../../scripts/schema/consolidation_release_525_to531_v1.json',import.meta.url)));
const all={...binding.baselineMigrations,...binding.pending},clone=x=>JSON.parse(JSON.stringify(x));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-532-negative-fixtures-'));let sequence=0;
const pinValue=value=>{const f=path.join(temp,String(sequence++)+'.json');fs.writeFileSync(f,JSON.stringify(value));return{path:f,sha256:p.sha(fs.readFileSync(f))};};
const invocation=['AuditLinkedSchema','--out-dir='+p.BASE+'/qualification/schema525-to532-gate-test-not-executed'];

test('new scope admits only exact original525 plus original six and exact Wall hash',()=>assert.deepEqual(p.inventory(all,binding,original),binding.baselineMigrations));
test('original531inventory still rejects the new532source',()=>assert.throws(()=>old.inventory(all,original)));
for(const kind of ['old-edit','wall-edit','six-edit','missing','extra','rename'])test('inventory rejects '+kind,()=>{
 const value=clone(all),first=Object.keys(value)[0],wall=p.WALL_FILE,six=Object.keys(original.pending)[0];
 if(kind==='old-edit')value[first]='0'.repeat(64);if(kind==='wall-edit')value[wall]='0'.repeat(64);if(kind==='six-edit')value[six]='0'.repeat(64);
 if(kind==='missing')delete value[wall];if(kind==='extra')value['20261203123456_unknown.sql']='0'.repeat(64);if(kind==='rename'){value['20261203123456_renamed.sql']=value[wall];delete value[wall];}
 assert.throws(()=>p.inventory(value,binding,original));
});
for(const key of ['version','project','baseline','target','productionApplyAuthority','prePushAdmitted','releaseQualified'])test('binding rejects altered '+key,()=>{const value=clone(binding);value[key]=typeof value[key]==='boolean'?true:'wrong';assert.throws(()=>p.inventory(all,value,original));});
test('AuditLinkedSchema is accepted with one new bounded output',()=>assert.equal(p.invocation(invocation).phase,'AuditLinkedSchema'));
for(const args of [['PrePush',invocation[1]],['Apply',invocation[1]],[...invocation,'--include-all'],['AuditLinkedSchema'],['AuditLinkedSchema','--out-dir=C:/outside'],['AuditLinkedSchema',invocation[1]+'/../escape']])test('invocation rejects '+JSON.stringify(args),()=>assert.throws(()=>p.invocation(args)));
test('actual verifier rejects PrePush before output creation or credential imports',()=>{
 const script=fileURLToPath(new URL('../../scripts/schema/verify_consolidation_schema_525_to532_v1.mjs',import.meta.url));
 const child=spawnSync(process.execPath,[script,'PrePush',invocation[1]],{encoding:'utf8',env:{...process.env}});
 assert.notEqual(child.status,0);assert.match(child.stderr,/audit_only_no_prepush_or_apply/);
});
const baselineLedger=Object.keys(binding.baselineMigrations).sort().map(n=>({version:n.match(/^\d+/)[0],name:n,statements:['synthetic unit fixture only']}));
test('complete525ledger names and statements must match exactly',()=>p.ledger(baselineLedger,baselineLedger,binding.baselineMigrations));
for(const kind of ['advance','missing','duplicate','name','statements'])test('ledger rejects '+kind,()=>{
 const value=clone(baselineLedger);if(kind==='advance')value.push({version:'20261203123456'});if(kind==='missing')value.pop();if(kind==='duplicate')value[1]=value[0];if(kind==='name')value[0].name='altered';if(kind==='statements')value[0].statements=['altered'];assert.throws(()=>p.ledger(value,baselineLedger,binding.baselineMigrations));
});
for(const [key,value]of [['NODE_TLS_REJECT_UNAUTHORIZED','0'],['NODE_OPTIONS','--require=untrusted.cjs'],['NODE_EXTRA_CA_CERTS','override.pem'],['SUPABASE_DB_URL','postgresql://override'],['PGOPTIONS','-c default_transaction_read_only=off'],['PGHOST','wrong'],['PGSSLMODE','disable'],['PGSSLROOTCERT','override.pem'],['PGDATABASE','other'],['SUPABASE_ACCESS_TOKEN','fixture']])test('environment rejects '+key,()=>assert.throws(()=>p.validateEnvironment({[key]:value})));
test('empty environment has no override',()=>p.validateEnvironment({}));
const owner={SUPABASE_URL:'https://'+p.PROJECT+'.supabase.co',SUPABASE_DB_URL:'postgresql://postgres:fixture@db.'+p.PROJECT+'.supabase.co:5432/postgres'};
test('canonical route requires direct project and no options',()=>assert.equal(p.validateRoute(owner).hostname,'db.'+p.PROJECT+'.supabase.co'));
for(const [key,value]of [['SUPABASE_URL','https://other.supabase.co'],['SUPABASE_DB_URL',owner.SUPABASE_DB_URL+'?sslmode=disable'],['SUPABASE_DB_URL',owner.SUPABASE_DB_URL.replace('/postgres','/other')],['SUPABASE_DB_URL',owner.SUPABASE_DB_URL.replace('db.','pooler.')]])test('canonical route rejects '+value,()=>assert.throws(()=>p.validateRoute({...owner,[key]:value})));
test('session requires verified TLS and both readonly modes',()=>p.validateSession({database:'postgres',read_only:'on',default_read_only:'on'},true));
for(const key of ['database','read_only','default_read_only'])test('session rejects '+key,()=>{const s={database:'postgres',read_only:'on',default_read_only:'on'};s[key]='wrong';assert.throws(()=>p.validateSession(s,true));});
test('session refuses unverified TLS',()=>assert.throws(()=>p.validateSession({database:'postgres',read_only:'on',default_read_only:'on'},false)));
test('CLI arguments and environment retain fixed readonly startup and verify-full',()=>{
 const args=p.cliArguments(owner.SUPABASE_DB_URL,'owned-packet');assert.deepEqual(args.slice(0,4),['db','push','--dry-run','--include-all']);assert.equal(new URL(args[5]).searchParams.get('options'),p.READONLY_STARTUP_OPTIONS);
 const e=p.cliEnvironment({PGPASSWORD:'must-not-leak',SUPABASE_ACCESS_TOKEN:'must-not-leak',PGOPTIONS:'off',PATH:'known'},'owned-ca');assert.equal(e.PGPASSWORD,undefined);assert.equal(e.SUPABASE_ACCESS_TOKEN,undefined);assert.equal(e.PGOPTIONS,p.READONLY_STARTUP_OPTIONS);assert.equal(e.PGSSLMODE,'verify-full');assert.equal(e.PGSSLROOTCERT,'owned-ca');
});
const dry='DRY RUN: migrations will *not* be pushed\nWould push these migrations:\n'+Object.keys(binding.pending).map(n=>'* '+n).join('\n');
test('CLI proof requires exactly seven named files in order',()=>assert.deepEqual(p.dryRunPlan(dry,0,binding.pending),Object.keys(binding.pending)));
for(const kind of ['failure','six','duplicate','apply','seed','prompt','repair'])test('CLI proof rejects '+kind,()=>{
 let log=dry;if(kind==='six')log=log.slice(0,log.lastIndexOf('\n'));if(kind==='duplicate')log+='\n* '+p.WALL_FILE;if(kind==='apply')log+='\nApplying migration';if(kind==='seed')log+='\nWould seed';if(kind==='prompt')log+='\nDo you want';if(kind==='repair')log+='\nRepair migration';assert.throws(()=>p.dryRunPlan(log,kind==='failure'?1:0,binding.pending));
});
const emptyDiffs=()=>Object.fromEntries(p.SCHEMAS.map(s=>[s,'']));
test('all four schema diffs and full raw security must be exact',()=>p.requireParity(emptyDiffs(),{objects:[{raw:'all'}]},{objects:[{raw:'all'}]}));
test('whitespace diff does not qualify as zero bytes',()=>assert.throws(()=>p.requireParity({...emptyDiffs(),public:'\n'},[],[])));
test('missing schema is not accepted',()=>{const d=emptyDiffs();delete d.public;assert.throws(()=>p.requireParity(d,[],[]));});
test('security differences including extra rows are refused',()=>assert.throws(()=>p.requireParity(emptyDiffs(),{objects:[1]},{objects:[1,2]})));
const zero=path.join(temp,'never-execute.sql');fs.writeFileSync(zero,'');const zeroPin={path:zero,sha256:p.sha('')};
function wallFixture(){const schemaDiffs=Object.fromEntries(p.SCHEMAS.map(s=>[s,{bytes:0,file:zeroPin}]));return{
 fresh:{pass:true,localOnly:true,original531LedgerRowsExact:true,allRetainedSyntheticRowsExact:true,officialDryRunExactOne:true,officialApplyAndNoop:true,freshEmptyPrefixReset:true,originalTwoPrerequisites:true,labMigrationCount:532,productionConnections:0,includeAllUsed:false},
 http:{acceptance_pass:true,real_gotrue_sessions:2,checks:32,cases:Array.from({length:32},()=>({pass:true})),findings:[]},
 data:{pass:true,before:{relations:Array(457).fill({})},original531ledger_rows_exact:true,target_ledger:532,official_cli_upgrade_and_noop:true},
 parity:{pass:true,fullFourSchemaZeroDiff:true,fullSecurityExact:true,productionConnections:0,schemaDiffs},orders:{pass:true,allFourSchemaZeroDiff:true,fullRaw2659SecurityRecordsExact:true,productionOperations:0,schemaDiffs}
};}
test('Wall scope requires full local replay,32Authchecks,457relations,both orders',()=>p.wallFacts(wallFixture()));
for(const kind of ['reset','auth','failed-case','relations','security','order','generated-diff'])test('Wall qualification rejects '+kind,()=>{
 const x=wallFixture();if(kind==='reset')x.fresh.freshEmptyPrefixReset=false;if(kind==='auth')x.http.real_gotrue_sessions=1;if(kind==='failed-case')x.http.cases[0].pass=false;if(kind==='relations')x.data.before.relations.pop();if(kind==='security')x.parity.fullSecurityExact=false;if(kind==='order')x.orders.fullRaw2659SecurityRecordsExact=false;if(kind==='generated-diff')x.orders.schemaDiffs.public.bytes=1;assert.throws(()=>p.wallFacts(x));
});
const source={head:'synthetic-unit-head',tree:'synthetic-unit-tree'},seal={path:'synthetic-only',sha256:'1'.repeat(64)},now=Date.now();
const register={distinct532_schema_final_source_seal:seal,distinct532_schema_audit_attempt:{maximum_overall_attempts:1,overall_attempts_reserved:1,is_consumed:true,dedicated_tls_probes_allowed:0}};
const reservation={version:p.VERSION,at:new Date(now).toISOString(),authorization:{sha256:p.AUTH_SHA},sourceHead:source.head,sourceTree:source.tree,out:'synthetic-only-output',sourceSeal:seal};
test('reservation facts bind consumed single attempt to actual head/tree/seal/output',()=>p.attemptFacts(register,reservation,source,reservation.out,now));
for(const kind of ['head','tree','seal','scope','stale','future','counter','probe'])test('attempt rejects '+kind,()=>{
 const rec=clone(reservation),reg=clone(register);if(kind==='head')rec.sourceHead='other';if(kind==='tree')rec.sourceTree='other';if(kind==='seal')rec.sourceSeal.sha256='2'.repeat(64);if(kind==='scope')rec.authorization.sha256='2'.repeat(64);if(kind==='stale')rec.at=new Date(now-1800001).toISOString();if(kind==='future')rec.at=new Date(now+1).toISOString();if(kind==='counter')reg.distinct532_schema_audit_attempt.overall_attempts_reserved=2;if(kind==='probe')reg.distinct532_schema_audit_attempt.dedicated_tls_probes_allowed=1;assert.throws(()=>p.attemptFacts(reg,rec,source,rec.out,now));
});
test('exclusive claim rejects sequential replay without replacing evidence',()=>{const file=path.join(temp,'claim.json');p.claimOnce(file,{fixture:true});const bytes=fs.readFileSync(file);assert.throws(()=>p.claimOnce(file,{fixture:false}),{code:'EEXIST'});assert.deepEqual(fs.readFileSync(file),bytes);});
test('two independent processes cannot both claim one operation',async()=>{
 const file=path.join(temp,'concurrent-claim.json');const code="const fs=require('node:fs');try{fs.writeFileSync(process.argv[1],process.argv[2],{flag:'wx'});}catch(e){process.exit(e.code==='EEXIST'?17:19)}";
 const launch=value=>new Promise(resolve=>{const child=spawn(process.execPath,['-e',code,file,value],{stdio:'ignore'});child.on('close',resolve);});
 const codes=await Promise.all([launch('one'),launch('two')]);assert.deepEqual(codes.sort((a,b)=>a-b),[0,17]);assert.ok(['one','two'].includes(fs.readFileSync(file,'utf8')));
});
test('all fixtures are local synthetic data and never invoke actual operation claims',()=>assert.ok(temp.startsWith(os.tmpdir())));
test('a different approval receipt is rejected before it is opened',()=>assert.throws(()=>p.scopeAuthorization({...binding,ownerAuthorization:{path:'never-open-synthetic-only',sha256:'0'.repeat(64)}}),/different_owner_authorization/));
function sourceFixture(){
 const root=path.join(temp,'source-'+sequence++).replaceAll('\\','/');fs.mkdirSync(root);const protect=Array.from({length:10},(_,i)=>({path:'old-'+i,sha256:''}));
 for(const rel of [...protect.map(p=>p.path),...p.SOURCE_PATHS]){const f=root+'/'+rel;fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,'unit fixture only');}
 fs.writeFileSync(root+'/scripts/schema/consolidation_schema_525_to532_v1.json',JSON.stringify({protectedInputs:protect,sourceBase:'fixture-main'}));
 const files=[...protect.map(p=>root+'/'+p.path),...p.SOURCE_PATHS.map(p=>root+'/'+p)].map(file=>({path:file,sha256:p.sha(fs.readFileSync(file))}));
 const log=path.join(temp,'normal-git-commit.private.log');fs.writeFileSync(log,'Running Grookai pre-commit shipcheck\nAll tests passed!\n');
 const managed={pass:true,normalManagedPreCommit:true,sourceCommit:source.head,sourceTree:source.tree,postCommitWebsite:{sourceCommit:source.head,sourceTree:source.tree,anonymousLocalSmoke:[{path:'/network/nearby',status:404}]},normalPreCommitLogSha256:p.sha(fs.readFileSync(log))};
 const mq=pinValue(managed);const normal={pass:true,normal_hooks_bypassed:false,normal_managed_commit:true,source_commit:source.head,source_tree:source.tree,managed_result:mq};
 const hookRoot=path.join(root,'hooks');fs.mkdirSync(hookRoot);const hooks=['post-checkout','post-commit','post-merge','pre-commit','pre-push','pre-push.grookai-local'].map(n=>{const f=path.join(hookRoot,n);fs.writeFileSync(f,'synthetic hook');return{path:f,sha256:p.sha(fs.readFileSync(f))};});
 const remote=pinValue({pass:true,main:'fixture-main',branchHead:'fixture-published',at:new Date().toISOString()});
 const seal={version:p.VERSION,root,sourceHead:source.head,sourceTree:source.tree,ownerAuthorization:{sha256:p.AUTH_SHA},files,hooks,normalQualification:pinValue(normal),githubReadback:remote,githubMain:'fixture-main',githubBranchHead:'fixture-published'};
 return{root,seal,normal,managed,register:{integration:{head:source.head,candidate_tree:source.tree},distinct532_schema_final_source_seal:pinValue(seal)}};
}
test('source seal requires matching actual source,full normal result,exact18files,hooks and fresh remote readback',()=>{const f=sourceFixture();p.sourceSeal(f.register,source,f.root);});
for(const kind of ['head','tree','missing-file','duplicate-file','missing-hook','normal-failed','bypassed-hook','normal-source','web-200','stale-github'])test('source admission rejects '+kind,()=>{
 const f=sourceFixture();if(kind==='head')f.seal.sourceHead='other';if(kind==='tree')f.seal.sourceTree='other';if(kind==='missing-file')f.seal.files.pop();if(kind==='duplicate-file')f.seal.files[0]=f.seal.files[1];if(kind==='missing-hook')f.seal.hooks.pop();
 if(kind==='normal-failed')f.normal.pass=false;if(kind==='bypassed-hook')f.normal.normal_hooks_bypassed=true;if(kind==='normal-source')f.normal.source_commit='other';
 if(kind==='web-200'){f.managed.postCommitWebsite.anonymousLocalSmoke[0].status=200;f.normal.managed_result=pinValue(f.managed);}
 if(kind==='stale-github')f.seal.githubReadback=pinValue({pass:true,main:'fixture-main',branchHead:'fixture-published',at:new Date(Date.now()-1800001).toISOString()});
 f.seal.normalQualification=pinValue(f.normal);f.register.distinct532_schema_final_source_seal=pinValue(f.seal);assert.throws(()=>p.sourceSeal(f.register,source,f.root));
});
const state={database:'postgres',users:0,copies:0,workers:'0',cards:1316,admission:false,system_identifier:'fixture-system',ledger:Object.keys(all).sort().map(n=>n.match(/^\d+/)[0])};
test('owned local state binds zero users/copies,disabled workers/admission and532ledger',()=>p.localState(state,all,{systemIdentifier:'fixture-system',currentLocalState:pinValue(state)}));
for(const [key,value]of [['users',1],['copies',1],['workers','1'],['admission',true],['system_identifier','other']])test('owned local state rejects '+key,()=>assert.throws(()=>p.localState({...state,[key]:value},all,{systemIdentifier:'fixture-system',currentLocalState:pinValue(state)})));
function directoryFixture(){
 const dir=path.join(temp,'directory-'+sequence++);fs.mkdirSync(dir);for(const name of Object.keys(all))fs.writeFileSync(path.join(dir,name),'synthetic unit fixture only');fs.mkdirSync(path.join(dir,'_quarantine'));
 for(const name of Object.keys(p.RETAINED_QUARANTINE))fs.copyFileSync(fileURLToPath(new URL('../../supabase/migrations/_quarantine/'+name,import.meta.url)),path.join(dir,'_quarantine',name));return dir;
}
test('directory admission preserves exact historical quarantine while returning only532executable files',()=>{const actual=p.directoryInventory(directoryFixture(),binding);assert.equal(Object.keys(actual).length,532);assert.equal(Object.hasOwn(actual,'_quarantine'),false);});
for(const kind of ['extra-file','extra-directory','missing-migration','changed-quarantine','extra-quarantine','missing-quarantine','directory-in-quarantine'])test('directory admission rejects '+kind,()=>{
 const dir=directoryFixture(),q=path.join(dir,'_quarantine'),first=Object.keys(p.RETAINED_QUARANTINE)[0];
 if(kind==='extra-file')fs.writeFileSync(path.join(dir,'unknown.sql'),'held');if(kind==='extra-directory')fs.mkdirSync(path.join(dir,'unknown'));
 if(kind==='missing-migration')fs.unlinkSync(path.join(dir,Object.keys(all)[0]));if(kind==='changed-quarantine')fs.appendFileSync(path.join(q,first),'changed');if(kind==='extra-quarantine')fs.writeFileSync(path.join(q,'unknown.sql'),'held');if(kind==='missing-quarantine')fs.unlinkSync(path.join(q,first));if(kind==='directory-in-quarantine'){fs.unlinkSync(path.join(q,first));fs.mkdirSync(path.join(q,first));}
 assert.throws(()=>p.directoryInventory(dir,binding));
});

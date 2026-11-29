// Additive owner-approved read-only scope. No application/repair path exists here.
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import{execFileSync,spawnSync}from'node:child_process';import{gzipSync,gunzipSync}from'node:zlib';
import{marketPipelineDatabaseConfigV1}from'../../backend/pricing/market_pipeline_database_config_v1.mjs';
import{reconcileKnownTableColumnOrderV1}from'./column_order_reconciliation_v1.mjs';
import{assertSquareReleaseSourceV1,assertSquareReleaseMarketV1}from'./verify_square_price_batch_release_v1.mjs';
import{postCommitReceiptSetV1}from'./consolidation_postcommit_receipts_v1.mjs';
import{VERSION,PROJECT,BASE,SCHEMAS,sha,verifyPin,invocation,originalGate,inventory,ledger,localQualification,ownedLab,dryRunPlan,cliEnvironment,cliArguments,cliTransport,sourceSeal,releaseDependencies,validateRoute,validateEnvironment,validateSession,requireParity}from'./consolidation_release_525_to531_policy_v1.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/').replace(/\/$/,'');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));const git=(...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd:root,encoding:'utf8',windowsHide:true}).trim();
const unpack=p=>JSON.parse(p.endsWith('.gz')?gunzipSync(fs.readFileSync(p)):fs.readFileSync(p,'utf8'));
export async function main(args=process.argv.slice(2)){
 const{phase,out}=invocation(args);validateEnvironment(process.env);fs.mkdirSync(out);
 const save=(n,v)=>fs.writeFileSync(out+'/'+n,JSON.stringify(v,null,2)+'\n',{flag:'wx'}),pack=(n,v)=>{const p=out+'/'+n+'.private.json.gz';fs.writeFileSync(p,gzipSync(Buffer.from(JSON.stringify(v))),{flag:'wx'});return{path:p,sha256:sha(fs.readFileSync(p))};};
 const report={version:VERSION,phase,startedAt:new Date().toISOString(),pass:false,baseline:525,target:531,productionWrites:0,productionApplyAuthority:false,ordinaryDefaultGatePass:false,ordinaryDefaultGateWaived:false};let client,secrets=[];
 try{
  const binding=read(root+'/scripts/schema/consolidation_release_525_to531_v1.json');verifyPin(binding.ownerAuthorization);verifyPin(binding.proposal);assert.equal(read(binding.ownerAuthorization.path).approved,true);
  const actual=Object.fromEntries(fs.readdirSync(root+'/supabase/migrations').filter(n=>/^\d+.*\.sql$/.test(n)).sort().map(n=>[n,sha(fs.readFileSync(root+'/supabase/migrations/'+n))]));const baseline=inventory(actual,binding);
  originalGate(fs.readFileSync(root+'/scripts/migration_preflight_strict.ps1'));assert.equal(git('diff','--name-only'),'','unstaged_source_forbidden');
  for(const p of binding.repositoryInputs)verifyPin({path:root+'/'+p.path,sha256:p.sha256});
  report.source={head:git('rev-parse','HEAD'),tree:git('write-tree'),implementationSha256:sha(fs.readFileSync(fileURLToPath(import.meta.url))),policySha256:sha(fs.readFileSync(root+'/scripts/schema/consolidation_release_525_to531_policy_v1.mjs'))};
  // These missing or altered proofs stop before credentials are read or a connection is opened.
  verifyPin(binding.localQualification);const local=read(binding.localQualification.path);localQualification(local,binding);
  verifyPin(binding.cliTransportQualification);cliTransport(read(binding.cliTransportQualification.path));
  sourceSeal(read(BASE+'/INTEGRATION_REGISTER.json'),report.source.tree,root);
  const db=JSON.parse(execFileSync('docker',['inspect','supabase_db_'+local.project],{encoding:'utf8'}))[0],net=JSON.parse(execFileSync('docker',['network','inspect',local.project],{encoding:'utf8'}))[0];ownedLab(db,net,local);
  const localQuery=q=>execFileSync('docker',['exec','-i','supabase_db_'+local.project,'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:q,encoding:'utf8',timeout:120000,maxBuffer:128000000,windowsHide:true}).trim();
  const state=JSON.parse(localQuery("begin read only;select jsonb_build_object('users',(select count(*) from auth.users),'copies',(select count(*) from public.vault_item_instances),'workers',current_setting('max_worker_processes'),'cards',(select count(*) from public.card_prints),'ledger',(select jsonb_agg(version order by version) from supabase_migrations.schema_migrations));rollback;"));
  assert.equal(state.users,0);assert.equal(state.copies,0);assert.equal(state.workers,'0');assert.equal(state.cards,1316);assert.deepEqual(state.ledger,Object.keys(actual).sort().map(n=>n.match(/^\d+/)[0]));
  for(const[name,file]of[['final531Catalog','reviewed_intake_public_catalog_v1.sql'],['final531Security','vendor_pricing_security_snapshot_v1.sql']])assert.deepEqual(JSON.parse(localQuery(fs.readFileSync(root+'/scripts/schema/'+file,'utf8'))),unpack(local[name].path),'owned_qualified_lab_changed:'+name);
  const require=createRequire(root+'/package.json');for(const name of['@pgkit/client','@pgkit/migra','@pgkit/schemainspect'])assert.equal(require(name+'/package.json').version,'0.6.1');
  if(phase==='PrePush'){
   assert.equal(git('status','--porcelain'),'','clean_managed_committed_source_required');assert.equal(git('rev-parse','HEAD^{tree}'),report.source.tree);
   const receiptSet=postCommitReceiptSetV1(read(BASE+'/INTEGRATION_REGISTER.json'),binding,{tree:report.source.tree,head:report.source.head,root});
   report.postCommitReceiptSet=receiptSet.manifestPin;
   verifyPin(receiptSet.pins.releaseDependencies);releaseDependencies(read(receiptSet.pins.releaseDependencies.path),{tree:report.source.tree,head:report.source.head});
   verifyPin(receiptSet.pins.normalSourceProof);const normalSource=read(receiptSet.pins.normalSourceProof.path);assertSquareReleaseSourceV1(normalSource,{head:report.source.head,tree:report.source.tree,main:binding.sourceBase});
   const hookDir=path.resolve(root,git('rev-parse','--git-common-dir'),'hooks');for(const[name,file]of[['preCommit','pre-commit'],['prePush','pre-push']]){assert.equal(sha(fs.readFileSync(path.join(hookDir,file))),normalSource.hooks[name]);const p=normalSource.normal[name],log=fs.readFileSync(p.log);assert.equal(sha(log),p.sha256);assert.match(log.toString(),/All tests passed!/);assert.doesNotMatch(log.toString(),/^not ok /m);}
   verifyPin(receiptSet.pins.marketAcceptance);assertSquareReleaseMarketV1(read(receiptSet.pins.marketAcceptance.path));
   assert.equal(git('ls-remote','origin','refs/heads/main').split(/\s+/)[0],binding.sourceBase,'main_advanced');assert.equal(git('ls-remote','origin','refs/heads/'+git('branch','--show-current')).split(/\s+/)[0],report.source.head);
  }
  verifyPin(binding.production525Ledger);const expectedLedger=unpack(binding.production525Ledger.path);verifyPin(binding.ca);verifyPin(binding.cli);
  const owner=require('dotenv').parse(fs.readFileSync('C:/grookai_vault/.env.local'));const route=validateRoute(owner);secrets=[owner.SUPABASE_DB_URL,route.password,decodeURIComponent(route.password)].filter(Boolean);
  assert.match(fs.readFileSync(root+'/supabase/config.toml','utf8'),new RegExp('project_id\\s*=\\s*"'+PROJECT+'"'));
  const config=marketPipelineDatabaseConfigV1(owner.SUPABASE_DB_URL,{SUPABASE_DB_CA_CERT:fs.readFileSync(binding.ca.path,'utf8')},{readOnly:true,applicationName:'grookai_consolidation_525_to531_v1'});assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.ssl.servername,route.hostname);assert.match(config.options,/default_transaction_read_only=on/);
  save('connection-preflight.json',{source:report.source,canonicalProject:PROJECT,allProofsVerified:true,tlsVerificationRequired:true,startupReadOnlyRequired:true,productionWriteAuthority:false});
  client=new(require('pg').Client)({...config,statement_timeout:90000,query_timeout:95000});await client.connect();await client.query('begin read only');
  const session=(await client.query("select current_database() database,current_setting('transaction_read_only') read_only,current_setting('default_transaction_read_only') default_read_only")).rows[0];validateSession(session,client.connection.stream.authorized);await client.query('rollback');report.session=session;report.tls={authorized:client.connection.stream.authorized,peerFingerprint256:client.connection.stream.getPeerCertificate().fingerprint256};
  const fullLedger=async()=>{const q=await client.query("begin isolation level repeatable read read only;select coalesce(jsonb_agg(to_jsonb(m) order by version),'[]'::jsonb) receipt from supabase_migrations.schema_migrations m;rollback;");return q.find(x=>x.rows?.[0]?.receipt).rows[0].receipt;};
  const before=await fullLedger();ledger(before,expectedLedger,baseline);report.full525LedgerBefore=pack('full525-ledger-before',before);
  const snapshots={};for(const[name,file]of[['catalog','reviewed_intake_public_catalog_v1.sql'],['security','vendor_pricing_security_snapshot_v1.sql']]){
   const q=fs.readFileSync(root+'/scripts/schema/'+file,'utf8');assert.match(q,/^begin\b[^;]*read only;/i);const result=await client.query(q);snapshots[name]=result.find(x=>x.rows?.[0]?.receipt).rows[0].receipt;report[name]=pack(name+'-production',snapshots[name]);
  }
  assert.equal(snapshots.catalog.read_only,'on');assert.equal(snapshots.security.readOnly,'on');const sanity=snapshots.catalog.sanity;assert.ok(sanity.cards>=40000&&sanity.sets>=150&&sanity.traits>=5000,'canonical_maturity_mismatch');report.sanity=sanity;
  const ownedCatalog=unpack(local.baseline525Catalog.path),ownedSecurity=unpack(local.baseline525Security.path);
  const installed=ownedSecurity.objects.filter(o=>o.kind==='function'&&o.schema==='public'&&o.name.startsWith('jungle_edition_price_row_restricted_valid_v1('));assert.equal(installed.length,1);assert.equal(sha(installed[0].facts.definition),'78ae38b7cd79b44ae65a75d320f723f5d8bc6501eabc79c0f3159afaddfd45ea');
  const{PostgreSQL}=require('@pgkit/schemainspect'),{Migration}=require('@pgkit/migra');const queries=Object.entries(new PostgreSQL({},'17.6')).filter(([k])=>k.endsWith('_QUERY'));
  async function model(s,schema){const map=new Map(queries.map(([k,q])=>[q,s[k]]));const m=await PostgreSQL.create({oneFirst:async()=>s.server_version,any:async q=>{assert.ok(map.has(q.sql));return map.get(q.sql);}});m.one_schema(schema);for(const k of['types','domains','materialized_views','composite_types'])m[k]=Object.fromEntries(Object.entries(m[k]).filter(([,v])=>v.schema===schema));return m;}
  const diffs={};for(const schema of SCHEMAS){const a=await model(ownedCatalog,schema),z=await model(snapshots.catalog,schema);if(schema==='public')report.columnOrderReconciliation=reconcileKnownTableColumnOrderV1(a,z);const m=await Migration.create(a,z,{schema});m.set_safety(false);m.add_all_changes(true);diffs[schema]=m.sql;fs.writeFileSync(out+'/'+schema+'-DIAGNOSTIC-DO-NOT-EXECUTE.sql',m.sql,{flag:'wx'});}
  requireParity(diffs,ownedSecurity,snapshots.security);report.securityExact=true;report.fullFourSchemaDiffEmpty=true;
  const packet=out+'/unlinked-exact531-packet';fs.mkdirSync(packet+'/supabase/migrations',{recursive:true});fs.copyFileSync(root+'/supabase/config.toml',packet+'/supabase/config.toml',fs.constants.COPYFILE_EXCL);for(const n of Object.keys(actual))fs.copyFileSync(root+'/supabase/migrations/'+n,packet+'/supabase/migrations/'+n,fs.constants.COPYFILE_EXCL);
  assert.equal(fs.existsSync(packet+'/supabase/.temp'),false);const cli=spawnSync(binding.cli.path,cliArguments(owner.SUPABASE_DB_URL,packet),{env:cliEnvironment(process.env,binding.ca.path),cwd:packet,encoding:'utf8',windowsHide:true,timeout:120000,maxBuffer:8000000});assert.ifError(cli.error);
  let log=cli.stdout+cli.stderr;for(const value of secrets)log=log.replaceAll(value,'[REDACTED]');fs.writeFileSync(out+'/exact-six-readonly-dryrun.log',log,{flag:'wx'});report.pending=dryRunPlan(log,cli.status,binding.pending);
  const after=await fullLedger();ledger(after,expectedLedger,baseline);assert.deepEqual(after,before,'ledger_changed_during_readonly_dryrun');report.full525LedgerAfter=pack('full525-ledger-after',after);report.pass=true;
 }catch(e){let message=e.message;for(const value of secrets)message=message.replaceAll(value,'[REDACTED]');report.error=message;process.exitCode=1;await client?.query('rollback').catch(()=>{});}
 finally{await client?.end().catch(()=>{});report.finishedAt=new Date().toISOString();save('result.json',report);console.log(JSON.stringify({version:VERSION,pass:report.pass,phase,source:report.source,error:report.error??null,out,productionWrites:0}));}
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await main();

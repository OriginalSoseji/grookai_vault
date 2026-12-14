import fs from 'node:fs';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';import {createRequire} from 'node:module';import {gzipSync,gunzipSync} from 'node:zlib';import {execFileSync} from 'node:child_process';
import {marketPipelineDatabaseConfigV1} from '../../backend/pricing/market_pipeline_database_config_v1.mjs';
import {reconcileKnownTableColumnOrderV1} from './column_order_reconciliation_v1.mjs';
import {VERSION,BINDING_SHA256,PROJECT,SCHEMAS,sha256,validateInvocation,verifyPin,validateHistory,validateLedger,validateSession,validateRoute,validateEnvironment,validateLab,validateLocalState,requireParity,validateOriginalGate} from './consolidation_schema_baseline_524_policy_v1.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url)).replaceAll('\\','/').replace(/\/$/,'');
const base='C:/grookai_vault_operator_artifacts/final_integration_release_20261125';
const out=validateInvocation(process.argv.slice(2),base);validateEnvironment(process.env);
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),bindingFile=root+'/scripts/schema/consolidation_schema_baseline_524_v1.json';
verifyPin({path:bindingFile,sha256:BINDING_SHA256});
const binding=read(bindingFile);assert.equal(binding.version,VERSION);assert.equal(binding.project,PROJECT);
fs.mkdirSync(out);const save=(name,value)=>fs.writeFileSync(out+'/'+name,JSON.stringify(value,null,2)+'\n',{flag:'wx'});
const report={version:VERSION,startedAt:new Date().toISOString(),pass:false,productionWrites:0,ordinaryDefaultGatePass:false,ordinaryDefaultGateWaived:false,schemaDiffs:{}};
let client,password='';
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',timeout:60000,maxBuffer:128000000,windowsHide:true}).trim();
const local=q=>execFileSync('docker',['exec','-i',binding.database.name,'psql','-X','-qAt','-U','postgres','-d','postgres','-v','ON_ERROR_STOP=1'],{input:q,encoding:'utf8',timeout:120000,maxBuffer:128000000,windowsHide:true}).trim();
const pack=(name,value)=>{const p=out+'/'+name+'.private.json.gz';fs.writeFileSync(p,gzipSync(Buffer.from(JSON.stringify(value)),{mtime:0}),{flag:'wx'});return{path:p,sha256:sha256(fs.readFileSync(p))};};
try{
 const require=createRequire(root+'/package.json');
 for(const name of ['@pgkit/client','@pgkit/migra','@pgkit/schemainspect'])assert.equal(require(name+'/package.json').version,'0.6.1','inspection_dependency_changed');
 for(const pin of binding.proofPins)verifyPin(pin);
 for(const [name,sha256] of Object.entries(binding.repositoryInputs))verifyPin({path:root+'/'+name,sha256});
 validateOriginalGate(fs.readFileSync(root+'/scripts/migration_preflight_strict.ps1','utf8'),binding.originalStrictGateSha256);
 const history=Object.fromEntries(fs.readdirSync(root+'/supabase/migrations').filter(n=>/^\d+.*\.sql$/.test(n)).sort().map(n=>[n,sha256(fs.readFileSync(root+'/supabase/migrations/'+n))]));validateHistory(history,binding.history);
 const git=(...a)=>execFileSync('git',['--no-optional-locks','-C',root,...a],{encoding:'utf8'}).trim();assert.equal(git('diff','--name-only'),'','source_must_be_staged_and_stable');
 report.source={base:git('rev-parse','HEAD'),candidateTree:git('write-tree'),entrySha256:sha256(fs.readFileSync(root+'/scripts/migration_preflight_strict.ps1')),implementationSha256:sha256(fs.readFileSync(fileURLToPath(import.meta.url))),policySha256:sha256(fs.readFileSync(root+'/scripts/schema/consolidation_schema_baseline_524_policy_v1.mjs')),bindingSha256:sha256(fs.readFileSync(bindingFile)),node:process.version};
 const lab=binding.labRoot;
 for(const name of ['prefix','alias-stage','full-stage'])assert.equal(fs.existsSync(lab+'/'+name+'/supabase/.temp/project-ref'),false,'lab_must_remain_unlinked');
 validateLab(JSON.parse(docker('inspect',binding.database.name))[0],JSON.parse(docker('network','inspect',binding.projectName))[0],JSON.parse(docker('inspect',binding.projectName+'-relay'))[0],binding);
 for(const phase of ['prepare','reset-prefix','aliases','complete'])assert.equal(read(lab+'/phase-'+phase+'-result.json').pass,true,'replay_stage_failed:'+phase);
 for(const command of ['start-prefix','reset-prefix','push-through-512','complete-history-524','noop-history-524'])assert.equal(read(lab+'/'+command+'-command-result.json').exitCode,0,'official_cli_failed:'+command);
 const proof=read(lab+'/diagnostic-replay-proof.json');assert.equal(proof.sourceBytesUnchanged,true);assert.equal(proof.migrations,524);assert.equal(proof.strictGateWaived,false);assert.equal(read(lab+'/gateway-reset-result.json').pass,true);
 report.localState=JSON.parse(local("begin read only;select jsonb_build_object('users',(select count(*) from auth.users),'cards',(select count(*) from public.card_prints),'copies',(select count(*) from public.vault_item_instances),'aliases',(select count(*) from public.card_print_identity_aliases),'workers',current_setting('max_worker_processes'),'ledger',(select json_agg(version order by version) from supabase_migrations.schema_migrations));rollback;"));validateLocalState(report.localState,binding);
 const queries={};for(const [name,file] of [['catalog','reviewed_intake_public_catalog_v1.sql'],['security','vendor_pricing_security_snapshot_v1.sql']]){queries[name]=fs.readFileSync(root+'/scripts/schema/'+file,'utf8');assert.match(queries[name],/^begin\b[^;]*\bread only;/i);}
 save('preflight.json',{at:new Date().toISOString(),project:PROJECT,source:report.source,proofPinsVerified:binding.proofPins.length,readOnlyStartupRequired:true,explicitReadOnlyTransactions:true,verifiedTlsRequired:true,targetOverrideAccepted:false,generatedSqlExecutable:false});
 const owner=require('dotenv').parse(fs.readFileSync('C:/grookai_vault/.env.local'));const route=validateRoute(owner);password=decodeURIComponent(route.password);
 assert.match(fs.readFileSync(root+'/supabase/config.toml','utf8'),new RegExp('project_id\\s*=\\s*"'+PROJECT+'"'));
 const config=marketPipelineDatabaseConfigV1(owner.SUPABASE_DB_URL,{SUPABASE_DB_CA_CERT:fs.readFileSync('C:/Users/ccabr/Downloads/prod-ca-2021.crt','utf8')},{readOnly:true,applicationName:'grookai_consolidation_baseline524_v1'});assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.ssl.servername,route.hostname);assert.match(config.options,/default_transaction_read_only=on/);
 client=new(require('pg').Client)({...config,statement_timeout:90000,query_timeout:95000});await client.connect();await client.query('begin read only');
 report.session=(await client.query("select current_database() database,current_setting('transaction_read_only') read_only,current_setting('default_transaction_read_only') default_read_only,current_setting('server_version') server_version")).rows[0];validateSession(report.session,client.connection.stream.authorized);report.tls={authorized:client.connection.stream.authorized,protocol:client.connection.stream.getProtocol(),peerFingerprint256:client.connection.stream.getPeerCertificate().fingerprint256};await client.query('rollback');
 const snapshots={};report.snapshots={};
 for(const [name,q] of Object.entries(queries)){
  const returned=await client.query(q);const remote=returned.find(x=>x.rows?.[0]?.receipt).rows[0].receipt;const owned=JSON.parse(local(q));snapshots[name]={local:owned,remote};report.snapshots[name]={local:pack(name+'-local',owned),remote:pack(name+'-remote',remote)};
 }
 assert.equal(snapshots.catalog.remote.read_only,'on');assert.equal(snapshots.security.remote.readOnly,'on');report.sanity=snapshots.catalog.remote.sanity;assert.ok(report.sanity.cards>=40000&&report.sanity.sets>=150&&report.sanity.traits>=5000,'canonical_maturity_mismatch');
 validateLedger(snapshots.catalog.remote.LEDGER,history);validateLedger(snapshots.catalog.local.LEDGER,history);report.ledger=524;
 const {PostgreSQL}=require('@pgkit/schemainspect'),{Migration}=require('@pgkit/migra');const inspectionQueries=Object.entries(new PostgreSQL({},'17.6')).filter(([k])=>k.endsWith('_QUERY'));
 async function model(snapshot,schema){const map=new Map(inspectionQueries.map(([k,q])=>[q,snapshot[k]]));const m=await PostgreSQL.create({oneFirst:async()=>snapshot.server_version,any:async q=>{assert.ok(map.has(q.sql),'unbound_inspection_query');return map.get(q.sql);}});m.one_schema(schema);for(const k of ['types','domains','materialized_views','composite_types'])m[k]=Object.fromEntries(Object.entries(m[k]).filter(([,v])=>v.schema===schema));return m;}
 const prior=read(binding.comparisonProof.path);const baseline=JSON.parse(gunzipSync(fs.readFileSync(prior.snapshots.catalog.local.path)));const baselineSecurity=JSON.parse(gunzipSync(fs.readFileSync(prior.snapshots.security.local.path)));const sqlBySchema={};
 for(const schema of SCHEMAS){
  const original=await model(baseline,schema),owned=await model(snapshots.catalog.local,schema),remote=await model(snapshots.catalog.remote,schema);
  const unchanged=await Migration.create(original,owned,{schema});unchanged.set_safety(false);unchanged.add_all_changes(true);assert.equal(unchanged.sql.trim(),'','retained_lab_schema_changed:'+schema);
  if(schema==='public')report.existingColumnOrderReconciliation=reconcileKnownTableColumnOrderV1(owned,remote);
  const diff=await Migration.create(owned,remote,{schema});diff.set_safety(false);diff.add_all_changes(true);sqlBySchema[schema]=diff.sql;fs.writeFileSync(out+'/'+schema+'-DIAGNOSTIC-DO-NOT-EXECUTE.sql',diff.sql,{flag:'wx'});report.schemaDiffs[schema]={bytes:Buffer.byteLength(diff.sql),sha256:sha256(diff.sql)};
 }
 assert.deepEqual(baselineSecurity,snapshots.security.local,'retained_lab_security_changed');requireParity(sqlBySchema,snapshots.security.local,snapshots.security.remote);report.securityExact=true;report.pass=true;
}catch(e){report.error=String(e.message);if(password)report.error=report.error.split(password).join('[REDACTED]');process.exitCode=1;await client?.query('rollback').catch(()=>{});}finally{await client?.end().catch(()=>{});report.finishedAt=new Date().toISOString();save('result.json',report);console.log(JSON.stringify({version:VERSION,pass:report.pass,ledger:report.ledger,securityExact:report.securityExact,error:report.error??null,out}));}

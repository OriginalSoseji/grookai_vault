import assert from 'node:assert/strict';import * as fs from 'node:fs';import path from 'node:path';import * as vm from 'node:vm';import * as url from 'node:url';import * as crypto from 'node:crypto';import os from 'node:os';
const A=path.resolve(path.dirname(url.fileURLToPath(import.meta.url)),'../..');const O=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-mee-recovery-test-'));
const fixed='2026-08-31T20:41:07.000Z';
class FixedDate extends Date{constructor(...a){super(...(a.length?a:[fixed]));}static now(){return Date.parse(fixed);}}
const hash=b=>crypto.createHash('sha256').update(b).digest('hex');
const sourceIndex={source_commit:'contract-fixture-source',source_tree:null};
const valid={id:'synthetic-phase',pipeline:'mee_nightly',phase:'listing_ingest',run_key:'synthetic-prior',status:'succeeded',failed_count:0,started_at:'2026-08-31T15:37:29.794Z',finished_at:'2026-08-31T15:37:34.114Z',payload:{child_report:{package_id:'MARKET-LISTING-NIGHTLY-PIPELINE-V2',outcome:'completed_no_results',provider_phase_count:1,source_acquisition_run:{id:'synthetic-source',run_key:'synthetic-source-key'},boundary:{public_pricing_writes:false,app_visible_pricing_writes:false,canonical_identity_writes:false,vault_writes:false,deletes:false}}}};
const cases=[];const moduleEvidence=new Map();
async function fixture(label,{rows=[],lookupError=false,lock=true,ledgerFailure=null,childFailure=null,normalization=false,disabled=false,route=null,dry=false}={}){
 const lab=fs.mkdtempSync(path.join(O,label+'-'));const repo=path.join(lab,'repo');const root=path.join(lab,'runtime evidence');
 const guard=p=>{p=path.resolve(p);const r=path.relative(lab,p);assert(r!==''&&!r.startsWith('..')&&!path.isAbsolute(r),'owned fixture paths required');return p;};
 const calls=[],queries=[],clients=[],reports=[];
 const env={MEE_RUNTIME_ARTIFACT_ROOT:root,MEE_NIGHTLY_ALLOW_RUN:'1',MEE_NIGHTLY_PROVIDER_CALLS_ENABLED:disabled?'0':'1',SUPABASE_DB_URL:route??'postgresql://synthetic:synthetic@db.ycdxbpibncqcchqiihfz.supabase.co:5432/postgres?sslmode=verify-full'};
 const args=dry?['--dry-run']:['--run',...(normalization?['--normalization-only']:[])];
 const proc={env,argv:['node','fixture-worker',...args],platform:'linux',cwd:()=>repo,exitCode:0};
 class FakeClient{
  constructor(config){this.config=config;this.ended=false;clients.push(this);}
  async connect(){assert(this.config.ssl?.rejectUnauthorized===true,'verified remote TLS required');}
  async query(sql,params){queries.push({sql,params});
   if(sql.includes('pg_try_advisory_lock'))return{rows:[{acquired:lock}]};
   if(sql.includes('pg_advisory_unlock'))return{rows:[{released:true}]};
   if(sql.startsWith('select id, pipeline, phase, run_key')){if(lookupError)throw new Error('synthetic lookup refusal');return{rows};}
   if(sql.includes('insert into public.market_pricing_pipeline_phase_runs')){if(ledgerFailure===params[0])throw new Error('synthetic ledger refusal');return{rows:[]};}
   throw new Error('unapproved synthetic query');
  }
  async end(){this.ended=true;}
 }
 const stubFs={chmodSync:p=>guard(p),existsSync:p=>{guard(p);return true;},mkdirSync:(p,o)=>fs.mkdirSync(guard(p),o),mkdtempSync:p=>fs.mkdtempSync(guard(p)),readFileSync:(p,...a)=>fs.readFileSync(guard(p),...a),readdirSync:(p,...a)=>fs.readdirSync(guard(p),...a),renameSync:(a,b)=>fs.renameSync(guard(a),guard(b)),statfsSync:p=>{guard(p);return{bavail:64*1024*1024,bsize:4096};},rmSync:()=>{throw new Error('fixture deletion refused');},writeFileSync:(p,data,...a)=>{p=guard(p);fs.writeFileSync(p,data,...a);if(p.endsWith('.json')&&path.basename(p).startsWith('mee_nightly_droplet_worker_v1_'))reports.push(JSON.parse(String(data)));}};
 const children={spawnSync:(command,args)=>{calls.push({command,args});const joined=[command,...args].join(' ');const failed=childFailure&&joined.includes(childFailure);return{status:failed?1:0,signal:null,stdout:'{}',stderr:failed?'synthetic child failure':''};}};
 const context=vm.createContext({process:proc,Date:FixedDate,console:{log:()=>{},error:()=>{}},Buffer,URL,setTimeout,clearTimeout});
 const stubs={'node:fs':stubFs,'node:child_process':children,'node:crypto':crypto,'node:path':{default:path},'node:url':url,'node:os':{default:{...os,tmpdir:()=>path.join(lab,'temp')}},pg:{default:{Client:FakeClient}}};
 const cache=new Map();
 const linker=async(spec,parent)=>{
  let id=spec;
  if(spec.startsWith('.'))id=path.posix.normalize(path.posix.join(path.posix.dirname(parent.identifier),spec));
  if(cache.has(id))return cache.get(id);
  let m;
  if(id==='backend/env.mjs')m=new vm.SyntheticModule([],function(){},{context,identifier:id});
  else if(Object.hasOwn(stubs,id)){const values=stubs[id];m=new vm.SyntheticModule(Object.keys(values),function(){for(const[k,v]of Object.entries(values))this.setExport(k,v);},{context,identifier:id});}
  else{
   assert(!id.startsWith('../')&&!path.isAbsolute(id)&&id.endsWith('.mjs'),'unapproved module '+id);
   const over=path.join(O,'source',...id.split('/'));const actual=fs.existsSync(over)?over:path.join(A,...id.split('/'));
   const bytes=fs.readFileSync(actual);moduleEvidence.set(actual,{path:actual,sha256:hash(bytes)});
   m=new vm.SourceTextModule(bytes.toString('utf8'),{context,identifier:id,initializeImportMeta:meta=>{meta.url=url.pathToFileURL(path.join(repo,...id.split('/'))).href;},importModuleDynamically:()=>{throw new Error('dynamic imports refused');}});
  }
  cache.set(id,m);return m;
 };
 const entry=await linker('scripts/workers/mee_nightly_droplet_worker_v1.mjs',{identifier:'entry.mjs'});await entry.link(linker);await entry.evaluate({timeout:5000});
 assert.equal(reports.length,1,'durable local report '+label);const report=reports[0];
 assert(clients.every(c=>c.ended),'all owned synthetic database clients closed '+label);
 assert.equal(report.phase_plan.find(p=>p.key==='final_fast_readback').non_blocking,false);
 for(const key of ['public_pricing_views','app_visible_pricing','public_price_rollups','pricing_observations_writes','identity_table_writes','vault_writes','image_storage_writes','migrations','global_apply'])assert.equal(report.boundary[key],false);
 const listing=calls.filter(c=>c.args?.includes('scripts/workers/market_listing_nightly_pipeline_v2.mjs'));
 return{lab,repo,root,report,proc,calls,queries,clients,listing,load:async relative=>{const m=await linker(relative,{identifier:'entry.mjs'});if(m.status==='unlinked')await m.link(linker);if(m.status!=='evaluated')await m.evaluate({timeout:5000});return m.namespace;}};
}
async function worker(name,options,check){const f=await fixture(name,options);check(f);cases.push({name,pass:true,synthetic_children:f.calls.length,synthetic_queries:f.queries.length,actual_external_calls:0});return f;}
await worker('valid-prior-acquisition',{rows:[valid]},f=>{assert.equal(f.listing.length,0);assert.equal(f.proc.exitCode,0);assert(f.report.execution.some(p=>p.reason==='same_utc_day_successful_listing_ingest_reused'));});
await worker('fresh-acquisition',{rows:[]},f=>{assert.equal(f.listing.length,1);assert.equal(f.proc.exitCode,0);});
for(const[label,row]of [['malformed-prior',{...valid,failed_count:'invalid'}],['failed-prior',{...valid,status:'failed'}],['incomplete-prior',{...valid,finished_at:null}]])await worker(label,{rows:[row]},f=>{assert.equal(f.listing.length,0);assert.equal(f.proc.exitCode,1);assert(f.report.findings.includes('same_day_listing_ingest_state_unqualified'));});
await worker('lookup-refusal',{lookupError:true},f=>{assert.equal(f.listing.length,0);assert.equal(f.proc.exitCode,1);});
await worker('bounded-lookup-overflow',{rows:Array.from({length:11},()=>valid)},f=>{assert.equal(f.listing.length,0);assert.equal(f.proc.exitCode,1);});
await worker('lock-refusal',{lock:false},f=>{assert.equal(f.calls.length,0);assert.equal(f.proc.exitCode,1);assert.equal(f.clients.length,1);});
await worker('reuse-ledger-refusal',{rows:[valid],ledgerFailure:'listing_ingest'},f=>{assert.equal(f.listing.length,0);assert.equal(f.proc.exitCode,1);assert(f.report.findings.includes('phase_ledger_write_failed:listing_ingest_reuse'));});
await worker('preflight-ledger-refusal',{ledgerFailure:'preflight_fast_readback'},f=>{assert.equal(f.listing.length,0);assert.equal(f.proc.exitCode,1);});
await worker('provider-disabled',{disabled:true},f=>{assert.equal(f.calls.length,0);assert.equal(f.clients.length,0);assert.equal(f.proc.exitCode,1);});
await worker('normalization-only',{normalization:true},f=>{assert.equal(f.listing.length,0);assert.equal(f.queries.filter(q=>q.sql.startsWith('select id, pipeline')).length,0);assert.equal(f.proc.exitCode,0);});
await worker('noncanonical-database',{route:'postgresql://synthetic:synthetic@wrong.example/postgres'},f=>{assert.equal(f.calls.length,0);assert.equal(f.clients.length,0);assert.equal(f.proc.exitCode,1);assert(f.report.findings.includes('nightly_worker_execution_failed'));});
await worker('blocking-listing-failure',{childFailure:'market_listing_nightly_pipeline_v2.mjs'},f=>{assert.equal(f.listing.length,1);assert.equal(f.proc.exitCode,1);assert(!f.calls.some(c=>c.args?.includes('scripts/audits/market_evidence_engine_acquisition_batch_v1.mjs')));assert(f.report.findings.includes('phase_failed:listing_ingest'));});
await worker('warning-only-preflight',{childFailure:'market_evidence_fast_post_ingest_review_readback_v1.mjs'},f=>{assert.equal(f.listing.length,1);assert.equal(f.proc.exitCode,1);assert(f.report.findings.includes('phase_failed:final_fast_readback'));});
const isolated=await worker('credential-free-dry-run',{dry:true},f=>{assert.equal(f.clients.length,0);assert.equal(f.proc.exitCode,0);});
const pipeline=await isolated.load('scripts/workers/market_listing_nightly_pipeline_v2.mjs');
const policy=await isolated.load('backend/pricing/mee_nightly_runtime_policy_v1.mjs');
const proposed=await isolated.load('backend/pricing/market_listing_acquisition_dry_run_plan_v1.mjs');
const originalPlanGoldens={"empty": "717a6227d0c00e66f3780fb6dea6d638a7ab540d7d610ab05ffce673c7d61069", "one": "2c4f90a2efdc388d0e8b206be45647921255aa40842dbd7d9a23e029b975ea1c", "reverse": "7ef758f799a93b356cda52965e89428bde85d0371c19239173a784635ecd9ee2", "two": "7ef758f799a93b356cda52965e89428bde85d0371c19239173a784635ecd9ee2"};
const target=id=>({card_print_id:`00000000-0000-0000-0000-${id.padStart(12,'0')}`,card_printing_id:`10000000-0000-0000-0000-${id.padStart(12,'0')}`,gv_id:'GV-TEST-'+id,printing_gv_id:'GV-TEST-'+id+'-HOLO',name:'Test Card '+id,set_code:'test',set_name:'Test Set',number_plain:id,finish_key:'holo',ebay_query_text:'Pokemon Test Card '+id+' holo',acquisition_priority:'priority_variant_finish'});
for(const[caseName,targets]of [['empty',[]],['one',[target('1')]],['two',[target('1'),target('2')]],['reverse',[target('2'),target('1')]]]){
 const options={targets,setShelfPageBudget:0,generatedAt:fixed};
 const after=proposed.buildMarketListingAcquisitionDryRunPlanV1(options);
 assert.equal(hash(Buffer.from(JSON.stringify(after))),originalPlanGoldens[caseName],caseName+' existing plan preservation');cases.push({name:'exact-plan-preservation-'+caseName,pass:true,actual_external_calls:0});
}
const plan=proposed.buildMarketListingAcquisitionDryRunPlanV1({targets:[target('1')],setShelfPageBudget:0,generatedAt:fixed});
const cursor={cycle_complete:false,source_manifest_hash:plan.request_manifest_hash_sha256,source_request_count:plan.acquisition_requests.length,cycle_ordinal:1,batch_ordinal:1,next_start_index:0};
assert.equal(pipeline.validateFrozenDryRunPlanV2({plan,previousCursor:cursor}).request_manifest_hash,plan.request_manifest_hash_sha256);cases.push({name:'current-plan-recovered-pipeline-frozen-manifest-handshake',pass:true});
assert.throws(()=>pipeline.validateFrozenDryRunPlanV2({plan:{...plan,request_manifest_hash_sha256:'changed'},previousCursor:cursor}));cases.push({name:'frozen-manifest-change-refused',pass:true});
const good={previous:{...cursor,next_start_index:1},sourceManifestHash:cursor.source_manifest_hash,sourceRequestCount:cursor.source_request_count};
assert.equal(policy.resolveAcquisitionCursorV1(good).start_index,1);cases.push({name:'cursor-resumes-without-reset',pass:true});
for(const[name,options]of [
 ['refresh-incomplete',{...good,acquisitionMode:'refresh'}],
 ['missing-cursor-index',{...good,previous:{...good.previous,next_start_index:null}}],
 ['cursor-overflow',{...good,previous:{...good.previous,next_start_index:cursor.source_request_count+1}}],
 ['manifest-replacement',{...good,sourceManifestHash:'changed'}],
 ['unknown-completion-state',{...good,previous:{...good.previous,cycle_complete:null}}],
 ['unsafe-count',{...good,sourceRequestCount:Number.MAX_SAFE_INTEGER+1}],
]){assert.throws(()=>policy.resolveAcquisitionCursorV1(options),name);cases.push({name,pass:true});}
assert.equal(policy.classifyPipelineOutcomeV1([]),'failed_before_writes');cases.push({name:'empty-pipeline-cannot-complete',pass:true});
const zero={phases:{daily_batch_fetch:{status:0,child_output:{summary:{successful_zero_result:true,acquisition_outcome:'fetched_success_no_results'}}}}};
assert.equal(pipeline.shouldSkipZeroResultDownstreamV2({state:zero,phaseKey:'run_scoped_readback'}),true);assert.equal(pipeline.shouldSkipZeroResultDownstreamV2({state:zero,phaseKey:'daily_batch_backfill_apply'}),false);cases.push({name:'zero-results-preserve-required-receipt-apply',pass:true});
assert.equal(pipeline.pipelineStateIsResumableV2({status:'started'}),true);assert.equal(pipeline.pipelineStateIsResumableV2({status:'failed'}),false);cases.push({name:'terminal-failure-is-not-unfinished-resume',pass:true});
const proof={at:new Date().toISOString(),pass_combined_local_fixtures:true,source_commit:sourceIndex.source_commit,source_tree:sourceIndex.source_tree,source_inputs:[...moduleEvidence.values()],cases:cases.length,results:cases,actual_source_modules:[...moduleEvidence.values()],worker_cases:16,complete_source_normal_qualification:false,authoritative_source_adopted:false,actual_provider_SQL_network_dispatches_controls_or_production_operations:0,limitations:'Full worker runs use inert child/database fixtures. Pipeline exports are evaluated without invoking main. Actual child-runtime artifact routing, schema/runtime/receipt acceptance and normal source qualification remain separate.'};
fs.writeFileSync(path.join(O,'combined-qualification.json'),JSON.stringify(proof,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({pass:true,cases:cases.length,whole_worker_fixture_cases:16,plan_fingerprints_preserved:true,no_provider_refetch_on_unknown_state:true,blocking_final_readback_preserved:true,actual_external_calls:0}));

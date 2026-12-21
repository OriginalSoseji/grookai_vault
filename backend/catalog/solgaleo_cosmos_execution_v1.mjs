import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {gzipSync,gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
import {buildPlan,readFrame,classify,assertRetained,readInsertSchema,PLAN_SHA256} from './solgaleo_cosmos_proposal_v2.mjs';
import {readM6aTransactionPreservationV2,assertM6aTransactionPreservationV2,assertM6aTransactionPreservationContextV2,assertM6aCommitReceiptWriterV2} from './m6a_transaction_preservation_v2.mjs';
import {assertExecuteCanonWriteV1} from '../lib/contracts/execute_canon_write_v1.mjs';
import {assertWarehouseTransactionContextV1} from '../warehouse/transaction_context_v1.mjs';
import {readSolgaleoCosmosCommandV1,SOLGALEO_COSMOS_STAGES_V1} from '../operations/solgaleo_cosmos_command_v1.mjs';
import {reviewedSolgaleoSourceRecordV1,qualifySolgaleoCosmosOriginalsV1} from '../../scripts/audits/solgaleo_cosmos_source_review_v1.mjs';
import {assertSolgaleoCosmosConservationFrameV3,readSolgaleoCosmosConservationFrameV3,assertSolgaleoCosmosConservationUnchangedV3} from './solgaleo_cosmos_conservation_reader_v3.mjs';
import {captureSolgaleoCosmosConservationV3,proveSolgaleoCosmosConservationV3} from './solgaleo_cosmos_transaction_conservation_v3.mjs';

export const SOLGALEO_COSMOS_EXECUTION_V1='SOLGALEO_COSMOS_EXECUTION_V1';
export const SOLGALEO_COSMOS_QUALIFICATION_DATABASE_V1='grookai_solgaleo_launch_execution_20261216_v1';
const root=fileURLToPath(new URL('../../',import.meta.url));
const sha=b=>createHash('sha256').update(b).digest('hex');
const same=(a,b,message)=>assert.equal(hash(a),hash(b),message);
const qi=s=>{assert.match(s,/^[a-z0-9_]+$/);return '"'+s+'"';};
const rows=async(c,sql,args=[])=>(await c.query(sql,args)).rows;

export function solgaleoCosmosExecutionCodeBindingV1(){
 const seen=new Map();
 function add(file){
  assert.ok(!path.isAbsolute(file)&&!file.split('/').includes('..'));if(seen.has(file))return;
  const absolute=path.resolve(root,file);assert.equal(fs.realpathSync(absolute),absolute,'SOLGALEO_PRODUCER_SYMLINK');
  const bytes=fs.readFileSync(absolute);seen.set(file,{file,sha256:sha(bytes)});
  if(file.endsWith('.mjs'))for(const m of bytes.toString('utf8').matchAll(/(?:from\s*|import\s*)['"](\.{1,2}\/[^'"]+\.(?:mjs|json))['"]/g))add(path.relative(root,path.resolve(path.dirname(absolute),m[1])).replaceAll('\\','/'));
 }
 for(const file of ['backend/catalog/solgaleo_cosmos_execution_v1.mjs','backend/operations/solgaleo_cosmos_outcome_v1.mjs','scripts/workers/solgaleo_cosmos_outcome_handlers_v1.mjs','scripts/workers/founder_outcome_workflow_executor_v1.mjs','docs/CONTRACT_INDEX.md','docs/contracts/SOLGALEO_COSMOS_EXECUTION_V1.md','package-lock.json','backend/package-lock.json','scripts/contracts/certs/supabase-prod-ca-2021.crt'])add(file);
 for(const name of ['proposal-registry-v2.json','master-admissible-fact.json','source-review.json'])add('docs/audits/english_master_index_completion_v1/solgaleo_cosmos_positive_fact_20261201/'+name);
 const files=[...seen.values()].sort((a,b)=>a.file.localeCompare(b.file));return {files,fingerprint:hash(files)};
}

function qualifyBundle(bundle){
 assert.equal(typeof bundle,'string');assert.ok(bundle.length<6*1024*1024,'SOLGALEO_EVIDENCE_BUNDLE_TOO_LARGE');
 const compressed=Buffer.from(bundle,'base64');assert.equal(compressed.toString('base64'),bundle);
 const decoded=JSON.parse(gunzipSync(compressed,{maxOutputLength:8*1024*1024}));assert.equal(decoded.length,4);
 const originals=new Map(decoded.map(x=>{assert.equal(typeof x.id,'string');assert.equal(typeof x.bytes,'string');const b=Buffer.from(x.bytes,'base64');assert.equal(b.toString('base64'),x.bytes);return [x.id,b];}));
 assert.equal(originals.size,4);return qualifySolgaleoCosmosOriginalsV1(reviewedSolgaleoSourceRecordV1(),originals);
}

export async function readSolgaleoCosmosNativeScopeV1(c){
 const native=await readM6aTransactionPreservationV2(c);
 const counters=await rows(c,"select relid::text oid,schemaname schema,relname name,n_tup_ins::text inserts,n_tup_upd::text updates,n_tup_del::text deletes from pg_stat_xact_all_tables where schemaname !~ '^pg_' and schemaname<>'information_schema' order by schemaname,relname");
 const names=await rows(c,"select n.nspname schema,c.relname name from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='S' and n.nspname !~ '^pg_' and n.nspname<>'information_schema' order by n.nspname,c.relname");
 const sequences=[];for(const n of names)sequences.push({...n,...(await rows(c,`select last_value::text,log_cnt::text,is_called from ${qi(n.schema)}.${qi(n.name)}`))[0]});
 return {native,counters,sequences};
}

export function freezeSolgaleoCosmosExecutionPlanV1({frame,nativeScope,conservationFrame,originals,sourceCommitSha,preparedAt=new Date().toISOString(),qualificationOnly=true}){
 // Until the live graph/security producer is independently admitted, no file
 // or caller flag can turn this component into a production proposal.
 assert.equal(qualificationOnly,true,'SOLGALEO_PRODUCTION_FRAME_NOT_ADMITTED');
 assertSolgaleoCosmosConservationFrameV3(conservationFrame);assert.equal(conservationFrame.source_commit_sha,sourceCommitSha);
 assert.equal(classify(frame),'before');assertM6aTransactionPreservationContextV2(nativeScope.native);assert.ok(nativeScope.counters.length>=487);assert.ok(nativeScope.sequences.length>=22);
 assert.equal(conservationFrame.retained_frame_sha256,hash(frame),'SOLGALEO_GRAPH_BEFORE_FRAME_MISMATCH');
 assert.ok(originals instanceof Map);qualifySolgaleoCosmosOriginalsV1(reviewedSolgaleoSourceRecordV1(),originals);
 const evidence=gzipSync(Buffer.from(JSON.stringify([...originals].map(([id,bytes])=>({id,bytes:bytes.toString('base64')})))),{level:9}).toString('base64');
 assert.match(sourceCommitSha??'',/^[a-f0-9]{40}$/);const start=Date.parse(preparedAt);assert.ok(Number.isFinite(start)&&start<=Date.now()+300000);
 const body={version:SOLGALEO_COSMOS_EXECUTION_V1,project_ref:'ycdxbpibncqcchqiihfz',source_commit_sha:sourceCommitSha,qualification_only:true,prepared_at:new Date(start).toISOString(),expires_at:new Date(start+86400000).toISOString(),proposal_sha256:PLAN_SHA256,code_binding:solgaleoCosmosExecutionCodeBindingV1(),before_frame:frame,before_frame_sha256:hash(frame),conservation_frame:conservationFrame,native_scope:nativeScope,evidence_bundle_gzip_base64:evidence,expected:{raw_imports:1,card_printings:1,card_printing_truth_reviews:1},exclusions:{existing_updates:0,deletes:0,parents:0,identities:0,aliases:0,mappings:0,images:0,owners:0,prices:0,publication:0,schema:0,sequence_calls:0}};
 return {...body,fingerprint:hash(body)};
}

export function assertSolgaleoCosmosExecutionPlanV1(plan,{timely=true}={}){
 const {fingerprint,...body}=plan??{};assert.equal(hash(body),fingerprint,'SOLGALEO_EXECUTION_PLAN_CHANGED');assert.equal(plan.version,SOLGALEO_COSMOS_EXECUTION_V1);assert.equal(plan.project_ref,'ycdxbpibncqcchqiihfz');assert.equal(plan.qualification_only,true,'SOLGALEO_PRODUCTION_FRAME_NOT_ADMITTED');
 assert.equal(plan.proposal_sha256,PLAN_SHA256);assert.equal(plan.before_frame_sha256,hash(plan.before_frame));assert.equal(classify(plan.before_frame),'before');assertM6aTransactionPreservationContextV2(plan.native_scope.native);same(plan.code_binding,solgaleoCosmosExecutionCodeBindingV1(),'SOLGALEO_PRODUCER_CHANGED');same(plan.expected,{raw_imports:1,card_printings:1,card_printing_truth_reviews:1});same(plan.exclusions,{existing_updates:0,deletes:0,parents:0,identities:0,aliases:0,mappings:0,images:0,owners:0,prices:0,publication:0,schema:0,sequence_calls:0});
 assertSolgaleoCosmosConservationFrameV3(plan.conservation_frame);assert.equal(plan.conservation_frame.source_commit_sha,plan.source_commit_sha);
 assert.equal(plan.conservation_frame.retained_frame_sha256,plan.before_frame_sha256,'SOLGALEO_GRAPH_BEFORE_FRAME_MISMATCH');
 const start=Date.parse(plan.prepared_at),end=Date.parse(plan.expires_at);assert.ok(Number.isFinite(start)&&end-start===86400000);if(timely)assert.ok(start<=Date.now()&&end>Date.now(),'SOLGALEO_PLAN_EXPIRED_OR_FUTURE');qualifyBundle(plan.evidence_bundle_gzip_base64);return plan;
}

export async function assertSolgaleoCosmosQualificationDatabaseV1(c){
 assert.ok(['127.0.0.1','localhost','::1','/tmp'].includes(c.connectionParameters?.host),'SOLGALEO_LOOPBACK_REQUIRED');
 const state=(await rows(c,"select current_database()name,(select count(*)::int from public.card_prints)parents,(select count(*)::int from public.sets)sets,(select count(*)::int from public.card_print_traits)traits"))[0];assert.equal(state.name,SOLGALEO_COSMOS_QUALIFICATION_DATABASE_V1);assert.ok(state.parents>=40000&&state.sets>=150&&state.traits>=5000);return state;
}

async function idle(c){assert.ok(c.connection&&typeof c.connection.once==='function','SOLGALEO_REAL_PG_PROTOCOL_REQUIRED');let status;const ready=r=>{status=r.status;};c.connection.once('readyForQuery',ready);try{await c.query('select 1');}finally{c.connection.removeListener('readyForQuery',ready);}assert.equal(status,'I','SOLGALEO_IDLE_CONNECTION_REQUIRED');}

async function prove(c,scope,inserts){
 const proof=await assertM6aTransactionPreservationV2(c,scope.native,{inserts});const after=await readSolgaleoCosmosNativeScopeV1(c);same(after.sequences,scope.sequences,'SOLGALEO_USER_SEQUENCE_CHANGED');assert.equal(after.counters.length,scope.counters.length);
 for(const row of after.counters){const old=scope.counters.find(x=>x.oid===row.oid);assert.ok(old);for(const [key,expected]of [['inserts',row.schema==='public'?(inserts[row.name]??0):0],['updates',0],['deletes',0]])assert.equal(BigInt(row[key])-BigInt(old[key]),BigInt(expected),'SOLGALEO_UNEXPECTED_MUTATION:'+row.schema+'.'+row.name+':'+key);}
 return {...proof,all_schema_relations:after.counters.length,all_user_sequences:after.sequences.length};
}

export async function readSolgaleoCosmosExecutionOutcomeV1(c,plan){
 assertSolgaleoCosmosExecutionPlanV1(plan,{timely:false});await idle(c);await assertSolgaleoCosmosQualificationDatabaseV1(c);await c.query('begin isolation level repeatable read read only');try{await c.query("set local timezone='UTC'");await readInsertSchema(c);const frame=await readFrame(c),phase=classify(frame);assertRetained(plan.before_frame,frame);const native=await readSolgaleoCosmosNativeScopeV1(c);same(native.native.objects,plan.native_scope.native.objects,'SOLGALEO_RECONCILED_STRUCTURE_CHANGED');same(native.sequences,plan.native_scope.sequences,'SOLGALEO_RECONCILED_SEQUENCE_CHANGED');const conservation=await readSolgaleoCosmosConservationFrameV3(c,{sourceCommitSha:plan.source_commit_sha});assertSolgaleoCosmosConservationUnchangedV3(plan.conservation_frame,conservation);await c.query('rollback');return {state:phase,frame_sha256:hash(frame),conservation_fingerprint:conservation.fingerprint,read_only:true,plan_fingerprint:plan.fingerprint};}catch(e){await c.query('rollback').catch(()=>{});throw e;}
}

async function insert(c,table,row){assert.ok(['raw_imports','card_printings','card_printing_truth_reviews'].includes(table));const fields=Object.keys(row).map(qi).join(',');const r=await c.query(`insert into public.${qi(table)}(${fields}) select ${fields} from jsonb_populate_record(null::public.${qi(table)},$1::jsonb)`,[JSON.stringify(row)]);assert.equal(r.rowCount,1);}

export async function qualifySolgaleoCosmosExecutionV1({client:c,independentClient:audit,plan,authority,mode,receiptWriter}){
 assert.ok(['preflight','rollback','apply'].includes(mode));assertSolgaleoCosmosExecutionPlanV1(plan);await idle(c);await assertSolgaleoCosmosQualificationDatabaseV1(c);assert.equal(authority?.qualification_database,SOLGALEO_COSMOS_QUALIFICATION_DATABASE_V1);
 const write=mode!=='preflight';if(write){assertM6aCommitReceiptWriterV2(receiptWriter);assert.ok(audit&&audit!==c,'SOLGALEO_INDEPENDENT_CLIENT_REQUIRED');await idle(audit);await assertSolgaleoCosmosQualificationDatabaseV1(audit);assert.notEqual((await rows(c,'select pg_backend_pid()id'))[0].id,(await rows(audit,'select pg_backend_pid()id'))[0].id);}
 const stageKey=SOLGALEO_COSMOS_STAGES_V1[mode==='apply'?2:mode==='rollback'?1:0],proof={version:SOLGALEO_COSMOS_EXECUTION_V1,mode,qualification_only:true,plan_fingerprint:plan.fingerprint,writes:{},committed:false,commit_attempted:false,commit_uncertain:false,automatic_retry_allowed:false};let begun=false;const locks=[];
 try{
  if(write)for(const key of ['grookai:tcgcsv:current:v1','tcgplayer_market_publication_v1']){assert.equal((await rows(c,'select pg_try_advisory_lock(hashtext($1))acquired',[key]))[0].acquired,true,'SOLGALEO_COMPETING_WRITER');locks.push(key);}
  await c.query('begin isolation level serializable'+(write?'':' read only'));begun=true;await c.query("set local timezone='UTC'");await c.query("set local lock_timeout='5s'");await c.query("set local statement_timeout='60s'");
  if(write){await c.query('lock table public.raw_imports,public.card_printings,public.card_printing_truth_reviews in share row exclusive mode');await c.query('select id from public.card_prints where set_id=$1 order by id for share',[plan.before_frame.sets[0].id]);}
  proof.authority=await readSolgaleoCosmosCommandV1(c,plan,authority,{stageKey,lock:write});await readInsertSchema(c);const before=await readFrame(c);proof.before=classify(before);assertRetained(plan.before_frame,before);if(proof.before==='before')same(before,plan.before_frame,'SOLGALEO_APPROVED_BEFORE_FRAME_CHANGED');
  const native=await readSolgaleoCosmosNativeScopeV1(c);same(native.native.objects,plan.native_scope.native.objects,'SOLGALEO_APPROVED_STRUCTURE_CHANGED');same(native.sequences,plan.native_scope.sequences,'SOLGALEO_APPROVED_SEQUENCE_CHANGED');
  const conservation=write?await captureSolgaleoCosmosConservationV3(c,{sourceCommitSha:plan.source_commit_sha,approvedFrame:plan.conservation_frame}):null;
  if(!write)assertSolgaleoCosmosConservationUnchangedV3(plan.conservation_frame,await readSolgaleoCosmosConservationFrameV3(c,{sourceCommitSha:plan.source_commit_sha}));
  if(write&&proof.before==='before'){
   await assertWarehouseTransactionContextV1(c,{serializable:true});const candidate=buildPlan();
   await assertExecuteCanonWriteV1({execution_name:'solgaleo_cosmos_execution_v1',payload_snapshot:{plan_fingerprint:plan.fingerprint,expected:plan.expected},contract_assertions:[],write_target:c,audit_target:c,ledger_target:c,transaction_control:'external',actor_type:'founder',actor_id:proof.authority.actor_user_id,source_worker:SOLGALEO_COSMOS_EXECUTION_V1,
    async write(client){for(const [table,row]of [['raw_imports',candidate.audit],['card_printings',candidate.children[0]],['card_printing_truth_reviews',candidate.reviews[0]]]){await insert(client,table,row);proof.writes[table]=1;}},
    proofs:[{contract_name:SOLGALEO_COSMOS_EXECUTION_V1,async run(client){await readInsertSchema(client);const after=await readFrame(client);assert.equal(classify(after),'exact');assertRetained(before,after);proof.native=await proveSolgaleoCosmosConservationV3(client,conservation);return {ok:true};}}]});
  }else proof.native=write?await proveSolgaleoCosmosConservationV3(c,conservation):{...await prove(c,native,{}),json_existing_row_conservation_proven:true,json_global_reference_absence_proven:false,json_global_scan_performed:false,read_only_transaction:true};
  assertSolgaleoCosmosExecutionPlanV1(plan);same(await readSolgaleoCosmosCommandV1(c,plan,authority,{stageKey,lock:write}),proof.authority,'SOLGALEO_AUTHORITY_CHANGED');
  const prices=await rows(c,'select status,market_close from public.get_market_pricing_read_model_v1(null,$1::uuid[])',[[buildPlan().children[0].id]]);same(prices,[{status:'unavailable',market_close:null}],'SOLGALEO_UNAPPROVED_PRICE');
  if(write)proof.native=await proveSolgaleoCosmosConservationV3(c,conservation);
  if(write)await receiptWriter({...proof,phase:'immediately_before_commit_or_rollback'});
  if(mode==='apply'){proof.commit_attempted=true;assert.equal((await c.query('commit')).command,'COMMIT');proof.committed=true;begun=false;}else{assert.equal((await c.query('rollback')).command,'ROLLBACK');begun=false;}
  if(audit){proof.independent_readback=await readSolgaleoCosmosExecutionOutcomeV1(audit,plan);assert.equal(proof.independent_readback.state,mode==='apply'?'exact':proof.before);if(mode==='rollback'){assert.equal(proof.independent_readback.frame_sha256,hash(before));proof.rollback_proven=true;}}
  proof.reconciled=true;proof.finished_at=new Date().toISOString();return proof;
 }catch(e){if(proof.commit_attempted&&!proof.committed){proof.committed=null;proof.commit_uncertain=true;}else if(begun){try{assert.equal((await c.query('rollback')).command,'ROLLBACK');proof.rollback_proven=true;}catch{proof.rollback_uncertain=true;}}e.execution=proof;throw e;}
 finally{for(const key of locks.reverse())await c.query('select pg_advisory_unlock(hashtext($1))',[key]).catch(()=>{});}
}

export async function runSolgaleoCosmosExecutionV1(){throw Error('SOLGALEO_PRODUCTION_GRAPH_AND_SOURCE_NOT_ADMITTED');}

export async function reconcileSolgaleoCosmosExecutionFailureV1(c,plan,error){
 const proof=error.execution;assert.equal(proof?.plan_fingerprint,plan.fingerprint);assert.ok(proof.commit_uncertain||proof.committed===true,'SOLGALEO_COMMIT_ATTEMPT_REQUIRED');const outcome=await readSolgaleoCosmosExecutionOutcomeV1(c,plan);assert.equal(outcome.state,'exact');return {...proof,committed:true,commit_uncertain:false,original_commit_response_lost:proof.commit_uncertain===true,independent_readback:outcome,reconciled:true,reconciled_without_writes:true,automatic_retry_allowed:false,finished_at:new Date().toISOString()};
}

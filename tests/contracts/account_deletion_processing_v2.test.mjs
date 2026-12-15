import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { deletionPlanningDatabaseConfigV2 } from '../../backend/account_deletion/account_deletion_planning_tls_v2.mjs';
import { storageAttributionV2, referenceDispositionV2, processingDecisionV2, digest, PROCESSING_PLAN_VERSION } from '../../backend/account_deletion/account_deletion_processing_policy_v2.mjs';
import { createDeletionPlanningWorkerV2, REFERENCE_CATALOG_SQL, quotePlanningIdentifier } from '../../backend/account_deletion/account_deletion_processing_plan_v2.mjs';
import { createDeletionReviewProcessorV2 } from '../../backend/account_deletion/account_deletion_processing_v2.mjs';
import { createDeletionProcessingStoreV2, REVIEW_CAS_SQL } from '../../backend/account_deletion/account_deletion_processing_store_v2.mjs';
import { requestIdForSubject, requestRow } from '../../backend/account_deletion/account_deletion_request_v1.mjs';
const subject='60d3a575-0027-46bc-b42c-ea1d553a21a3', other='70d3a575-0027-46bc-b42c-ea1d553a21a3';
const id=await requestIdForSubject(subject), at='2026-12-14T00:00:00.000Z';
const ref=(extra={})=>({schema_name:'public',table_name:'public_profiles',column_name:'user_id',constraint_name:'profile_user_fk',foreign_column:'id',key_columns:1,delete_action:'CASCADE',nullable:false,...extra});
function fakeClient(overrides={}) {
  const calls=[];let ended=false;
  const host='db.ycdxbpibncqcchqiihfz.supabase.co';
  return {calls,get ended(){return ended;},connectionParameters:{host,port:5432,database:'postgres',user:'postgres'},connection:{stream:{encrypted:true,authorized:true,servername:host}},async end(){ended=true;},
    async query(input){const text=typeof input==='string'?input:input.text;calls.push(input);
      if(overrides.query){const result=await overrides.query(text,input);if(result!==undefined)return result;}
      if(text.includes('current_database()'))return{rows:[{database:'postgres',role:'postgres',startup_read_only:'on',read_only:'on'}]};
      if(text.includes('from public.card_prints)'))return{rows:[{cards:'174004',sets:'3422',traits:'47409'}]};
      if(text.includes('supabase_migrations.schema_migrations'))return{rows:[{version:'20260101000000'},{version:'20260102000000'}]};
      if(text.includes('from auth.users where'))return{rows:[{soft_deleted:false}]};
      if(text===REFERENCE_CATALOG_SQL)return{rows:[ref(),ref({schema_name:'auth',table_name:'sessions',constraint_name:'session_fk'})]};
      if(text.includes('to_jsonb(o)'))return{rows:[]};
      if(text.includes('as row_count'))return{rows:[{row_count:'0'}]};
      if(text.startsWith('begin ')||text==='rollback')return{rows:[]};
      throw Error('unexpected_fixture_query');
    }};
}
async function makePlan(client=fakeClient(),clock){return createDeletionPlanningWorkerV2({openReadOnlyClient:async()=>client,clock}).plan({subjectId:subject,requestId:id});}
test('canonical TLS config pins CA and hostname and read-only startup',()=>{
  const c=deletionPlanningDatabaseConfigV2('postgresql://postgres:synthetic%3Apassword@db.ycdxbpibncqcchqiihfz.supabase.co/postgres?sslmode=require');
  assert.equal(c.ssl.rejectUnauthorized,true);assert.equal(c.ssl.servername,c.host);assert.match(c.options,/default_transaction_read_only=on/);
  assert.equal(c.password,'synthetic:password');assert.equal(c.connectionString,undefined);assert.match(c.ssl.ca,/BEGIN CERTIFICATE/);
});
for(const [label,url]of Object.entries({wrongHost:'postgresql://postgres:x@db.example.test/postgres',wrongUser:'postgresql://someone:x@db.ycdxbpibncqcchqiihfz.supabase.co/postgres',wrongDb:'postgresql://postgres:x@db.ycdxbpibncqcchqiihfz.supabase.co/other',wrongPort:'postgresql://postgres:x@db.ycdxbpibncqcchqiihfz.supabase.co:6543/postgres',disableTLS:'postgresql://postgres:x@db.ycdxbpibncqcchqiihfz.supabase.co/postgres?sslmode=disable',options:'postgresql://postgres:x@db.ycdxbpibncqcchqiihfz.supabase.co/postgres?options=-c%20role%3Dservice_role',duplicates:'postgresql://postgres:x@db.ycdxbpibncqcchqiihfz.supabase.co/postgres?sslmode=require&sslmode=require'})){
  test('TLS route refuses '+label,()=>assert.throws(()=>deletionPlanningDatabaseConfigV2(url),/rejected/));
}
test('Storage conflict cannot be treated as ownership by a path match',()=>{
  const rows=[{bucket_id:'profile-media',name:'profiles/'+subject+'/a.jpg',owner:other},
    {bucket_id:'vault',name:subject+'/b.jpg',owner:subject,owner_id:other},
    {bucket_id:'profile-media',name:'profiles/'+other+'/c.jpg',owner:subject},
    {bucket_id:'vault',name:subject+'/d.jpg',owner:null},
    {bucket_id:'vault',name:subject+'/e.jpg',owner:subject,owner_id:subject},
    {bucket_id:'vault',name:other+'/f.jpg',owner:other}];
  const result=storageAttributionV2(rows,subject);
  assert.equal(result.length,5);assert.equal(result.filter(x=>x.attribution==='conflicting_owner_review_required').length,3);
  assert.equal(result.filter(x=>x.attribution==='ownerless_object_review_required').length,1);
  assert.equal(result.filter(x=>x.attribution==='verified_owner').length,1);
  assert(!JSON.stringify(result).includes(subject));assert(!JSON.stringify(result).includes('.jpg'));
});
test('Storage inventory is bounded and complete identity changes affect digest',()=>{
  assert.throws(()=>storageAttributionV2(Array(1001).fill({}),subject),/out_of_scope/);
  const object={bucket_id:'vault',name:subject+'/x',owner:subject,id:'fixture'};
  assert.notDeepEqual(storageAttributionV2([object],subject),storageAttributionV2([{...object,id:'different'}],subject));
});
const decision=overrides=>processingDecisionV2({references:[],activeOwnedBinders:0,storage:[],targetExists:true,targetSoftDeleted:false,...overrides});
for(const [label,overrides,expected]of[
  ['owned Binder',{activeOwnedBinders:1},'manual_binder_resolution_required'],
  ['billing',{references:[ref({table_name:'vendor_billing_accounts',column_name:'owner_id',row_count:1})]},'billing_closeout_required'],
  ['seller',{references:[ref({table_name:'ebay_seller_drafts_v1',row_count:1})]},'seller_closeout_required'],
  ['retained warehouse',{references:[ref({table_name:'canon_warehouse_candidates',column_name:'submitted_by_user_id',delete_action:'RESTRICT',row_count:1})]},'soft_delete_and_anonymized_retention_required'],
  ['cost history with CASCADE',{references:[ref({table_name:'vault_copy_cost_requests',row_count:1})]},'dedicated_retention_review_required'],
  ['private Square schema',{references:[ref({schema_name:'grookai_square',table_name:'connections',row_count:1})]},'dedicated_retention_review_required'],
  ['uncertain Storage',{storage:[{attribution:'ownerless_object_review_required'}]},'storage_attribution_review_required'],
  ['absent Auth',{targetExists:false},'independent_lifecycle_review_required'],
  ['soft-deleted Auth',{targetSoftDeleted:true},'independent_lifecycle_review_required'],
  ['profile only',{references:[ref({row_count:1})]},'eligible_for_independent_hard_delete_review'],
])test('review hold: '+label,()=>assert.equal(decision(overrides),expected));
test('nonpublic refs never inherit public automatic-cascade eligibility',()=>assert.equal(referenceDispositionV2(ref({schema_name:'grookai_vendor_pricing'})).processing_policy,'external_workspace_closeout_required'));
test('planning binds target before opening client',async()=>{
  let calls=0;await assert.rejects(createDeletionPlanningWorkerV2({openReadOnlyClient:async()=>{calls++;}}).plan({subjectId:subject,requestId:await requestIdForSubject(other)}),/binding/);assert.equal(calls,0);
});
test('planner covers all schemas, all counts, digest and no mutation',async()=>{
  const c=fakeClient(),p=await makePlan(c);assert.equal(p.version,PROCESSING_PLAN_VERSION);const{plan_sha256,...body}=p;assert.equal(plan_sha256,digest(body));
  assert.equal(p.references.length,2);assert.equal(p.migration_ledger_count,2);assert.equal(p.boundaries.retention_periods_specified,false);assert(c.ended);
  assert(!REFERENCE_CATALOG_SQL.includes("n.nspname='public'"));
  assert(c.calls.every(q=>!/^\s*(update|delete|insert|alter|create|drop|truncate|grant)\b/i.test(q.text??q)));
  assert(c.calls.filter(q=>q.values?.includes(subject)).every(q=>!q.text.includes(subject)));
});
for(const [label,configure,error]of[
  ['unverified TLS',c=>{c.connection.stream.authorized=false;},/verified_TLS/],
  ['different verified TLS target',c=>{c.connectionParameters.host='other.supabase.co';},/canonical_TLS_target/],
  ['read-write startup',c=>{c.query=async()=>({rows:[{database:'postgres',role:'postgres',startup_read_only:'off',read_only:'off'}]});},/startup_read_only/],
  ['immature canonical fixture',c=>{const old=c.query;c.query=async q=>(q.text?.includes('from public.card_prints)')?{rows:[{cards:'2',sets:'1',traits:'0'}]}:old.call(c,q));},/canonical_maturity/],
  ['composite reference',c=>{const old=c.query;c.query=async q=>q.text===REFERENCE_CATALOG_SQL?{rows:[ref({key_columns:2}),ref({schema_name:'auth'})]}:old.call(c,q);},/unsupported_reference/],
  ['foreign column not id',c=>{const old=c.query;c.query=async q=>q.text===REFERENCE_CATALOG_SQL?{rows:[ref({foreign_column:'email'}),ref({schema_name:'auth'})]}:old.call(c,q);},/unsupported_reference/],
  ['storage overflow',c=>{const old=c.query;c.query=async q=>q.text?.includes('to_jsonb(o)')?{rows:Array(1001).fill({object:{}})}:old.call(c,q);},/out_of_scope/],
])test('planner fail closed: '+label,async()=>{const c=fakeClient();configure(c);await assert.rejects(makePlan(c),error);assert(c.ended);});
test('deadline stops planning and releases read-only transaction',async()=>{
  const c=fakeClient();let clock=0;await assert.rejects(makePlan(c,()=>clock+=40000),/deadline/);assert(c.ended);
});
test('identifiers reject interpolation',()=>assert.throws(()=>quotePlanningIdentifier('users;drop table jobs'),/identifier/));
test('uppercase UUID is normalized before Storage prefix matching',async()=>{
  const c=fakeClient();await createDeletionPlanningWorkerV2({openReadOnlyClient:async()=>c}).plan({subjectId:subject.toUpperCase(),requestId:id});
  assert(c.calls.filter(q=>q.values?.length).every(q=>q.values[0]===subject));
});
test('retained canonical metadata replay covers all 176 refs with synthetic counts',async()=>{
  const fixture=JSON.parse(fs.readFileSync(new URL('../fixtures/account_deletion_reference_catalog_v2.json',import.meta.url)));
  const c=fakeClient({query:async text=>text===REFERENCE_CATALOG_SQL?{rows:fixture.references}:undefined});
  const p=await makePlan(c);assert.equal(p.references.length,176);
  assert.equal(p.references.filter(x=>x.schema_name!=='public').length,20);
  assert.equal(p.references.filter(x=>x.schema_name==='grookai_square').length,6);
  assert.equal(c.calls.filter(x=>x.text?.startsWith('select count(*)::text as row_count from "')).length,176);
  assert(p.references.every(x=>x.row_count===0));
});
async function processorFixture(){
  let row=requestRow(id,subject,at),plans=0,writes=0;
  const store={find:async()=>structuredClone(row),compareAndSetReview:async(snapshot,payload)=>{writes++;if(row.status!==snapshot.status||digest(row.payload)!==digest(snapshot.payload))return null;row={...row,status:'account_deletion_review_v1',payload};return structuredClone(row);}};
  const planner={plan:async()=>{plans++;return makePlan();}};
  return {store,planner,get row(){return row;},get plans(){return plans;},get writes(){return writes;},processor:createDeletionReviewProcessorV2({store,planner})};
}
test('default processing only plans and never changes request',async()=>{const f=await processorFixture();const r=await f.processor.processForReview({subjectId:subject,requestId:id});assert.equal(r.status,'read_only_plan');assert.equal(f.writes,0);assert.equal(r.accountDeleted,false);});
test('explicit review handoff preserves subject and confirmation; replay does not run again',async()=>{
  const f=await processorFixture(),args={subjectId:subject,requestId:id,recordReview:true};const r=await f.processor.processForReview(args);
  assert.equal(r.status,'needs_review');assert.equal(r.accountDeleted,false);assert.equal(f.row.payload.subject_id,subject);
  assert.equal(f.row.payload.review_evidence.retention_schedule_qualified,false);
  const repeated=await f.processor.processForReview(args);assert.equal(repeated.status,'existing_request_requires_independent_review');assert.equal(f.plans,1);assert.equal(f.writes,1);
});
test('two review contenders cannot overwrite each other',async()=>{
  const f=await processorFixture();const result=await Promise.all([1,2].map(()=>f.processor.processForReview({subjectId:subject,requestId:id,recordReview:true})));
  assert.equal(result.filter(x=>x.reviewRecorded).length,1);assert.equal(f.row.status,'account_deletion_review_v1');
});
test('lost write acknowledgement is uncertainty, no retry or completion',async()=>{
  const f=await processorFixture();let calls=0;f.store.compareAndSetReview=async()=>{calls++;throw Error('lost_ack');};
  const result=await f.processor.processForReview({subjectId:subject,requestId:id,recordReview:true});assert.equal(result.status,'review_recording_uncertain');assert.equal(calls,1);assert.equal(result.reviewRecorded,false);assert.equal(result.accountDeleted,false);
});
test('commit followed by lost acknowledgement is recovered by independent readback',async()=>{
  const f=await processorFixture(),write=f.store.compareAndSetReview;let calls=0;
  f.store.compareAndSetReview=async(...args)=>{calls++;await write(...args);throw Error('committed_ack_lost');};
  const args={subjectId:subject,requestId:id,recordReview:true};
  assert.equal((await f.processor.processForReview(args)).status,'review_recording_uncertain');
  assert.equal(f.row.status,'account_deletion_review_v1');
  assert.equal((await f.processor.processForReview(args)).status,'existing_request_requires_independent_review');
  assert.equal(calls,1);assert.equal(f.plans,1);
});
test('forged plan cannot be attached to authenticated request',async()=>{
  const f=await processorFixture();f.planner.plan=async()=>({...await makePlan(),request_id:await requestIdForSubject(other)});
  await assert.rejects(f.processor.processForReview({subjectId:subject,requestId:id,recordReview:true}),/binding/);assert.equal(f.writes,0);
});
test('missing or tampered persisted request cannot reach planner',async()=>{
  const f=await processorFixture();f.store.find=async()=>null;await assert.rejects(f.processor.processForReview({subjectId:subject,requestId:id}),/persisted_request/);assert.equal(f.plans,0);
  f.store.find=async()=>({...requestRow(id,other,at)});await assert.rejects(f.processor.processForReview({subjectId:subject,requestId:id}),/record_conflict/);assert.equal(f.plans,0);
});
test('store uses exact atomic snapshot and review-only status',async()=>{
  const calls=[],row=requestRow(id,subject,at),payload={...row.payload,review_evidence:{version:2}};
  const s=createDeletionProcessingStoreV2(async q=>{calls.push(q);return{rows:[]};});await s.compareAndSetReview(row,payload);
  assert.equal(calls[0].text,REVIEW_CAS_SQL);assert.match(REVIEW_CAS_SQL,/payload=\$4::jsonb/);assert.match(REVIEW_CAS_SQL,/attempts=0 and max_attempts=0/);assert.match(REVIEW_CAS_SQL,/created_at=\$5/);
  assert.equal(calls[0].values[3],JSON.stringify(row.payload));assert(!REVIEW_CAS_SQL.includes('account_deletion_completed'));
});

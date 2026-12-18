import test from 'node:test';
import assert from 'node:assert/strict';
import { requestIdForSubject, requestRow, publicRequest } from '../../backend/account_deletion/account_deletion_request_v1.mjs';
import { createDeletionFulfillmentV1, deletionQueueSummaryV1 } from '../../backend/account_deletion/account_deletion_fulfillment_v1.mjs';
import { createDeletionFulfillmentStoreV1, FULFILLMENT_CAS_SQL, OPEN_REQUESTS_SQL } from '../../backend/account_deletion/account_deletion_fulfillment_store_v1.mjs';
import { digest, PROCESSING_PLAN_VERSION } from '../../backend/account_deletion/account_deletion_processing_policy_v2.mjs';
import { targetFingerprint } from '../../backend/account_deletion/account_deletion_policy_v1.mjs';
const subject='fdd00000-0000-4000-8000-000000000001',other='fdd00000-0000-4000-8000-000000000002';
const id=await requestIdForSubject(subject),caseId='fdd00000-0000-4000-8000-000000000003';
const hash='a'.repeat(64),at='2026-12-14T00:00:00.000Z';
const metadata=[{schema_name:'auth',table_name:'sessions',column_name:'user_id',constraint_name:'session_fk',key_columns:1,foreign_column:'id',nullable:false,delete_action:'CASCADE'},
  {schema_name:'public',table_name:'public_profiles',column_name:'user_id',constraint_name:'profile_fk',key_columns:1,foreign_column:'id',nullable:false,delete_action:'CASCADE'}];
function plan(exists=true){
  const p={version:PROCESSING_PLAN_VERSION,request_id:id,target_fingerprint:targetFingerprint(subject),target_exists:exists,target_soft_deleted:false,
    reference_catalog_sha256:digest(metadata),migration_ledger_sha256:hash,references:metadata.map(x=>({...x,row_count:0})),storage:[],active_owned_binders:0,
    boundaries:{read_only:true,destructive_executor_implemented:false,raw_target_or_storage_paths_in_artifact:false}};
  return{...p,plan_sha256:digest(p)};
}
const before=plan(),reviewedCase={version:1,request_id:id,case_id:caseId,mode:'reviewed_hard_delete',plan_sha256:before.plan_sha256,
  account_data_plan_sha256:hash,operator_review_receipt_sha256:hash,retention_decision_sha256:hash};
function readback(){const snapshot=plan(false);return{snapshot,account_data_review:{version:1,request_id:id,case_id:caseId,snapshot_sha256:snapshot.plan_sha256,
  account_data_plan_sha256:hash,account_data_reconciled:true,retained_history_qualified:true,independent_review_receipt_sha256:hash}};}
function fixture(){
  let row={...requestRow(id,subject,at),status:'account_deletion_review_v1'};
  row.payload.review_evidence={version:2,request_id:id,plan_sha256:before.plan_sha256,decision:'eligible_for_independent_hard_delete_review'};
  let reads=0,writes=0;const store={listOpen:async()=>[structuredClone(row)],find:async()=>structuredClone(row),
    compareAndSet:async(snapshot,status,payload)=>{writes++;if(row.status!==snapshot.status||digest(row.payload)!==digest(snapshot.payload))return null;
      row={...row,status,payload};return structuredClone(row);}};
  const options={store,independentReadback:async()=>{reads++;return readback();},clock:()=>at};
  return{store,options,get row(){return row;},get reads(){return reads;},get writes(){return writes;},
    api:createDeletionFulfillmentV1(options),claimArgs:{subjectId:subject,requestId:id,reviewedCase,plan:before},completeArgs:{subjectId:subject,requestId:id,reviewedCase}};
}
test('due queue exposes bounded support summaries without subject or profile data',async()=>{
  const f=fixture(),rows=await f.api.queue();assert.equal(rows[0].dueAt,'2027-01-13T00:00:00.000Z');assert.equal(rows[0].status,'needs_review');
  assert(!JSON.stringify(rows).includes(subject));assert.equal(f.writes,0);
  assert.equal((await deletionQueueSummaryV1(f.row,Date.parse('2027-01-14T00:00:00Z'))).overdue,true);
});
test('reviewed claim is exclusive and records exactly the reviewed case',async()=>{
  const f=fixture(),results=await Promise.allSettled([f.api.claim(f.claimArgs),f.api.claim(f.claimArgs)]);
  assert.equal(results.filter(x=>x.status==='fulfilled'&&x.value.acknowledged).length,1);
  assert(results.every(x=>x.status==='fulfilled'||x.reason.message==='reviewed_request_required'));
  assert.equal(f.row.status,'account_deletion_processing_v1');
  assert.equal(f.row.payload.processing_evidence.reviewed_case_sha256,digest(reviewedCase));
});
test('manual fulfillment completes only after independent readback and clears subject link',async()=>{
  const f=fixture();await f.api.claim(f.claimArgs);const result=await f.api.complete(f.completeArgs);
  assert(result.acknowledged);assert.equal(f.reads,1);assert.equal(f.row.payload.subject_id,null);
  assert.equal(publicRequest(f.row,id,subject).accountDeleted,true);assert.equal(f.row.payload.completion_notice.status,'pending');
  assert.equal((await f.api.queue())[0].action,'send_completion_confirmation');
});
test('confirmation needs actual delivery receipt and does not send messages itself',async()=>{
  const f=fixture();await f.api.claim(f.claimArgs);await f.api.complete(f.completeArgs);
  await assert.rejects(f.api.recordConfirmation({requestId:id,caseId,deliveryReceiptSha256:''}),/delivery_receipt/);
  const result=await f.api.recordConfirmation({requestId:id,caseId,deliveryReceiptSha256:hash});assert(result.acknowledged);
  assert.equal(f.row.payload.completion_notice.status,'sent');assert.equal(f.row.payload.completion_notice.delivery_receipt_sha256,hash);
});
test('no request can finish directly from review',async()=>{
  const f=fixture();await assert.rejects(f.api.complete(f.completeArgs),/owned_processing/);assert.equal(f.reads,0);assert.equal(f.writes,0);
});
test('another subject cannot claim a request before any private store read',async()=>{
  const f=fixture();let calls=0;f.store.find=async()=>{calls++;return f.row;};await assert.rejects(f.api.claim({...f.claimArgs,subjectId:other}),/target_binding/);assert.equal(calls,0);
});
test('unreviewed case, changed plan or missing case evidence cannot claim',async()=>{
  for(const patch of[{operator_review_receipt_sha256:''},{plan_sha256:'b'.repeat(64)},{mode:'soft_deleted_retention'},{account_data_plan_sha256:null}]){
    const f=fixture();await assert.rejects(f.api.claim({...f.claimArgs,reviewedCase:{...reviewedCase,...patch}}));assert.equal(f.writes,0);
  }
});
test('changed case cannot take over processing',async()=>{
  const f=fixture();await f.api.claim(f.claimArgs);await assert.rejects(f.api.complete({...f.completeArgs,reviewedCase:{...reviewedCase,operator_review_receipt_sha256:'b'.repeat(64)}}),/owned_processing/);assert.equal(f.reads,0);
});
for(const [label,change]of[
  ['Auth still exists',r=>r.snapshot.target_exists=true],
  ['Auth is only soft-deleted',r=>r.snapshot.target_soft_deleted=true],
  ['owned Storage remains',r=>r.snapshot.storage=[{object_sha256:hash,attribution:'verified_owner'}]],
  ['direct data reference remains',r=>r.snapshot.references[1].row_count=1],
  ['owned Binder remains',r=>r.snapshot.active_owned_binders=1],
  ['read-only verification missing',r=>r.snapshot.boundaries.read_only=false],
  ['reference inventory is truncated',r=>r.snapshot.references.pop()],
  ['ledger changed',r=>r.snapshot.migration_ledger_sha256='b'.repeat(64)],
  ['account data review incomplete',r=>r.account_data_review.account_data_reconciled=false],
  ['retained history unqualified',r=>r.account_data_review.retained_history_qualified=false],
  ['review receipt missing',r=>r.account_data_review.independent_review_receipt_sha256=''],
  ['independent case mismatch',r=>r.account_data_review.case_id='fdd00000-0000-4000-8000-000000000004'],
])test('completion refuses '+label,async()=>{
  const f=fixture();await f.api.claim(f.claimArgs);const changed=readback();change(changed);
  // Rehash changed snapshots so assertions check semantic safeguards rather than just a stale hash.
  const{plan_sha256,...body}=changed.snapshot;changed.snapshot.plan_sha256=digest(body);changed.account_data_review.snapshot_sha256=changed.snapshot.plan_sha256;
  const api=createDeletionFulfillmentV1({...f.options,independentReadback:async()=>changed});
  await assert.rejects(api.complete(f.completeArgs));assert.equal(f.row.status,'account_deletion_processing_v1');assert.equal(f.writes,1);
});
test('unknown claim acknowledgement is not retried',async()=>{
  const f=fixture();f.store.compareAndSet=async()=>{throw Error('lost_ack');};const result=await f.api.claim(f.claimArgs);
  assert.equal(result.acknowledged,false);assert.equal(result.independentReadbackRequired,true);assert.equal(f.row.status,'account_deletion_review_v1');
});
test('committed completion with lost acknowledgement is independently readable without replay',async()=>{
  const f=fixture();await f.api.claim(f.claimArgs);const real=f.store.compareAndSet;f.store.compareAndSet=async(...args)=>{await real(...args);throw Error('ack_lost_after_commit');};
  const result=await f.api.complete(f.completeArgs);assert.equal(result.acknowledged,false);assert.equal(f.row.payload.subject_id,null);
  assert.equal(publicRequest(await f.store.find(id),id,subject).status,'completed');
  await assert.rejects(f.api.complete(f.completeArgs),/owned_processing/);assert.equal(f.reads,1);
});
test('store keeps exact snapshot guards and refuses unsupported lifecycle jumps',async()=>{
  const calls=[];const store=createDeletionFulfillmentStoreV1(async q=>{calls.push(q);return{rows:[]};});
  await store.listOpen(25);assert.equal(calls[0].text,OPEN_REQUESTS_SQL);assert.deepEqual(calls[0].values,[25]);
  await assert.rejects(store.listOpen(101),/limit/);await assert.rejects(store.listOpen(0),/limit/);
  const f=fixture();await assert.rejects(store.compareAndSet(f.row,'account_deletion_completed_v1',f.row.payload),/transition/);
  await store.compareAndSet(f.row,'account_deletion_processing_v1',f.row.payload);assert.equal(calls[1].text,FULFILLMENT_CAS_SQL);
  assert.match(FULFILLMENT_CAS_SQL,/payload=\$5::jsonb/);assert.match(FULFILLMENT_CAS_SQL,/created_at=\$6/);
});
test('actual pg Date shape preserves request timestamp milliseconds',async()=>{
  const date=new Date('2026-12-14T00:00:00.123Z');
  const store=createDeletionFulfillmentStoreV1(async()=>({rows:[{created_at:date}]}));
  assert.equal((await store.find(id)).created_at,date.toISOString());
});

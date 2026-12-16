import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {M6A_PARENT_REGISTRY_V1 as R,M6A_REFERENCE_SOURCE_V1 as S} from '../../backend/catalog/m6a_parent_admission_v1.mjs';
import {proposeM6aReleaseCompletionV1} from '../../backend/catalog/m6a_release_completion_v1.mjs';
import {freezeM6aReleaseCompletionPlanV1} from '../../backend/catalog/m6a_release_execution_plan_v1.mjs';
import {freezeM6aReleaseCompletionExecutionPlanV1} from '../../backend/catalog/m6a_release_completion_execution_authority_v1.mjs';
import {runM6aReleaseCompletionExecutionV1} from '../../backend/catalog/m6a_release_completion_execution_v1.mjs';
import {assertM6aTransactionPreservationContextV2,createM6aCommitReceiptWriterV2,assertM6aCommitReceiptWriterV2} from '../../backend/catalog/m6a_transaction_preservation_v2.mjs';
const context=JSON.parse(fs.readFileSync(new URL('../fixtures/m6a_release_completion_v1/actual_owned_preservation_context_v3.json',import.meta.url)));
const schema=JSON.parse(fs.readFileSync(new URL('../../docs/catalog/m6a_release_completion_v1/schema525.json',import.meta.url)));
const fixtureNow=Math.max(Date.parse(S.source_run.finished_at),Date.parse('2026-12-15T21:18:00Z'))+60000,realNow=Date.now;
before(()=>{Date.now=()=>fixtureNow;});after(()=>{Date.now=realNow;});
const seal=value=>{const {fingerprint,...body}=value;return{...body,fingerprint:hash(body)};};

test('native preservation capture retains every public object and sequence',()=>{
 assertM6aTransactionPreservationContextV2(context);assert.ok(context.objects.length>=415);assert.equal(context.sequences.length,22);assert.equal(context.statistics_role.tracking,'on');assert.equal(context.statistics_role.can_change_tracking,false);
});
test('a valid hash cannot admit disabled tracking or a role able to disable it',()=>{
 for(const patch of [{tracking:'off'},{rolsuper:true},{can_change_tracking:true}]){const changed=structuredClone(context);Object.assign(changed.statistics_role,patch);assert.throws(()=>assertM6aTransactionPreservationContextV2(seal(changed)));}
});
test('only the exact filesystem receipt closure is accepted and existing evidence is never overwritten',async()=>{
 assert.throws(()=>assertM6aCommitReceiptWriterV2(async()=>{}),/FILESYSTEM_ONLY_PRECOMMIT_RECEIPT_REQUIRED/);
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'m6a-preservation-receipt-')),file=path.join(directory,'apply-before-commit.json');
 try{const writer=createM6aCommitReceiptWriterV2({outDir:directory,mode:'apply'});assertM6aCommitReceiptWriterV2(writer);assert.throws(()=>assertM6aCommitReceiptWriterV2(new Proxy(writer,{})),/FILESYSTEM_ONLY_PRECOMMIT_RECEIPT_REQUIRED/);await writer({native_preservation_verified:true});assert.deepEqual(JSON.parse(fs.readFileSync(file)),{native_preservation_verified:true});await assert.rejects(()=>writer({changed:true}),e=>e.code==='EEXIST');assert.deepEqual(JSON.parse(fs.readFileSync(file)),{native_preservation_verified:true});}finally{if(fs.existsSync(file))fs.unlinkSync(file);fs.rmdirSync(directory);}
});
test('production rejects an arbitrary precommit callback before touching a database',async()=>{
 const proposed=proposeM6aReleaseCompletionV1(),stateBefore={sets:[structuredClone(R.existing_set_before)],raw_imports:[],...Object.fromEntries(Object.keys(proposed.records).map(t=>[t,[]]))};
 const plan=freezeM6aReleaseCompletionExecutionPlanV1(freezeM6aReleaseCompletionPlanV1({schema,stateBefore,preservationContext:context,observedAt:new Date(fixtureNow).toISOString()}),{sourceCommitSha:'3947df0806bbf4861046dcd1a6f2e53c58009980',qualificationOnly:false});
 let databaseCalls=0,callbackCalls=0;
 await assert.rejects(()=>runM6aReleaseCompletionExecutionV1({client:{query(){databaseCalls++;}},plan,mode:'apply',beforeCommit:async()=>{callbackCalls++;}}),/FILESYSTEM_ONLY_PRECOMMIT_RECEIPT_REQUIRED/);
 assert.equal(databaseCalls,0);assert.equal(callbackCalls,0);
});

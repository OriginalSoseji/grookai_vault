import fs from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {buildPlan,readRegistry,classify,assertRetained,PLAN_SHA256} from '../../backend/catalog/solgaleo_cosmos_proposal_v2.mjs';
const root=new URL('../../',import.meta.url),audit='docs/audits/english_master_index_completion_v1/solgaleo_cosmos_positive_fact_20261201/';
const receipt=JSON.parse(fs.readFileSync(new URL(audit+'local-qualification-v2.json',root),'utf8'));
const snapshot=state=>{const pin=receipt.snapshots.find(s=>s.state===state),bytes=gunzipSync(fs.readFileSync(new URL(pin.path,root)));assert.equal(createHash('sha256').update(bytes).digest('hex'),pin.raw_sha256,'retained_fixture_hash_changed');return JSON.parse(bytes);};
const before=snapshot('before'),after=snapshot('after'),plan=buildPlan(),r=readRegistry(),child=frame=>frame.children.find(x=>x.id===plan.children[0].id),review=frame=>frame.reviews.find(x=>x.id===plan.reviews[0].id);
test('retained real local before-state is before, not an execution decision',()=>{assert.equal(classify(before),'before');assert.equal(receipt.production_execution_enabled,false);assert.equal(receipt.owner_decision_encoded,false);assert.equal(receipt.plan_sha256,PLAN_SHA256);});
test('retained real local after-state is exact and preserves all old rows',()=>{assert.equal(classify(after),'exact');assert.equal(assertRetained(before,after).pass,true);assert.equal(after.parents.length,273);assert.equal(after.children.length-before.children.length,1);assert.equal(after.reviews.length-before.reviews.length,1);assert.equal(after.raw.length-before.raw.length,1);});
test('three-row proposal is unchanged by repository-relative file placement',()=>assert.equal(hash(plan),'5d9be02d56a1dd98d35543bd8db05e51ec1db7c94a7e2b3191fac976ed3ecfd4'));
test('native microsecond timestamp formatting does not change an exact row',()=>{const x=structuredClone(after);for(const row of [child(x),review(x),x.raw[0]])for(const key of Object.keys(row))if(key.endsWith('_at')&&row[key]!==null)row[key]=row[key].replace('.505+00:00','.505000+00:00').replace('.505Z','.505000Z');assert.equal(classify(x),'exact');});
for(const [name,change]of[
 ['only evidence inserted',x=>{x.children=x.children.filter(p=>p.id!==plan.children[0].id);x.reviews=x.reviews.filter(p=>p.id!==plan.reviews[0].id);} ],
 ['only child inserted',x=>{x.raw=[];x.reviews=x.reviews.filter(p=>p.id!==plan.reviews[0].id);} ],
 ['only review inserted',x=>{x.raw=[];x.children=x.children.filter(p=>p.id!==plan.children[0].id);} ],
 ['evidence missing',x=>x.raw=[]],
 ['review missing',x=>x.reviews=x.reviews.filter(p=>p.id!==plan.reviews[0].id)],
 ['parent stamp changed',x=>x.parents.find(p=>p.id===r.parent.id).variant_key='gamestop_stamp'],
 ['active identity changed',x=>x.identities.find(i=>i.card_print_id===r.parent.id&&i.is_active).identity_key_hash='0'.repeat(64)],
 ['duplicate active identity',x=>x.identities.push({...x.identities.find(i=>i.card_print_id===r.parent.id&&i.is_active),id:'00000000-0000-4000-a000-000000000001'})],
 ['new parent alias',x=>x.aliases.push({id:'00000000-0000-4000-a000-000000000002',legacy_card_print_id:r.parent.id})],
 ['legacy Reverse removed',x=>x.children=x.children.filter(p=>p.id!==r.retained_reverse.id)],
 ['legacy Reverse adjudicated',x=>x.reviews.push({id:'00000000-0000-4000-a000-000000000003',card_printing_id:r.retained_reverse.id,active:true})],
 ['new review text edited',x=>review(x).reason='changed'],
 ['false human reviewer',x=>review(x).reviewed_by='founder'],
 ['new child image added',x=>child(x).image_url='https://example.invalid/copied.jpg'],
 ['new evidence payload edited',x=>x.raw[0].payload.owner_decision_encoded=true],
 ['new child timestamp changed',x=>child(x).created_at='2026-12-16T17:49:34.506Z'],
 ['finish profile changed',x=>x.children.find(c=>c.finish_key==='holo').finish_key='normal'],
 ['duplicate exact parent finish',x=>{const normal=x.children.filter(c=>c.finish_key==='normal');normal[0].card_print_id=normal[1].card_print_id;}],
 ['Cosmos omitted from public options',x=>x.options=x.options.filter(p=>p.id!==plan.children[0].id)],
 ['unrelated public option added',x=>x.options.push({id:'00000000-0000-4000-a000-000000000004',finish_key:'normal'})]
])test('reader refuses '+name,()=>{const x=structuredClone(after);change(x);assert.throws(()=>classify(x));});
for(const [name,change]of[
 ['old child image',x=>x.children.find(p=>p.id===r.retained_reverse.id).image_note='changed'],
 ['old review reason',x=>x.reviews.find(p=>p.id!==plan.reviews[0].id).reason='changed'],
 ['unrelated parent metadata',x=>x.parents.find(p=>p.id!==r.parent.id).ai_metadata={changed:true}],
 ['existing provider links',x=>x.parent_mappings.push({id:'00000000-0000-4000-a000-000000000005'})],
 ['existing printing links',x=>x.printing_mappings.push({id:'00000000-0000-4000-a000-000000000006'})],
 ['existing identity row',x=>x.identities[0].identity_key_version='changed'],
 ['existing public option',x=>x.options.find(p=>p.id===r.retained_reverse.id).finish_key='normal']
])test('retained-row comparison refuses changed '+name,()=>{const x=structuredClone(after);change(x);assert.throws(()=>assertRetained(before,x),/retained/);});

import fs from 'node:fs';import test from 'node:test';import assert from 'node:assert/strict';
import {hash,freezeFrame,assertUnchangedBefore,validatePublicBaseline} from '../../backend/catalog/solgaleo_cosmos_graph_guard_v1.mjs';
const read=f=>JSON.parse(fs.readFileSync(new URL(f,import.meta.url),'utf8'));
const g=read('../fixtures/solgaleo_cosmos_graph_guard_v1/graph-security-baseline.json'),pins=read('../fixtures/solgaleo_cosmos_graph_guard_v1/reviewed-input-pins.json'),http=read('../fixtures/solgaleo_cosmos_graph_guard_v1/public-http-baseline.json'),frame=read('../fixtures/solgaleo_cosmos_graph_guard_v1/before-frame.json');
const clone=structuredClone;
test('actual graph, five native set hashes, effective privileges and public GET baseline pass',()=>assert.equal(assertUnchangedBefore(frame,g,pins,http).pass,true));
test('a later observation time is evidence metadata, never execution approval',()=>{const x=clone(g);x.at=new Date().toISOString();assert.equal(assertUnchangedBefore(frame,x,pins,http).pass,true);assert.equal(frame.production_execution_ready,false);assert.equal(frame.production_writer_conservation_qualified,false);});
for(const [name,mutate]of[
 ['source head',x=>x.source_commit='0'.repeat(40)],
 ['parent set',x=>x.parent.set_id='00000000-0000-4000-a000-000000000001'],
 ['printed number',x=>x.parent.number_plain='143'],
 ['stamp identity',x=>x.parent.variant_key='gamestop_stamp'],
 ['Reverse removal',x=>x.children=[]],
 ['extra finish child',x=>x.children.push({...x.children[0],id:x.target.cosmos,finish_key:'cosmos'})],
 ['set count',x=>x.counts.children++],
 ['finish profile',x=>x.profiles[0].rows++],
 ['INSERT trigger',x=>x.insert_schema.triggers.push({...x.insert_schema.triggers[0],name:'unreviewed_insert'})],
 ['rewrite rule',x=>x.insert_schema.rules.push({definition:'unreviewed'})],
 ['default expression',x=>x.insert_schema.columns[0].column_default='unreviewed_function()'],
 ['index expression',x=>x.insert_schema.indexes[0].indexdef+=' unreviewed'],
 ['direct client insert',x=>x.effective_privileges[0].can_insert=true],
 ['column grant',x=>x.insert_schema.column_security[0].acl='{anon=a/postgres}'],
 ['row security disabled',x=>x.insert_schema.table_security[0].rls=false],
 ['policy widened',x=>x.insert_schema.policies[0].with_check='true'],
 ['client login',x=>x.role_capabilities[0].rolcanlogin=true],
 ['client schema CREATE',x=>x.role_capabilities[0].public_create=true],
 ['public function body',x=>x.public_functions[0].definition+=' -- changed'],
 ['public function volatility',x=>x.public_functions[0].volatility='v'],
 ['missing FK',x=>x.foreign_keys.pop()],
 ['composite FK',x=>x.foreign_keys[0].key_count=2],
 ['missing relation footprint',x=>x.foreign_footprints.pop()],
 ['duplicate relation proof',x=>x.foreign_footprints.push(clone(x.foreign_footprints[0]))],
 ['MD5 footprint',x=>x.foreign_footprints[0].sha256='0'.repeat(32)],
 ['referenced-row change',x=>x.foreign_footprints[0].sha256='1'.repeat(64)],
 ['new referenced row',x=>x.foreign_footprints[0].rows++],
 ['stored JSON column added',x=>x.json_inventory.push({...x.json_inventory[0],column_name:'new_column'})],
 ['whole-set row edit',x=>x.whole_set_native_sha256[0].sha256='2'.repeat(64)],
 ['missing whole-set digest',x=>x.whole_set_native_sha256.pop()],
 ['source original bytes',x=>x.source_originals[0].sha256='3'.repeat(64)],
 ['customer row export',x=>x.customer_rows_exported=1]
])test('stops before writes on '+name,()=>{const x=clone(g);mutate(x);assert.throws(()=>assertUnchangedBefore(frame,x,pins,http));});
for(const [name,mutate]of[
 ['missing anonymous role',x=>x.results.shift()],
 ['API failure',x=>x.results[0].status=500],
 ['unexpected Cosmos',x=>x.results[0].options.push({...x.results[0].options[0],finish_key:'cosmos'})],
 ['unconfirmed future acceptance',x=>x.new_cosmos_public_acceptance=true],
 ['decision/write side effect',x=>x.production_writes=1]
])test('rejects public baseline '+name,()=>{const x=clone(http);mutate(x);assert.throws(()=>validatePublicBaseline(x));});
test('rehashing cannot upgrade a frame into execution authority',()=>{const x=clone(frame);x.production_execution_ready=true;const {fingerprint,...body}=x;x.fingerprint=hash(body);assert.throws(()=>assertUnchangedBefore(x,g,pins,http));});
test('a fresh frame is deterministic and preserves the original Reverse',()=>{assert.equal(freezeFrame(g,pins,http).fingerprint,frame.fingerprint);assert.equal(frame.children[0].finish_key,'reverse');assert.equal(frame.json_data_scanned,false);});

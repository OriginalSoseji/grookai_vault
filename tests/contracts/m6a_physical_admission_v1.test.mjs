import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {proposeM6aPhysicalRowsV1,readM6aPhysicalSourceBuffersV1,qualifyM6aPhysicalTransactionV1,M6A_PHYSICAL_MANIFEST_FINGERPRINT_V1} from '../../backend/catalog/m6a_physical_admission_v1.mjs';

test('physical proposal binds176 reviewed holo facts and excludes default Normal',()=>{
 const p=proposeM6aPhysicalRowsV1();assert.equal(p.manifest.fingerprint,M6A_PHYSICAL_MANIFEST_FINGERPRINT_V1);assert.deepEqual(p.expected,{card_printings:176,card_printing_truth_reviews:176,raw_imports:1});assert.ok(p.children.every(c=>c.finish_key==='holo'&&!c.is_provisional));assert.equal(new Set(p.children.map(c=>c.card_print_id)).size,176);assert.equal(new Set(p.children.map(c=>c.id)).size,176);assert.equal(p.manifest.authority.forbidden_facts.filter(f=>f.finish_key==='normal').length,176);
});
test('all ten source artifacts reject actual byte mutation',()=>{
 const original=readM6aPhysicalSourceBuffersV1();assert.equal(original.size,10);for(const [key,bytes]of original){const altered=new Map(original),copy=Buffer.from(bytes);copy[Math.floor(copy.length/2)]^=1;altered.set(key,copy);assert.throws(()=>proposeM6aPhysicalRowsV1({sourceBuffers:altered}),/SOURCE_BYTES_CHANGED/);}
});
test('missing and extra source artifacts cannot be silently accepted',()=>{
 const empty=new Map();assert.throws(()=>proposeM6aPhysicalRowsV1({sourceBuffers:empty}),/SOURCE_SET_CHANGED/);const extra=readM6aPhysicalSourceBuffersV1();extra.set('unbound',Buffer.from('new'));assert.throws(()=>proposeM6aPhysicalRowsV1({sourceBuffers:extra}),/SOURCE_SET_CHANGED/);
});
test('raw audit retains original source bytes and does not grant production execution',()=>{
 const p=proposeM6aPhysicalRowsV1(),original=readM6aPhysicalSourceBuffersV1();assert.equal(p.raw.payload.production_execution_supported,false);for(const source of p.raw.payload.source_artifacts)assert.deepEqual(Buffer.from(source.base64,'base64'),original.get(source.ref));assert.equal(p.reviews.length,176);assert.ok(p.reviews.every(r=>r.active&&r.review_status==='verified'&&r.public_visibility==='visible'&&r.expected_finish_keys.join()==='holo'));
});
function fake(parameters){const connection=new EventEmitter(),queries=[];return {connection,connectionParameters:parameters,queries,query:async sql=>{queries.push(sql);connection.emit('readyForQuery',{status:'I'});return {rows:[]};}};}
test('a remote PostgreSQL target is refused before any write transaction',async()=>{
 const c=fake({host:'ycdxbpibncqcchqiihfz.supabase.co',port:5432,database:'postgres'});await assert.rejects(()=>qualifyM6aPhysicalTransactionV1(c),/LITERAL_LOOPBACK_REQUIRED/);assert.deepEqual(c.queries,['select 1']);
});
test('another loopback database is refused before any write transaction',async()=>{
 const c=fake({host:'127.0.0.1',port:60449,database:'postgres'});await assert.rejects(()=>qualifyM6aPhysicalTransactionV1(c),/OWNED_DATABASE_ONLY/);assert.deepEqual(c.queries,['select 1']);
});

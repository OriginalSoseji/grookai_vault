import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import{createHash}from'node:crypto';import{fileURLToPath}from'node:url';
import{retainedStorage533InventoryV1,retained531InventoryV1,assertWall532ForwardSourceV4}from'../../scripts/lib/storage_live_auth_533_test_continuity_v1.mjs';
import{assert531InventoryV1,assertSquareForwardSourceV4 as original}from'./helpers/consolidation_forward_source_531_v1.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url)),square=JSON.parse(fs.readFileSync(root+'/scripts/schema/square_price_batch_candidate_v4.json')),catalog=JSON.parse(fs.readFileSync(root+'/scripts/schema/best_of_game_discovery_candidate_v17.json'));
const actual533=Object.fromEntries(fs.readdirSync(root+'/supabase/migrations').filter(n=>/^\d+.*\.sql$/.test(n)).sort().map(n=>[n,createHash('sha256').update(fs.readFileSync(root+'/supabase/migrations/'+n)).digest('hex')]));
const actual=retainedStorage533InventoryV1(actual533);
const wall='20261202195500_wall_private_section_read_boundary_v1.sql';
test('exact known532source retains strict531inventory without admitting an operational extra',()=>{assert.throws(()=>assert531InventoryV1(square,actual));const old=retained531InventoryV1(actual);assert.equal(Object.keys(old).length,531);assert.equal(Object.keys(assert531InventoryV1(square,old)).length,530);assert.equal(Object.keys(actual).length,532);});
test('historical source assertions run unchanged against an exact owned source view',()=>{assert.throws(()=>original(root,{...catalog.history,...catalog.candidates}));const result=assertWall532ForwardSourceV4(root,{...catalog.history,...catalog.candidates});assert.equal(result.baselineMigrations,524);assert.equal(result.targetMigrations,530);assert.equal(Object.keys(actual).length,532);});
for(const[name,change]of[
 ['changed Wall SQL',v=>v[wall]='0'.repeat(64)],['missing Wall SQL',v=>delete v[wall]],['changed historical SQL',v=>v[Object.keys(v)[0]]='0'.repeat(64)],
 ['unknown extra SQL',v=>v['20990101000000_unknown.sql']='0'.repeat(64)],['replaced historical file',v=>{delete v[Object.keys(v)[0]];v['20990101000000_unknown.sql']='0'.repeat(64);}],['renamed Wall SQL',v=>{v['20990101000000_renamed.sql']=v[wall];delete v[wall];}],
])test('retained source view rejects '+name,()=>{const bad={...actual};change(bad);assert.throws(()=>retained531InventoryV1(bad));});

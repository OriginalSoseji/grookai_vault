// Source composition only. Operational schema, ledger and execution gates stay unchanged.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {assertSquareReleaseInventoryV1} from '../../../scripts/schema/verify_square_price_batch_release_v1.mjs';
export const PRICE_FILE='20261126193000_jungle_scoped_price_lineage_recovery_v1.sql';
export const PRICE_SHA='d9a47669b66d38d34df9735e3bb92a4dd86b1115f89d357af1d39ac65e131c81';
export const retainedPriceSqlV1={'20261124010000_market_price_retention_display_v1.sql':'bf85f532b45f88abf181f4e943c82493c440d4d7a034154b4a9f13df6139d03e'};
export function assert531InventoryV1(binding,actual){
 assert.equal(binding.baselineMigrations,524);assert.equal(binding.targetMigrations,530);
 assert.deepEqual(actual,{...binding.history,...binding.candidates,[PRICE_FILE]:PRICE_SHA});
 assert.equal(Object.keys(actual).length,531);
 assert.equal(new Set(Object.keys(actual).map(f=>f.match(/^\d+/)[0])).size,531);
 assert.throws(()=>assertSquareReleaseInventoryV1(binding,actual));
 const square={...actual};delete square[PRICE_FILE];assertSquareReleaseInventoryV1(binding,square);
 return square;
}
export function assertSquareForwardSourceV4(root,canonical523){
 const previous=JSON.parse(fs.readFileSync(root+'/scripts/schema/square_price_batch_candidate_v3.json'));
 const current=JSON.parse(fs.readFileSync(root+'/scripts/schema/square_price_batch_candidate_v4.json'));
 assert.equal(previous.baselineMigrations,523);assert.equal(previous.targetMigrations,529);
 assert.deepEqual(previous.history,canonical523);assert.equal(Object.keys(canonical523).length,523);
 assert.equal(current.sourceBase,'086cf59776b315f57a36f726ea69d9ef46720483');assert.equal(current.baselineMigrations,524);assert.equal(current.targetMigrations,530);
 assert.deepEqual(current.history,{...canonical523,...retainedPriceSqlV1});
 assert.deepEqual(current.candidates,previous.candidates);assert.equal(Object.keys(current.candidates).length,6);
 const folder=root+'/supabase/migrations/';
 const actual=Object.fromEntries(fs.readdirSync(folder).filter(f=>/^\d+.*\.sql$/.test(f)).sort().map(f=>[f,createHash('sha256').update(fs.readFileSync(folder+f)).digest('hex')]));
 assert531InventoryV1(current,actual);
 return current;
}

// Test/source evidence only: no runtime fingerprint, plan, authority or gate is rewritten.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {assertSquareMain1050ProducerContinuityV1 as old12} from './square_main1050_producer_continuity_v1.mjs';
import {assertSquareMain1055ProducerContinuityV1 as old34} from './square_main1055_producer_continuity_v1.mjs';
const manifest=JSON.parse(fs.readFileSync(new URL('../../docs/audits/fixtures/consolidation_531_producers_v1.json',import.meta.url)));
const {fingerprint,...body}=manifest;assert.equal(hash(body),fingerprint);
assert.equal(manifest.productionExecutionAuthority,false);
assert.equal(manifest.priceSql.file,'supabase/migrations/20261126193000_jungle_scoped_price_lineage_recovery_v1.sql');
assert.equal(manifest.priceSql.sha256,'d9a47669b66d38d34df9735e3bb92a4dd86b1115f89d357af1d39ac65e131c81');
export function retainedSquareBindingV1(binding,programme){
 assert.ok(['japaneseV1','japaneseV2','japaneseV3','japaneseV4'].includes(programme));
 const expected=manifest.programmes[programme];assert.equal(binding.files.length,expected.fileCount);
 assert.equal(new Set(binding.files.map(x=>x.file)).size,binding.files.length);
 assert.equal(hash(binding.files),binding.fingerprint);assert.equal(binding.fingerprint,expected.fingerprint);
 assert.deepEqual(binding.files.filter(x=>x.file===manifest.priceSql.file),[manifest.priceSql]);
 const files=binding.files.filter(x=>x.file!==manifest.priceSql.file).map(x=>{
  const change=manifest.testOnlyTransformations.find(t=>t.file===x.file);
  if(!change)return x;
  assert.equal(x.sha256,change.afterSha256);return{file:x.file,sha256:change.beforeSha256};
 });
 const retained={files,fingerprint:hash(files)};
 (programme==='japaneseV1'||programme==='japaneseV2'?old12:old34)(retained,programme);
 return retained;
}
export function assertConsolidationProducerContinuityV1(binding,programme){
 const retained=retainedSquareBindingV1(binding,programme);
 const result=(programme==='japaneseV1'||programme==='japaneseV2'?old12:old34)(retained,programme);
 return{...result,additionalFiles:7,currentFiles:binding.files.length,currentFingerprint:binding.fingerprint,productionExecutionAuthority:false,retainedSquareFingerprint:retained.fingerprint};
}

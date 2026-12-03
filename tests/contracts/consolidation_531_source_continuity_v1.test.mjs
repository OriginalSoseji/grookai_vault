import test from 'node:test';
import {retained531BindingForSecurityDependenciesV1 as retained531BindingV1} from '../../scripts/lib/consolidation_security_dependencies_source_continuity_v1.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {assert531InventoryV1,PRICE_FILE,PRICE_SHA} from './helpers/consolidation_forward_source_531_v1.mjs';
import {assertSquareReleaseInventoryV1} from '../../scripts/schema/verify_square_price_batch_release_v1.mjs';
import {validateHistory} from '../../scripts/schema/consolidation_schema_baseline_524_policy_v1.mjs';
import {assertConsolidationProducerContinuityV1 as check,retainedSquareBindingV1} from '../../scripts/lib/consolidation_531_producer_continuity_v1.mjs';
import {priceLinkCodeBindingV1} from '../../backend/pricing/japanese_reviewed_price_links_v1.mjs';
import {priceLinkCodeBindingV2} from '../../backend/pricing/japanese_reviewed_price_links_v2.mjs';
import {priceLinkCodeBindingV3} from '../../backend/pricing/japanese_reviewed_price_links_v3.mjs';
import {priceLinkCodeBindingV4} from '../../backend/pricing/japanese_reviewed_price_links_v4.mjs';
const square=JSON.parse(fs.readFileSync(new URL('../../scripts/schema/square_price_batch_candidate_v4.json',import.meta.url)));
const inventory={...square.history,...square.candidates,[PRICE_FILE]:PRICE_SHA};
test('531 source requires every historical byte, six original Square files and the exact one-function repair',()=>{
 assert.equal(Object.keys(assert531InventoryV1(square,inventory)).length,530);
 assert.throws(()=>assertSquareReleaseInventoryV1(square,inventory));
 assert.throws(()=>validateHistory(inventory,square.history));
 for(const change of [x=>delete x[PRICE_FILE],x=>x[PRICE_FILE]='0'.repeat(64),x=>x[Object.keys(square.history)[0]]='0'.repeat(64),x=>delete x[Object.keys(square.candidates)[0]],x=>x['20990101000000_unreviewed.sql']='0'.repeat(64)]){
  const bad=structuredClone(inventory);change(bad);assert.throws(()=>assert531InventoryV1(square,bad));
 }
});
const programmes=[['japaneseV1',priceLinkCodeBindingV1(),594],['japaneseV2',priceLinkCodeBindingV2(),600],['japaneseV3',priceLinkCodeBindingV3(),605],['japaneseV4',priceLinkCodeBindingV4(),609]].map(([name,current,original])=>[name,retained531BindingV1(current,name),original]);
for(const[name,binding,original]of programmes){
 test(name+' preserves consumed source continuity while retaining a distinct actual runtime fingerprint',()=>{
  const result=check(binding,name),retained=retainedSquareBindingV1(binding,name);
  assert.equal(result.historicalFiles,original);assert.equal(result.additionalFiles,7);assert.equal(result.currentFiles,original+7);
  assert.equal(result.productionExecutionAuthority,false);assert.equal(hash(binding.files),binding.fingerprint);assert.notEqual(binding.fingerprint,retained.fingerprint);
 });
 for(const[label,change]of [['original',x=>x.files[0].sha256='0'.repeat(64)],['price repair',x=>x.files.find(f=>f.file.endsWith(PRICE_FILE)).sha256='0'.repeat(64)],['duplicate',x=>x.files[1]={...x.files[0]}],['missing',x=>x.files.pop()],['order',x=>{[x.files[0],x.files[1]]=[x.files[1],x.files[0]];}]]){
  test(name+' rejects changed '+label+' with a recomputed fingerprint',()=>{const bad=structuredClone(binding);change(bad);bad.fingerprint=hash(bad.files);assert.throws(()=>check(bad,name));});
 }
}

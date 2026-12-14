import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {assertConsolidationProducerContinuityV1 as original531} from '../../scripts/lib/consolidation_531_producer_continuity_v1.mjs';
import {retained531BindingForSecurityDependenciesV1 as retained531BindingV1,assertSecurityDependenciesProducerContinuityV1 as check} from '../../scripts/lib/consolidation_security_dependencies_source_continuity_v2.mjs';
import {priceLinkCodeBindingV1} from '../../backend/pricing/japanese_reviewed_price_links_v1.mjs';
import {priceLinkCodeBindingV2} from '../../backend/pricing/japanese_reviewed_price_links_v2.mjs';
import {priceLinkCodeBindingV3} from '../../backend/pricing/japanese_reviewed_price_links_v3.mjs';
import {priceLinkCodeBindingV4} from '../../backend/pricing/japanese_reviewed_price_links_v4.mjs';
const programmes=[['japaneseV1',priceLinkCodeBindingV1],['japaneseV2',priceLinkCodeBindingV2],['japaneseV3',priceLinkCodeBindingV3],['japaneseV4',priceLinkCodeBindingV4]];
for(const[name,build]of programmes){
 const current=build();
 test(name+' retains the original531 rejection and all consumed source evidence',()=>{
  assert.throws(()=>original531(current,name));const old=retained531BindingV1(current,name),before=original531(old,name),after=check(current,name);
  assert.equal(after.currentFiles,before.currentFiles+1);assert.equal(after.additionalFiles,8);assert.equal(after.currentFingerprint,current.fingerprint);assert.equal(after.retained531Fingerprint,old.fingerprint);
  assert.notEqual(current.fingerprint,old.fingerprint);assert.equal(after.productionExecutionAuthority,false);assert.equal(after.consumedAuthorityRenewed,false);
 });
 for(const[label,change]of[
  ['changed historical byte',x=>x.files[0].sha256='0'.repeat(64)],
  ['changed Wall SQL',x=>x.files.find(v=>v.file.endsWith('20261202195500_wall_private_section_read_boundary_v1.sql')).sha256='0'.repeat(64)],
  ['missing Wall SQL',x=>{x.files=x.files.filter(v=>!v.file.endsWith('20261202195500_wall_private_section_read_boundary_v1.sql'));}],
  ['unknown additional SQL',x=>x.files.push({file:'supabase/migrations/20990101000000_unknown.sql',sha256:'0'.repeat(64)})],
  ['duplicate source path',x=>x.files[1]={...x.files[0]}],
  ['source order mutation',x=>{[x.files[0],x.files[1]]=[x.files[1],x.files[0]];}],
  ['changed price repair',x=>x.files.find(v=>v.file.endsWith('20261126193000_jungle_scoped_price_lineage_recovery_v1.sql')).sha256='0'.repeat(64)],
 ])test(name+' rejects '+label+' even with a recomputed actual fingerprint',()=>{const bad=structuredClone(current);change(bad);bad.fingerprint=hash(bad.files);assert.throws(()=>check(bad,name));});
}
test('Wall532scope is local-only and cannot become a production execution receipt',()=>{
 const f=JSON.parse(fs.readFileSync(new URL('../../docs/audits/fixtures/wall_private_section_532_producers_v1.json',import.meta.url)));assert.equal(f.productionExecutionAuthority,false);assert.equal(f.localOwnerAuthorizationSha256,'8ce8d52bbe2265a0dfeb73fe840cf64dc4149296dad2962560f7d89f308a3dbd');assert.equal(f.wallSql.sha256,'6f0055a88d99e7fdc599b26d48a6f4afc374f8a874312496902455859de4ff90');
});

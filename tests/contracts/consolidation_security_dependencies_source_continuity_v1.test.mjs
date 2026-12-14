import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {retainedSecurityDependenciesBindingV1 as retain} from '../../scripts/lib/consolidation_security_dependencies_source_continuity_v2.mjs';
import {assertWall532ProducerContinuityV1 as oldWall} from '../../scripts/lib/wall_private_section_532_source_continuity_v1.mjs';
import {priceLinkCodeBindingV1} from '../../backend/pricing/japanese_reviewed_price_links_v1.mjs';
import {priceLinkCodeBindingV2} from '../../backend/pricing/japanese_reviewed_price_links_v2.mjs';
import {priceLinkCodeBindingV3} from '../../backend/pricing/japanese_reviewed_price_links_v3.mjs';
import {priceLinkCodeBindingV4} from '../../backend/pricing/japanese_reviewed_price_links_v4.mjs';
import {repairCodeBindingV1} from '../../backend/pricing/regular_product_mapping_correction_v1.mjs';
const manifest=JSON.parse(fs.readFileSync(new URL('../../docs/audits/fixtures/consolidation_security_dependencies_producers_v1.json',import.meta.url)));
const programmes={japaneseV1:priceLinkCodeBindingV1,japaneseV2:priceLinkCodeBindingV2,japaneseV3:priceLinkCodeBindingV3,japaneseV4:priceLinkCodeBindingV4,regularV1:repairCodeBindingV1};
for(const[name,build]of Object.entries(programmes)){
 const current=build();
 test(name+' retains exact historical evidence without rewriting actual runtime identity',()=>{const saved=structuredClone(current),view=retain(current,name);assert.deepEqual(current,saved);assert.deepEqual(view.files,manifest.profiles[name].before.files);assert.equal(view.fingerprint,manifest.profiles[name].before.fingerprint);assert.equal(view.actualRuntimeFingerprint,current.fingerprint);assert.notEqual(view.fingerprint,current.fingerprint);assert.equal(view.sourceViewOnly,true);assert.equal(view.productionExecutionAuthority,false);assert.equal(view.consumedAuthorityRenewed,false);});
 test(name+' old guard still rejects the changed actual source',()=>{if(name.startsWith('japanese'))assert.throws(()=>oldWall(current,name));else assert.throws(()=>assert.equal(hash(current.files.filter(x=>!['supabase/migrations/20261126193000_jungle_scoped_price_lineage_recovery_v1.sql','supabase/migrations/20261202195500_wall_private_section_read_boundary_v1.sql'].includes(x.file))),'db2cd8561f80b8555446caf15fb1bac9497d72fbf913472563a1f2f2e8884ad6'));});
 for(const[label,change]of Object.entries({
  'unreviewed root byte':b=>{b.files.find(x=>x.file==='package-lock.json').sha256='0'.repeat(64);},
  'unreviewed SQL':b=>{b.files.find(x=>x.file.startsWith('supabase/migrations/')).sha256='0'.repeat(64);},
  'protected producer byte':b=>{b.files.find(x=>x.file.startsWith('backend/')).sha256='0'.repeat(64);},
  'missing source':b=>b.files.pop(),
  'duplicate path':b=>{b.files[1]={...b.files[0]};},
  'reordered source':b=>{[b.files[0],b.files[1]]=[b.files[1],b.files[0]];},
  'unknown source':b=>b.files.push({file:'supabase/migrations/20990101000000_unreviewed.sql',sha256:'0'.repeat(64)}),
  'caller path traversal':b=>{b.files[0]={file:'../unreviewed.txt',sha256:'0'.repeat(64)};},
  'extra binding field':b=>{b.productionExecutionAuthority=true;},
 }))test(name+' rejects '+label+' even with a recomputed fingerprint',()=>{const bad=structuredClone(current);change(bad);bad.fingerprint=hash(bad.files);assert.throws(()=>retain(bad,name));});
 test(name+' rejects a forged fingerprint',()=>assert.throws(()=>retain({...current,fingerprint:'0'.repeat(64)},name)));
 test(name+' refuses to present retained source as current runtime',()=>assert.throws(()=>retain(structuredClone(manifest.profiles[name].before),name)));
}
test('scope is owner-bound source evidence without production authority',()=>{assert.equal(manifest.productionExecutionAuthority,false);assert.equal(manifest.consumedAuthorityRenewed,false);assert.equal(manifest.actualRuntimeFingerprintRewritten,false);assert.equal(manifest.localOwnerAuthorizationSha256,'e5517fe8a35ad524b6d3264e47f1de98e964d87f52a4574534e2ce2b3cb637a9');assert.throws(()=>retain(priceLinkCodeBindingV1(),'unreviewed'));});

// Historical test/source evidence only. Never imported by an operator or worker.
// Original gates execute against a complete byte-verified retained source view.
// No runtime binding is replaced and no consumed authority is renewed.
import fs from 'node:fs';import os from 'node:os';import path from 'node:path';
import assert from 'node:assert/strict';import {fileURLToPath,pathToFileURL}from'node:url';import{createHash}from'node:crypto';
import{printingManifestHash as hash}from'../../backend/catalog/printing_completeness_gate_v1.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const manifest=JSON.parse(fs.readFileSync(new URL('../../docs/audits/fixtures/storage_live_auth_533_test_continuity_v1.json',import.meta.url)));
const {fingerprint,...body}=manifest;assert.equal(hash(body),fingerprint);assert.equal(fingerprint,'4fcfd119dd747fea14b310bfbb3154a72c82b3413c1ca7adb35eb610b439b902');
assert.equal(body.productionExecutionAuthority,false);assert.equal(body.consumedAuthorityRenewed,false);assert.equal(body.actualRuntimeFingerprintRewritten,false);assert.equal(body.sourceViewOnly,true);
const sha=b=>createHash('sha256').update(b).digest('hex');
const safe=rel=>{assert.equal(path.posix.normalize(rel),rel);assert.ok(!path.isAbsolute(rel)&&!rel.split('/').includes('..'));return path.join(root,rel);};
for(const f of body.protectedOriginalFiles)assert.equal(sha(fs.readFileSync(safe(f.file))),f.sha256,'protected_original_guard_changed');
export function retainedStorage533InventoryV1(actual){assert.deepEqual(actual,{...body.retained532Inventory,[path.basename(body.migration.file)]:body.migration.sha256},'unreviewed533inventory');assert.equal(Object.keys(actual).length,533);assert.equal(new Set(Object.keys(actual).map(x=>x.match(/^\d+/)?.[0])).size,533);return structuredClone(body.retained532Inventory);}
const actualInventory=Object.fromEntries(fs.readdirSync(path.join(root,'supabase/migrations')).filter(x=>/^\d+.*\.sql$/.test(x)).sort().map(x=>[x,sha(fs.readFileSync(path.join(root,'supabase/migrations',x)))]));
retainedStorage533InventoryV1(actualInventory);
let retainedRoot;
function sourceView(){
 if(retainedRoot)return retainedRoot;
 const view=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-storage533-retained532-'));
 for(const f of body.retainedViewFiles){
  const original=fs.readFileSync(safe(f.file));assert.equal(sha(original),f.currentSha256,'current_source_view_input_changed');
  const bytes=f.retainedBase64?Buffer.from(f.retainedBase64,'base64'):original;assert.equal(sha(bytes),f.sha256,'retained_source_bytes_changed');
  const target=path.join(view,f.file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes,{flag:'wx'});
 }
 fs.writeFileSync(path.join(view,'SOURCE_VIEW_ONLY.json'),JSON.stringify({version:body.version,actualSourceMigrations:533,retainedSourceMigrations:532,productionExecutionAuthority:false,consumedAuthorityRenewed:false,actualRuntimeFingerprintRewritten:false}),{flag:'wx'});
 retainedRoot=view;return view;
}
const view=sourceView();
const security=await import(pathToFileURL(path.join(view,'scripts/lib/consolidation_security_dependencies_source_continuity_v2.mjs')));
const wall=await import(pathToFileURL(path.join(view,'scripts/lib/wall_private_section_532_source_continuity_v1.mjs')));
function projected(binding,name){
 assert.ok(Object.hasOwn(body.profiles,name),'unreviewed_programme');assert.deepEqual(Object.keys(binding).sort(),['files','fingerprint']);
 const expected=body.profiles[name];assert.equal(hash(binding.files),binding.fingerprint,'forged_actual_fingerprint');assert.deepEqual(binding,expected.actual,'unreviewed_actual_source_binding');
 for(const f of expected.actual.files)assert.equal(sha(fs.readFileSync(safe(f.file))),f.sha256,'actual_source_changed');
 // The old checker sees the original, complete, independently verified view.
 return structuredClone(expected.retained532);
}
function evidence(result,binding){return{...result,sourceViewOnly:true,actualRuntimeFingerprint:binding.fingerprint,actualCurrentFiles:binding.files.length,retained532SourceView:true,productionExecutionAuthority:false,consumedAuthorityRenewed:false,actualRuntimeFingerprintRewritten:false};}
export function retainedSecurityDependenciesBindingV1(binding,name){return evidence(security.retainedSecurityDependenciesBindingV1(projected(binding,name),name),binding);}
export function retained531BindingForSecurityDependenciesV1(binding,name){return evidence(security.retained531BindingForSecurityDependenciesV1(projected(binding,name),name),binding);}
export function retainedSquareBindingForSecurityDependenciesV1(binding,name){return security.retainedSquareBindingForSecurityDependenciesV1(projected(binding,name),name);}
export function assertSecurityDependenciesProducerContinuityV1(binding,name){const result=security.assertSecurityDependenciesProducerContinuityV1(projected(binding,name),name);return{...evidence(result,binding),currentFingerprint:binding.fingerprint};}
export function retained531InventoryV1(actual){
 // Existing historical negative cases may supply a retained532 inventory. The
 // physical source was independently proved533 before creating this module.
 const retained=Object.keys(actual).length===533?retainedStorage533InventoryV1(actual):actual;return wall.retained531InventoryV1(retained);
}
export function assertWall532ForwardSourceV4(actualRoot,canonical523){assert.equal(path.resolve(actualRoot),path.resolve(root));retainedStorage533InventoryV1(actualInventory);return wall.assertWall532ForwardSourceV4(view,canonical523);}
export function storage533SourceEvidenceV1(){return{sourceViewOnly:true,actualSourceMigrations:533,retainedSourceMigrations:532,productionExecutionAuthority:false,consumedAuthorityRenewed:false,actualRuntimeFingerprintRewritten:false};}

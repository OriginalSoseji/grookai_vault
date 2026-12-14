// Owner-approved source/test evidence only. No operational executor or authority renewal.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {assertWall532ProducerContinuityV1 as oldWall,retained531BindingV1 as old531,retainedSquareBindingForWall532V1 as oldSquare} from './wall_private_section_532_source_continuity_v1.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const manifest=JSON.parse(fs.readFileSync(new URL('../../docs/audits/fixtures/consolidation_security_dependencies_producers_v1.json',import.meta.url)));
const {fingerprint,...body}=manifest;
assert.equal(hash(body),fingerprint);assert.equal(fingerprint,'5a901d77df191412178b0887a19bc47dbd8701dd2fd08de2374f6be29b88ba8c');
assert.equal(body.scopeReviewSha256,'88f4f4917ebad7505a08e972162c85c7f12035fe985df4797d7067799b589d4c');
assert.equal(body.scopeSha256,'e273d54dd5fe38f789dc94b233a7dc673765ac0f05e6d7f3a01623fe6f75a919');
assert.equal(body.localOwnerAuthorizationSha256,'e5517fe8a35ad524b6d3264e47f1de98e964d87f52a4574534e2ce2b3cb637a9');
assert.equal(body.productionExecutionAuthority,false);assert.equal(body.consumedAuthorityRenewed,false);assert.equal(body.actualRuntimeFingerprintRewritten,false);assert.equal(body.sourceViewOnly,true);
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const row of body.protectedOriginalFiles)assert.equal(sha(path.join(root,row.file)),row.sha256,'original_guard_or_contract_changed');
function profile(name){assert.ok(Object.hasOwn(body.profiles,name),'unreviewed_programme');return body.profiles[name];}
export function retainedSecurityDependenciesBindingV1(binding,name){
 const p=profile(name),actual=structuredClone(binding);
 assert.deepEqual(Object.keys(actual).sort(),['files','fingerprint']);assert.ok(Array.isArray(actual.files));
 assert.equal(new Set(actual.files.map(x=>x.file)).size,actual.files.length,'duplicate_source_path');
 assert.equal(hash(actual.files),actual.fingerprint,'forged_actual_fingerprint');
 assert.equal(actual.fingerprint,p.actualFingerprint,'unreviewed_actual_runtime_fingerprint');assert.deepEqual(actual.files,p.actualFiles);
 // Read only the trusted,manifest-pinned paths; caller paths never select files.
 for(const row of p.actualFiles){assert.equal(path.posix.normalize(row.file),row.file);assert.ok(!path.isAbsolute(row.file)&&!row.file.split('/').includes('..'));assert.equal(sha(path.join(root,row.file)),row.sha256,'actual_source_changed');}
 const files=actual.files.map(row=>{const change=body.reviewedChanges.find(x=>x.file===row.file);if(!change)return row;assert.equal(row.sha256,change.afterSha256);return{file:row.file,sha256:change.beforeSha256};});
 assert.deepEqual(files,p.before.files);assert.equal(hash(files),p.before.fingerprint);
 return{files,fingerprint:p.before.fingerprint,sourceViewOnly:true,actualRuntimeFingerprint:actual.fingerprint,productionExecutionAuthority:false,consumedAuthorityRenewed:false};
}
export function retained531BindingForSecurityDependenciesV1(binding,name){
 const view=retainedSecurityDependenciesBindingV1(binding,name);assert.throws(()=>old531(binding,name));
 return{...old531(view,name),sourceViewOnly:true,actualRuntimeFingerprint:binding.fingerprint,productionExecutionAuthority:false,consumedAuthorityRenewed:false};
}
export function retainedSquareBindingForSecurityDependenciesV1(binding,name){
 const view=retainedSecurityDependenciesBindingV1(binding,name);assert.throws(()=>oldSquare(binding,name));return oldSquare(view,name);
}
export function assertSecurityDependenciesProducerContinuityV1(binding,name){
 const view=retainedSecurityDependenciesBindingV1(binding,name);assert.throws(()=>oldWall(binding,name));const previous=oldWall(view,name);
 return{...previous,currentFingerprint:binding.fingerprint,retained532Fingerprint:view.fingerprint,sourceViewOnly:true,productionExecutionAuthority:false,consumedAuthorityRenewed:false};
}

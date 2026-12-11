// Proposed component source/test evidence only; no owner approval is inferred. No operational executor or authority renewal.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {assertWall532ProducerContinuityV1 as oldWall,retained531BindingV1 as old531,retainedSquareBindingForWall532V1 as oldSquare} from './wall_private_section_532_source_continuity_v1.mjs';
const root=fileURLToPath(new URL('../../',import.meta.url));
const manifest=JSON.parse(fs.readFileSync(new URL('../../docs/audits/fixtures/consolidation_security_dependencies_producers_v2.json',import.meta.url)));
const {fingerprint,...body}=manifest;
assert.equal(hash(body),fingerprint);assert.equal(fingerprint,'1d13daf9c2be3862ffa900f205805950570cfbe8b2620bff31e164383df10041');
assert.equal(body.scopeReviewSha256,'d492bdb00bbb70f76bb416fd7b98898b036f705f53f31d0dc3ffb4a1d3e5bad3');
assert.equal(body.scopeSha256,'3e1ed796e2c776f2929c726a74a647fc11991999b865c8227028b25786597efe');
assert.equal(body.localOwnerAuthorizationSha256,'b12ef812d7831fba1debcd0c445883c2ef9d7133ecf9f384e0ba502438dca288');
assert.equal(body.productionExecutionAuthority,false);assert.equal(body.consumedAuthorityRenewed,false);assert.equal(body.actualRuntimeFingerprintRewritten,false);assert.equal(body.sourceViewOnly,true);
const sha=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
for(const row of body.protectedOriginalFiles)assert.equal(sha(path.join(root,row.file)),row.sha256,'original_guard_or_contract_changed');
for(const row of body.reviewedPackageFiles)assert.equal(sha(path.join(root,row.file)),row.sha256,'unreviewed_dependency_payload');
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

export function assertSecurityDependencyScopeActivatedV2(){assert.equal(body.componentProposalOnly,false,'new actual owner approval and materialization required');return{productionExecutionAuthority:false,consumedAuthorityRenewed:false};}

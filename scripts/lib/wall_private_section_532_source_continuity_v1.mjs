// Source/test evidence only. No consumed plan, production authority or runtime fingerprint is rewritten.
import fs from 'node:fs';
import os from 'node:os';import path from 'node:path';import {createHash} from 'node:crypto';
import {assert531InventoryV1,assertSquareForwardSourceV4 as originalForward531} from '../../tests/contracts/helpers/consolidation_forward_source_531_v1.mjs';
import assert from 'node:assert/strict';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {assertConsolidationProducerContinuityV1 as original531,retainedSquareBindingV1 as originalSquareRetainer} from './consolidation_531_producer_continuity_v1.mjs';
const manifest=JSON.parse(fs.readFileSync(new URL('../../docs/audits/fixtures/wall_private_section_532_producers_v1.json',import.meta.url)));
const {fingerprint,...body}=manifest;assert.equal(hash(body),fingerprint);
assert.equal(manifest.version,'WALL_PRIVATE_SECTION_532_SOURCE_CONTINUITY_V1');
assert.equal(manifest.productionExecutionAuthority,false);
assert.equal(manifest.scopeReviewSha256,'8136766facacb1a91e4332effb2b42d1e07f39465a7d098e7c2eadd0399484a7');
assert.equal(manifest.localOwnerAuthorizationSha256,'8ce8d52bbe2265a0dfeb73fe840cf64dc4149296dad2962560f7d89f308a3dbd');
assert.deepEqual(manifest.wallSql,{file:'supabase/migrations/20261202195500_wall_private_section_read_boundary_v1.sql',sha256:'6f0055a88d99e7fdc599b26d48a6f4afc374f8a874312496902455859de4ff90'});
assert.equal(manifest.retained531ManifestFingerprint,'ba9e2092c29d169a9e98ab5f4fa0f8eee2a90704c4955cade05e6aaffbd30f9d');
export function retained531BindingV1(binding,programme){
 assert.ok(['japaneseV1','japaneseV2','japaneseV3','japaneseV4'].includes(programme));
 const expected=manifest.programmes[programme];assert.equal(binding.files.length,expected.fileCount);
 assert.equal(new Set(binding.files.map(x=>x.file)).size,binding.files.length);
 assert.equal(hash(binding.files),binding.fingerprint);assert.equal(binding.fingerprint,expected.fingerprint,'unreviewed_actual_runtime_fingerprint');
 assert.deepEqual(binding.files.filter(x=>x.file===manifest.wallSql.file),[manifest.wallSql]);
 const files=binding.files.filter(x=>x.file!==manifest.wallSql.file).map(x=>{
  const change=manifest.testOnlyTransformations.find(t=>t.file===x.file);
  if(!change)return x;assert.equal(x.sha256,change.afterSha256);return{file:x.file,sha256:change.beforeSha256};
 });
 const retained={files,fingerprint:hash(files)};assert.equal(retained.fingerprint,expected.retained531Fingerprint);
 original531(retained,programme);return retained;
}
export function assertWall532ProducerContinuityV1(binding,programme){
 const retained=retained531BindingV1(binding,programme),before=original531(retained,programme);
 return{...before,additionalFiles:before.additionalFiles+1,currentFiles:binding.files.length,currentFingerprint:binding.fingerprint,retained531Fingerprint:retained.fingerprint,productionExecutionAuthority:false,consumedAuthorityRenewed:false};
}

// A retained source fixture is never an operational schema/ledger admission.
const sourceViews=new Map();
export function retained531InventoryV1(actual){
 assert.equal(Object.keys(actual).length,532);assert.equal(new Set(Object.keys(actual).map(n=>n.match(/^\d+/)?.[0])).size,532);
 assert.equal(hash(manifest.retained531Inventory),'772ac4c21dd53cd8a5c74b37358c7a6be17808dce2bd9d03378379e763df7617');
 assert.deepEqual(actual,{...manifest.retained531Inventory,[path.basename(manifest.wallSql.file)]:manifest.wallSql.sha256});
 const old={...actual};delete old[path.basename(manifest.wallSql.file)];return old;
}
export function retained531SourceViewV1(root){
 root=path.resolve(root);const folder=path.join(root,'supabase/migrations');
 const actual=Object.fromEntries(fs.readdirSync(folder).filter(n=>/^\d+.*\.sql$/.test(n)).sort().map(n=>[n,createHash('sha256').update(fs.readFileSync(path.join(folder,n))).digest('hex')]));
 const old=retained531InventoryV1(actual),square=JSON.parse(fs.readFileSync(path.join(root,'scripts/schema/square_price_batch_candidate_v4.json')));assert531InventoryV1(square,old);
 if(sourceViews.has(root))return sourceViews.get(root);
 const view=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-wall532-retained531-'));fs.mkdirSync(path.join(view,'supabase/migrations'),{recursive:true});fs.mkdirSync(path.join(view,'scripts/schema'),{recursive:true});
 for(const[name,want]of Object.entries(old)){const p=path.join(view,'supabase/migrations',name);fs.copyFileSync(path.join(folder,name),p,fs.constants.COPYFILE_EXCL);assert.equal(createHash('sha256').update(fs.readFileSync(p)).digest('hex'),want);}
 for(const name of['square_price_batch_candidate_v3.json','square_price_batch_candidate_v4.json'])fs.copyFileSync(path.join(root,'scripts/schema',name),path.join(view,'scripts/schema',name),fs.constants.COPYFILE_EXCL);
 fs.writeFileSync(path.join(view,'SOURCE_VIEW_ONLY.json'),JSON.stringify({sourceRoot:root,actualSourceMigrations:532,retainedSourceMigrations:531,exactKnownWall:manifest.wallSql,productionExecutionAuthority:false,actualRuntimeFingerprintRewritten:false}),{flag:'wx'});
 sourceViews.set(root,view);return view;
}
export function assertWall532ForwardSourceV4(root,canonical523){return originalForward531(retained531SourceViewV1(root),canonical523);}
export function retainedSquareBindingForWall532V1(binding,programme){return originalSquareRetainer(retained531BindingV1(binding,programme),programme);}

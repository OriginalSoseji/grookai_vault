import fs from 'node:fs';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
export const M6A_PARENT_ADMISSION_V1='M6A_PARENT_ADMISSION_V1';
export const M6A_PARENT_REGISTRY_FINGERPRINT_V1='72c0cf57b5fcd10732e8439d44a5f58f74866ab20953d8ce24035eea1b5cf704';
const root=new URL('../../docs/catalog/m6a_parent_admission_v1/',import.meta.url),freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
export const M6A_PARENT_REGISTRY_V1=freeze(JSON.parse(gunzipSync(fs.readFileSync(new URL('registry_v2.json.gz',root)))));
const R=M6A_PARENT_REGISTRY_V1,{fingerprint,...body}=R;assert.equal(fingerprint,M6A_PARENT_REGISTRY_FINGERPRINT_V1);assert.equal(hash(body),fingerprint);
assert.equal(R.source_reference_file,'reference_source_v2.json.gz');assert.equal(R.source_reference_sha256,'0115744ea3871a099e6201c650493ea6562eda6b0e9eaa06de27c2af8fc8f68b');
const sourceBytes=fs.readFileSync(new URL(R.source_reference_file,root));assert.equal(createHash('sha256').update(sourceBytes).digest('hex'),R.source_reference_sha256);
export const M6A_REFERENCE_SOURCE_V1=freeze(JSON.parse(gunzipSync(sourceBytes)));
export const M6A_PARENT_AUDIT_ID_V1='-'+BigInt('0x'+hash({version:M6A_PARENT_ADMISSION_V1,registry:R.fingerprint}).slice(0,15));
assert.equal(R.records.card_prints.length,176);assert.equal(R.records.card_print_identity.length,176);assert.equal(R.records.card_print_identity_source_evidence.length,179);assert.equal(R.records.card_print_family_review_queue.length,176);assert.equal(R.product_ids.length,176);
for(const rows of Object.values(R.records))assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
assert.equal(new Set(R.records.card_prints.map(p=>p.gv_id)).size,176);assert.equal(new Set(R.records.card_print_identity.map(i=>i.identity_key_hash)).size,176);
assert.ok(R.records.card_prints.every(p=>p.set_id===R.existing_set_before.id&&p.set_code===R.existing_set_before.code&&p.game_id===R.game_id&&p.image_url===null&&p.image_status==='missing'));
assert.ok(R.records.card_print_identity.every(i=>i.identity_domain==='pokemon_jpn'&&i.identity_key_version==='pokemon_jpn:v1'&&i.identity_payload.card_domain==='unresolved'));
assert.ok(R.records.card_print_family_review_queue.every(r=>r.review_status==='pending'&&!r.family_link_promotion_allowed&&r.family_status==='deferred_card_kind_and_family_review'));
export function readM6aParentSourceBuffersV1(){return new Map(R.captures.map(c=>{const url=new URL(c.file,root);assert.equal(fs.lstatSync(url).isSymbolicLink(),false);return[c.file,fs.readFileSync(url)];}));}
export function assertM6aParentSourceBytesV1(buffers){assert.ok(buffers instanceof Map);assert.equal(buffers.size,R.captures.length,'M6A_EXACT_SOURCE_CAPTURE_SET_REQUIRED');for(const c of R.captures){const b=buffers.get(c.file);assert.ok(Buffer.isBuffer(b),'M6A_SOURCE_CAPTURE_MISSING');assert.equal(b.length,c.bytes,'M6A_SOURCE_CAPTURE_SIZE');assert.equal(createHash('sha256').update(b).digest('hex'),c.sha256,'M6A_SOURCE_CAPTURE_HASH');}return R.fingerprint;}
export function proposeM6aParentAdmissionV1({sourceBuffers=readM6aParentSourceBuffersV1()}={}){assertM6aParentSourceBytesV1(sourceBuffers);return structuredClone({version:M6A_PARENT_ADMISSION_V1,registry_fingerprint:R.fingerprint,project_ref:R.project_ref,existing_set_before:R.existing_set_before,set_metadata_patch:R.set_metadata_patch,records:R.records,expected:R.expected,source_reference:M6A_REFERENCE_SOURCE_V1,production_execution_supported:false,execution_authorized:false,collector_ready:false});}

import test from 'node:test';
import assert from 'node:assert/strict';
import {proposeM6aReleaseCompletionV1 as propose,readM6aReleaseSourceBuffersV1 as source,M6A_RELEASE_SCOPE_FINGERPRINT_V1 as fingerprint} from '../../backend/catalog/m6a_release_completion_v1.mjs';
import {M6A_PARENT_REGISTRY_V1 as parent} from '../../backend/catalog/m6a_parent_admission_v1.mjs';

test('M6a complete outcome links all176 identities, including3 genuinely unquoted RGB cards',()=>{
 const p=propose();assert.equal(p.scope_fingerprint,fingerprint);assert.equal(Object.values(p.expected).reduce((a,b)=>a+b,0),1236);assert.equal(p.records.external_printing_mappings.length,176);
 assert.deepEqual(p.unquoted_identity_products,['717600','717601','717602']);
 for(const m of p.records.external_printing_mappings.filter(m=>m.meta.unquoted_identity_only)){assert.equal(Object.hasOwn(m.meta,'source_subtype'),false);assert.equal(Object.hasOwn(m.meta,'source_quote_id'),false);}
});
test('kind evidence updates metadata while preserving all native identity dimensions and hashes',()=>{
 const p=propose(),counts={};for(const i of p.records.card_print_identity){const old=parent.records.card_print_identity.find(r=>r.id===i.id);assert.equal(i.identity_key_hash,old.identity_key_hash);assert.equal(i.source_name_raw,old.source_name_raw);assert.equal(i.printed_number,old.printed_number);const k=i.identity_payload.card_domain;counts[k]=(counts[k]??0)+1;assert.equal(i.identity_payload.card_kind_review.raw_import_id,p.raw.id);}assert.deepEqual(counts,{pokemon:163,trainer:5,energy:8});
});
test('parents, GVIDs and pending family rows are retained exactly; images remain missing',()=>{
 const p=propose();assert.deepEqual(p.records.card_prints,parent.records.card_prints);assert.deepEqual(p.records.card_print_family_review_queue,parent.records.card_print_family_review_queue);assert.ok(p.records.card_prints.every(r=>r.image_url===null&&r.representative_image_url===null));
});
test('new physical reviews and links use the single combined raw audit',()=>{
 const p=propose();assert.ok(p.records.card_printings.every(r=>r.finish_key==='holo'&&!r.is_provisional&&r.provenance_ref.includes(p.raw.id)));assert.ok(p.records.card_printing_truth_reviews.every(r=>r.evidence.raw_import_id===p.raw.id&&r.active&&r.review_status==='verified'&&r.public_visibility==='visible'));assert.ok(p.records.external_printing_mappings.every(r=>r.meta.raw_import_id===p.raw.id));
});
test('any changed or missing retained source fails before a write can be proposed',()=>{
 let buffers=source(),key=buffers.keys().next().value,bytes=Buffer.from(buffers.get(key));bytes[0]^=1;buffers.set(key,bytes);assert.throws(()=>propose({sourceBuffers:buffers}),/SOURCE_BYTES_CHANGED/);buffers=source();buffers.delete(key);assert.throws(()=>propose({sourceBuffers:buffers}),/SOURCE_SET_CHANGED/);
});

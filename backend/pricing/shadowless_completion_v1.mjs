import fs from 'node:fs';
import assert from 'node:assert/strict';
import {gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';

export const SHADOWLESS_COMPLETION_V1='SHADOWLESS_COMPLETION_V1';
const freeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
export const SHADOWLESS_COMPLETION_REGISTRY_V1=freeze(JSON.parse(gunzipSync(fs.readFileSync(new URL('../../docs/catalog/shadowless_completion_v1/registry.json.gz',import.meta.url)))));
const R=SHADOWLESS_COMPLETION_REGISTRY_V1,{fingerprint,...body}=R;
assert.equal(fingerprint,'d8c4c3ed3a8e92830783c63aa83da6ce0f8d5a19881b6a88a5b11555353f3029');assert.equal(hash(body),fingerprint);
assert.equal(R.targets.length,100);assert.equal(new Set(R.targets.map(t=>t.product_id)).size,100);
assert.equal(R.targets.filter(t=>t.finish_key==='normal').length,85);assert.equal(R.targets.filter(t=>t.finish_key==='holo').length,15);
assert.ok(R.targets.every(t=>t.printed_number!=='58'&&t.printed_identity_modifier==='print_run:shadowless'&&t.variant_key==='shadowless'));
const byProduct=new Map(R.targets.map(t=>[t.product_id,t]));
const uuid=seed=>{const h=hash({version:SHADOWLESS_COMPLETION_V1,seed});return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};
const number=fields=>{const values=(Array.isArray(fields)?fields:[]).filter(f=>typeof f?.name==='string'&&f.name.trim().toLowerCase()==='number');return values.length===1?values[0].value:null;};
export const shadowlessCompletionProductV1=id=>byProduct.get(Number(id))??null;

export function proposeShadowlessCompletionRowsV1(){
  const identities=R.targets.map(t=>{
    const {status,taxonomy_class,...i}=t.identity_projection;assert.equal(status,'ready');
    return {id:uuid('identity:'+t.parent_id+':'+i.identity_key_hash),card_print_id:t.parent_id,...i,is_active:true};
  });
  const mappings=R.targets.map(t=>({id:'-'+BigInt('0x'+hash({version:SHADOWLESS_COMPLETION_V1,product_id:t.product_id,parent_id:t.parent_id}).slice(0,15)),
    source:'tcgplayer',external_id:String(t.product_id),card_print_id:t.parent_id,active:true,
    meta:{mapping_method:'shadowless_completion_v1',registry_fingerprint:fingerprint,source_category_id:3,source_group_id:1663,
      source_product_id:t.product_id,source_product_name:t.source_name,source_product_number:t.source_number,source_product_hash:t.source_payload_hash,
      approved_identity_id:identities.find(i=>i.card_print_id===t.parent_id).id,approved_identity_hash:t.identity_projection.identity_key_hash,
      approved_printing_id:t.printing_id,approved_finish_key:t.finish_key,approved_source_subtype:t.source_subtype,
      approved_review_id:t.physical_review_id,physical_review_row_sha256:t.physical_review_row_sha256,
      physical_master_index_sha256:t.physical_master_index_sha256,physical_manifest_fingerprint:t.physical_manifest_fingerprint,
      printed_identity_modifier:'print_run:shadowless',pricing_publication_authorized:false}}));
  assert.equal(new Set(identities.map(i=>i.id)).size,100);assert.equal(new Set(mappings.map(m=>m.id)).size,100);
  return {version:SHADOWLESS_COMPLETION_V1,registry_fingerprint:fingerprint,identities,mappings,
    expected:{identity_candidates:100,parent_mapping_candidates:100,new_parents:0,new_printings:0,prices:0},
    production_execution_supported:false,execution_authorized:false};
}

export function assertShadowlessSourcePairV1(product,quote,run,artifact,{now}={}){
  const t=shadowlessCompletionProductV1(product?.product_id);assert.ok(t,'SHADOWLESS_FIXED_PRODUCT_REQUIRED');
  assert.equal(product.category_id,3);assert.equal(product.group_id,1663);assert.equal(product.name,t.source_name);
  assert.equal(product.payload_hash,t.source_payload_hash);assert.equal(hash(product.raw_payload),product.payload_hash,'SHADOWLESS_ORIGINAL_PRODUCT_BYTES_CHANGED');
  assert.equal(number(product.extended_data),t.source_number);assert.deepEqual(product.extended_data,product.raw_payload.extendedData);
  assert.equal(product.source_active,true);assert.equal(product.catalog_metadata_status,'current');assert.equal(product.last_seen_run_id,run.id);
  assert.equal(run.status,'completed');assert.equal(run.sync_mode,'current_full_sync');assert.equal(run.failed_count,0);
  const age=Number(now)-Date.parse(run.finished_at);assert.ok(Number.isFinite(age)&&age>=0&&age<36*3600000,'SHADOWLESS_SOURCE_STALE_OR_FUTURE');
  assert.equal(quote.product_id,t.product_id);assert.equal(quote.category_id,3);assert.equal(quote.group_id,1663);
  assert.equal(quote.subtype_name,t.source_subtype,'SHADOWLESS_OTHER_EDITION_QUOTE_REFUSED');
  assert.equal(quote.currency,'USD');assert.equal(quote.last_seen_run_id,run.id);assert.equal(quote.observed_on,run.observed_on);
  assert.equal(hash(quote.raw_payload),quote.payload_hash,'SHADOWLESS_ORIGINAL_QUOTE_BYTES_CHANGED');
  assert.equal(quote.raw_payload.productId,t.product_id);assert.equal(quote.raw_payload.subTypeName,t.source_subtype);
  assert.equal(typeof quote.market_price,'number');assert.ok(quote.market_price>0);assert.equal(quote.market_price,quote.raw_payload.marketPrice);
  assert.ok(artifact,'SHADOWLESS_ORIGINAL_PRICE_ARTIFACT_REQUIRED');
  assert.equal(artifact.id,quote.source_artifact_id);assert.equal(artifact.sync_run_id,run.id);assert.equal(artifact.category_id,3);
  assert.equal(artifact.group_id,1663);assert.equal(artifact.artifact_kind,'prices');assert.equal(artifact.http_status,200);
  assert.ok(Number(artifact.byte_size)>0);assert.match(artifact.sha256,/^[a-f0-9]{64}$/);return t;
}

export function freezeShadowlessCompletionCandidateV1(state,{observedAt}={}){
  assert.ok(Number.isFinite(Date.parse(observedAt)),'SHADOWLESS_EXPLICIT_OBSERVATION_TIME_REQUIRED');
  assert.ok(state.sanity.parents>=40000&&state.sanity.sets>=150&&state.sanity.traits>=5000,'SHADOWLESS_CANONICAL_MATURITY_REQUIRED');
  const sameRows=(a,b,reason)=>assert.equal(hash([...a].sort((a,b)=>String(a.id).localeCompare(String(b.id)))),hash([...b].sort((a,b)=>String(a.id).localeCompare(String(b.id)))),reason);
  sameRows(state.parents,R.protected_parents,'SHADOWLESS_EXISTING_PARENT_CHANGED');
  sameRows(state.printings,R.protected_printings,'SHADOWLESS_EXISTING_PRINTING_CHANGED');
  sameRows(state.reviews,R.protected_reviews,'SHADOWLESS_PHYSICAL_REVIEW_CHANGED');
  for(const key of ['identities','identity_uuid_collisions','global_identity_hash_matches','mapping_id_collisions','active_source_mappings','active_printing_mappings','identity_aliases'])assert.equal(state[key].length,0,'SHADOWLESS_CURRENT_CONFLICT:'+key);
  assert.equal(state.source_products.length,100);assert.equal(new Set(state.source_products.map(p=>p.product_id)).size,100);
  assert.equal(state.native_parent_projections.length,100);assert.equal(new Set(state.native_parent_projections.map(p=>p.id)).size,100);
  const selected=[];
  for(const product of state.source_products){const t=shadowlessCompletionProductV1(product.product_id);assert.ok(t);
    const quote=state.source_quotes.filter(q=>q.product_id===t.product_id&&q.subtype_name===t.source_subtype);assert.equal(quote.length,1,'SHADOWLESS_EXACT_SOURCE_QUOTE_REQUIRED');
    assertShadowlessSourcePairV1(product,quote[0],state.source_run,state.source_artifacts.find(a=>a.id===quote[0].source_artifact_id),{now:Date.parse(observedAt)});
    const projection=state.native_parent_projections.find(p=>p.id===t.parent_id);assert.ok(projection);assert.deepEqual(projection.projection,t.identity_projection,'SHADOWLESS_NATIVE_IDENTITY_PROJECTION_CHANGED');selected.push(quote[0].id);
  }
  assert.equal(state.public_options.length,100);for(const t of R.targets){const options=state.public_options.filter(p=>p.id===t.printing_id);assert.equal(options.length,1);for(const [k,v]of Object.entries({card_print_id:t.parent_id,printing_gv_id:t.printing_gv_id,finish_key:t.finish_key,finish_is_active:true}))assert.equal(options[0][k],v);}
  assert.ok(Array.isArray(state.prior_provider_mappings)&&Array.isArray(state.prior_printing_mappings),'SHADOWLESS_PRIOR_PROVIDER_FACTS_REQUIRED');
  const candidate={...proposeShadowlessCompletionRowsV1(),observed_at:observedAt,protected_state_sha256:hash({parents:state.parents,printings:state.printings,reviews:state.reviews,prior_provider_mappings:state.prior_provider_mappings,prior_printing_mappings:state.prior_printing_mappings}),source_state_sha256:hash({run:state.source_run,products:state.source_products,quotes:state.source_quotes,artifacts:state.source_artifacts}),selected_quote_ids:selected.sort(),current_product_policy_admission:false,whole_execution_qualification_complete:false};
  return {...candidate,fingerprint:hash(candidate)};
}

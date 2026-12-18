import{evaluateTcgplayerMarketQualificationV3_5}from'./tcgplayer_market_publication_policy_v3_5.mjs';
import{WCD_COMPLETION_REGISTRY_V1 as R,wcdCompletionProductV1,wcdCompletionSourceNumberV1}from'./wcd_completion_v1.mjs';
import{printingManifestHash as hash}from'../catalog/printing_completeness_gate_v1.mjs';
export{TCGPLAYER_MARKET_PUBLICATION_POLICY_V3}from'./tcgplayer_market_publication_policy_v3.mjs';
export const TCGPLAYER_MARKET_PUBLICATION_POLICY_WCD_COMPLETION_V1='TCGPLAYER_MARKET_PUBLICATION_POLICY_WCD_COMPLETION_V1';
const same=(a,b)=>hash(a??null)===hash(b??null);
const identityKeys=['id','card_print_id','identity_domain','set_code_identity','printed_number','normalized_printed_name','source_name_raw','identity_payload','identity_key_version','identity_key_hash','is_active'];
const stale=new Set(['source_freshness_delayed','source_observation_stale','source_suppressed_stale']);
export function resolveWcdCompletionPublicationV1(row){
 const t=wcdCompletionProductV1(row.source_product_id);if(!t||row.wcd_completion_registry_fingerprint!==R.fingerprint)return null;
 if(!same(row.wcd_parent_facts,t.expected_parent)||!same(row.wcd_printing_facts,t.expected_printing)||
  !Array.isArray(row.wcd_identity_facts)||row.wcd_identity_facts.length!==1||
  !same(Object.fromEntries(identityKeys.map(k=>[k,row.wcd_identity_facts[0][k]])),t.expected_identity)||
  !same(row.wcd_truth_reviews,[t.expected_review])||row.wcd_has_identity_alias!==false)return null;
 if(String(row.source_mapping_id)!==String(t.mapping.id)||!same(row.source_mapping_meta,t.mapping.meta)||
  Number(row.source_mapping_count)!==1||Number(row.card_print_mapping_count)!==1||Number(row.card_printing_mapping_count)!==1||Number(row.identity_domain_count)!==1||row.identity_domain!=='pokemon_eng_standard'||
  row.card_print_id!==t.expected_parent.id||row.card_printing_id!==t.expected_printing.id||row.gv_id!==t.expected_parent.gv_id||
  row.printing_gv_id!==t.expected_printing.printing_gv_id||row.finish_key!=='normal'||row.normalized_finish_key!=='normal'||
  ['edition_assignment_id','gym_edition_assignment_id','mtg_printing_mapping_id','cross_tcg_source_mapping_id','cross_tcg_printing_mapping_id'].some(k=>row[k]!=null))return null;
 const p=row.wcd_source_product_facts,q=row.wcd_source_quote_facts,a=row.wcd_source_artifact_facts,r=row.wcd_source_run_facts,g=row.wcd_source_group_facts;
 if(!p||!q||!a||!r||p.product_id!==t.product_id||p.name!==t.source_name||p.category_id!==3||p.group_id!==2282||
  p.payload_hash!==t.source_payload_hash||hash(p.raw_payload)!==p.payload_hash||!Array.isArray(p.raw_payload.extendedData)||!same(p.extended_data,p.raw_payload.extendedData)||p.source_active!==true||p.catalog_metadata_status!=='current'||
  wcdCompletionSourceNumberV1(p.extended_data)!==t.source_number||r.status!=='completed'||r.sync_mode!=='current_full_sync'||r.failed_count!==0||
  p.last_seen_run_id!==r.id||q.last_seen_run_id!==r.id||q.product_id!==t.product_id||q.category_id!==3||q.group_id!==2282||
  q.subtype_name!=='Normal'||q.currency!=='USD'||q.observed_on!==r.observed_on||hash(q.raw_payload)!==q.payload_hash||
  q.raw_payload.productId!==t.product_id||q.raw_payload.subTypeName!=='Normal'||typeof q.raw_payload.marketPrice!=='number'||q.raw_payload.marketPrice<=0||
  q.market_price!==q.raw_payload.marketPrice||row.market_price==null||Number(row.market_price)!==q.market_price||row.source_row_hash!==q.payload_hash||
  row.source_product_id!==q.product_id||row.source_subtype_name!=='Normal'||row.source_observation_id!==q.id||row.source_observed_on!==q.observed_on||
  row.source_sync_run_id!==r.id||Date.parse(row.source_sync_finished_at)!==Date.parse(r.finished_at)||
  row.source_artifact_id!==a.id||q.source_artifact_id!==a.id||a.sync_run_id!==r.id||a.category_id!==3||a.group_id!==2282||a.artifact_kind!=='prices'||
  a.http_status!==200||a.sha256!==row.source_artifact_hash||!Number.isSafeInteger(Number(a.byte_size))||Number(a.byte_size)<=0||
  a.request_url!=='https://tcgcsv.com/tcgplayer/3/2282/prices'||!g||g.group_id!==2282||g.category_id!==3||g.name!=='World Championship Decks'||
  g.source_active!==true||g.catalog_metadata_status!=='current'||g.last_seen_run_id!==r.id||row.category_id!==3||row.group_id!==2282||
  row.source_group_name!==g.name||row.source_product_name!==p.name||!same(row.source_product_extended_data,p.extended_data))return null;
 const assignment=row.wcd_assignment_facts;
 if(!assignment||!row.variant_assignment_id||assignment.id!==row.variant_assignment_id||
  assignment.source_family!=='tcgcsv_market_close'||assignment.source_table!=='tcgcsv_source_price_daily_observations'||assignment.source_row_id!==q.id||
  assignment.card_print_id!==t.expected_parent.id||assignment.card_printing_id!==t.expected_printing.id||
  assignment.normalized_finish_key!=='normal'||assignment.assigned_finish_key!=='normal'||assignment.variant_assignment_status!=='exact_child_finish'||!['MEE_MARKET_CLOSE_VARIANT_ASSIGNMENT_V1','MEE_MARKET_CLOSE_VARIANT_ASSIGNMENT_V1_1'].includes(assignment.variant_assignment_version))return null;
 return{registry_fingerprint:R.fingerprint,product_id:t.product_id,identity_id:t.expected_identity.id,identity_key_hash:t.expected_identity.identity_key_hash,truth_review_id:t.expected_review.id,source_mapping_id:t.mapping.id};
}
export function evaluateTcgplayerMarketQualificationWcdCompletionV1(row={},options={}){
 const reserved=wcdCompletionProductV1(row.source_product_id);if(!reserved&&row.wcd_completion_registry_fingerprint==null)return evaluateTcgplayerMarketQualificationV3_5(row,options);
 const authority=resolveWcdCompletionPublicationV1(row),t=reserved;
 // Only exact facts read from the governed existing parent/child/review can
 // supply the reviewed projection; source rows and provider amounts stay exact.
 const evaluated=authority?{...row,set_id:t.expected_parent.set_id,set_code:t.expected_parent.set_code,canonical_name:t.expected_parent.name,canonical_number:t.expected_parent.number,variant_key:t.expected_parent.variant_key,printing_is_provisional:false,printing_truth_verified:true,reviewed_identity_id:t.expected_identity.id,reviewed_printing_truth_reviews:row.wcd_truth_reviews,
 // The exact active identity and retained Master evidence provide the printed
 // number even for the registered feed rows lacking a Number field. The raw
 // feed is preserved; an unregistered numberless product gains no authority.
 has_printed_number_evidence:true,wcd_master_printed_number_evidence:t.expected_identity.printed_number}:row;
 const prior=evaluateTcgplayerMarketQualificationV3_5(evaluated,{...options,freshnessHours:36,suppressionHours:72});
 const reasons=[...new Set([...prior.reason_codes.filter(r=>!(authority&&r==='special_variant_v1_1')),...(authority?[]:['wcd_completion_committed_identity_mapping_or_source_proof_missing'])])].sort();
 const hard=reasons.filter(r=>!stale.has(r));let decision='quarantine',lane='quarantine';
 if(authority&&hard.length===0){if(prior.freshness_result==='fresh'&&prior.source_integrity_result==='passed'&&prior.finish_result==='exact_child_finish'&&prior.language_result==='english'&&prior.duplicate_product_result==='unique'){decision='publish';lane='current';}else if(prior.freshness_result==='delayed'){decision='delay';lane='freshness_delayed';}else if(prior.freshness_result==='suppressed_stale'){decision='suppress_stale';lane='suppressed_stale';}}
 return{...prior,policy_version:TCGPLAYER_MARKET_PUBLICATION_POLICY_WCD_COMPLETION_V1,decision,eligible:decision==='publish',publication_lane:lane,reason_codes:reasons,evidence:{...prior.evidence,publication_lane:lane,wcd_completion_authority:authority,predecessor_reason_codes:prior.reason_codes,market_price_is_source_field:true,supporting_prices_do_not_set_market_close:true,...(authority?{product_scope_result:'in_scope',product_scope_rule_id:'reviewed_wcd_completion_v1'}:{})}};
}

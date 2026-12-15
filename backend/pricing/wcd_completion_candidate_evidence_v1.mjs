import{WCD_COMPLETION_PRODUCTS_V1,WCD_COMPLETION_REGISTRY_V1 as registry}from'./wcd_completion_v1.mjs';
const ids=WCD_COMPLETION_PRODUCTS_V1.join(',');
// PostgreSQL date uses a calendar day, while pg's native Date conversion adds
// the host time zone. Preserve the exact SQL date before candidate JSON staging.
export function hydrateWcdCompletionCandidateV1(row){
 return row.wcd_completion_registry_fingerprint===registry.fingerprint&&
  typeof row.wcd_source_observed_on==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(row.wcd_source_observed_on)
  ?{...row,source_observed_on:row.wcd_source_observed_on}:row;
}
export const WCD_COMPLETION_CANDIDATE_COLUMNS_V1=`
 case when candidate.source_product_id in (${ids}) then '${registry.fingerprint}' end as wcd_completion_registry_fingerprint,
 candidate.source_observed_on::text as wcd_source_observed_on,
 to_jsonb(wcd_parent) as wcd_parent_facts,
 to_jsonb(wcd_printing) as wcd_printing_facts,
 wcd_identity.identities as wcd_identity_facts,
 wcd_reviews.reviews as wcd_truth_reviews,
 exists(select 1 from public.card_print_identity_aliases alias where alias.canonical_card_print_id=wcd_parent.id or alias.legacy_card_print_id=wcd_parent.id) as wcd_has_identity_alias,
 to_jsonb(wcd_source) as wcd_source_product_facts,
 to_jsonb(wcd_quote) as wcd_source_quote_facts,
 to_jsonb(wcd_artifact) as wcd_source_artifact_facts,
 to_jsonb(wcd_run) as wcd_source_run_facts,
 to_jsonb(wcd_assignment) as wcd_assignment_facts,
 to_jsonb(wcd_group) as wcd_source_group_facts`;
export const WCD_COMPLETION_CANDIDATE_JOINS_V1=`
 left join public.card_prints wcd_parent on wcd_parent.id=candidate.card_print_id and candidate.source_product_id in (${ids})
 left join public.card_printings wcd_printing on wcd_printing.id=candidate.card_printing_id and wcd_printing.card_print_id=wcd_parent.id
 left join lateral(select coalesce(jsonb_agg(to_jsonb(i) order by i.id),'[]'::jsonb) identities from public.card_print_identity i where i.card_print_id=wcd_parent.id and i.is_active) wcd_identity on true
 left join lateral(select coalesce(jsonb_agg(to_jsonb(r) order by r.id),'[]'::jsonb) reviews from public.card_printing_truth_reviews r where r.card_printing_id=wcd_printing.id and r.active) wcd_reviews on true
 left join public.tcgcsv_source_products wcd_source on wcd_source.product_id=candidate.source_product_id and candidate.source_product_id in (${ids})
 left join public.tcgcsv_source_groups wcd_group on wcd_group.group_id=wcd_source.group_id and wcd_group.category_id=3
 left join public.tcgcsv_source_price_daily_observations wcd_quote on wcd_quote.id=candidate.source_observation_id and candidate.source_product_id in (${ids})
 left join public.tcgcsv_source_artifacts wcd_artifact on wcd_artifact.id=wcd_quote.source_artifact_id
 left join public.tcgcsv_source_sync_runs wcd_run on wcd_run.id=wcd_quote.last_seen_run_id
 left join public.market_evidence_variant_assignments wcd_assignment on wcd_assignment.id=candidate.variant_assignment_id and candidate.source_product_id in (${ids})`;

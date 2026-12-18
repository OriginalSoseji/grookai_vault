import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedSolgaleoSourceRecordV1,validateSolgaleoCosmosSourceReviewV1,qualifySolgaleoCosmosOriginalsV1} from '../../scripts/audits/solgaleo_cosmos_source_review_v1.mjs';

test('reviewed metadata alone grants no raw-evidence or canonical authority',()=>{
  const result=validateSolgaleoCosmosSourceReviewV1(reviewedSolgaleoSourceRecordV1());
  assert.equal(result.metadata_valid,true);assert.equal(result.original_bytes_verified,false);assert.equal(result.canonical_execution_ready,false);
});
for(const [label,change,error]of [
  ['Reverse finish cannot inherit Cosmos sources',r=>r.fact.finish_key='reverse',/exact_positive_fact_required/],
  ['base-card evidence cannot remove the exact stamp',r=>r.fact.variant_key='',/exact_positive_fact_required/],
  ['another collector number is rejected',r=>r.fact.card_number='143',/exact_positive_fact_required/],
  ['another printed total is rejected',r=>r.fact.printed_total='271',/exact_positive_fact_required/],
  ['a shared source family is not two independent sources',r=>r.source_claims[1].independence_group=r.source_claims[0].independence_group,/independent_source_families_required/],
  ['a price bucket cannot replace the collector reference',r=>r.source_claims[1].kind='price_bucket',/human_reference_not_price_bucket/],
  ['French photo observations cannot satisfy English evidence',r=>r.review.language_observations[0].language='fr',/english_physical_evidence_required/],
  ['a render cannot be promoted to physical foil proof',r=>r.source_claims[0].physical_foil_inferred_from_render=true,/render_does_not_prove_physical_foil/],
  ['unresolved positive-fact conflicts block qualification',r=>r.review.fact_conflicts.push('different stamp'),/positive_fact_conflicts_must_close/],
  ['a positive fact is not whole-set completion',r=>r.whole_set_completion=true,/no_whole_set_completion/],
  ['source review cannot acquire execution authority',r=>r.canonical_execution_ready=true,/no_execution_authority/],
  ['retained Reverse cannot be silently adjudicated',r=>r.preservation.old_reverse_unadjudicated=false,/retained_reverse_must_remain_unadjudicated/],
])test(label,()=>{const record=reviewedSolgaleoSourceRecordV1();change(record);assert.throws(()=>validateSolgaleoCosmosSourceReviewV1(record),error);});
test('raw-evidence qualification rejects a missing original',()=>assert.throws(()=>qualifySolgaleoCosmosOriginalsV1(reviewedSolgaleoSourceRecordV1(),new Map()),/all_four_originals_required/));
test('raw-evidence qualification rejects substituted original bytes',()=>{
 const record=reviewedSolgaleoSourceRecordV1(),originals=new Map(record.artifacts.map(a=>[a.id,Buffer.alloc(a.bytes)]));
 assert.throws(()=>qualifySolgaleoCosmosOriginalsV1(record,originals),/original_hash_changed/);
});

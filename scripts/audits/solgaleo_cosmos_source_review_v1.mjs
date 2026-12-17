// Audit-only exact positive finish evidence. No database, network, migration or apply route.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const reviewUrl=new URL('../../docs/audits/english_master_index_completion_v1/solgaleo_cosmos_positive_fact_20261201/source-review.json',import.meta.url);
const bytes=fs.readFileSync(reviewUrl),sha=b=>createHash('sha256').update(b).digest('hex');
assert.equal(sha(bytes),'9e6c583c75c4d4d77e3a06ac76632c36bb0cd3f614f7b5bc83ab79583137b92b','reviewed_source_record_changed');
const reviewed=JSON.parse(bytes);
export const SOLGALEO_COSMOS_FACT_V1=Object.freeze({game:'pokemon',language:'en',product_scope:'english_physical_pokemon_tcg',set_code:'sm12',set_name:'Cosmic Eclipse',card_number:'142',printed_total:'236',card_name:'Solgaleo',printed_stamp:'Cosmic Eclipse expansion logo in lower-right artwork',variant_key:'cosmic_eclipse_stamp',finish_key:'cosmos'});
export function reviewedSolgaleoSourceRecordV1(){return structuredClone(reviewed);}

export function validateSolgaleoCosmosSourceReviewV1(record){
  assert.equal(record.version,'SOLGALEO_COSMOS_POSITIVE_SOURCE_REVIEW_V1');
  assert.equal(record.audit_only,true,'audit_only_required');
  assert.equal(record.db_writes,false,'no_database_authority');
  assert.equal(record.canonical_execution_ready,false,'no_execution_authority');
  assert.equal(record.whole_set_completion,false,'no_whole_set_completion');
  assert.deepEqual(record.fact,SOLGALEO_COSMOS_FACT_V1,'exact_positive_fact_required');
  assert.equal(record.source_count,2,'two_counted_sources_required');
  assert.equal(record.source_claims.length,2,'two_counted_sources_required');
  assert.deepEqual(record.source_claims.map(s=>s.source_key).sort(),['pokeguardian_primary_report','pokumon_collector_reference'],'closed_source_pair_required');
  assert.equal(new Set(record.source_claims.map(s=>s.independence_group)).size,2,'independent_source_families_required');
  assert.deepEqual(record.source_claims.map(s=>s.independence_group).sort(),['collector_reference_family','primary_report_20191025'],'reviewed_independence_required');
  assert.equal(record.artifacts.length,4,'four_exact_original_artifacts_required');
  const artifacts=new Map(record.artifacts.map(a=>[a.id,a]));
  assert.equal(artifacts.size,4,'unique_original_artifacts_required');
  for(const source of record.source_claims){
    assert.ok(['human_readable_primary_report','collector_reference'].includes(source.kind),'human_reference_not_price_bucket');
    assert.deepEqual(source.claim,SOLGALEO_COSMOS_FACT_V1,'exact_card_stamp_finish_agreement_required');
    assert.equal(source.physical_foil_inferred_from_render,false,'render_does_not_prove_physical_foil');
    const original=artifacts.get(source.artifact_id),language=artifacts.get(source.language_artifact_id);
    assert.ok(original&&language,'exact_source_and_language_artifacts_required');
    assert.equal(original.url,source.source_url,'source_claim_binding_required');
    const observation=record.review.language_observations.find(r=>r.artifact_id===source.language_artifact_id);
    assert.ok(observation,'actual_language_observation_required');
    assert.equal(observation.language,'en','english_physical_evidence_required');
    assert.equal(observation.sha256,language.sha256,'language_observation_original_binding_required');
    for(const artifact of [original,language]){assert.match(artifact.sha256,/^[a-f0-9]{64}$/);assert.ok(Number.isSafeInteger(artifact.bytes)&&artifact.bytes>0);assert.match(artifact.url,/^https:\/\//);}
  }
  assert.equal(record.review.fact_conflicts.length,0,'positive_fact_conflicts_must_close');
  assert.equal(record.preservation.old_reverse_unadjudicated,true,'retained_reverse_must_remain_unadjudicated');
  assert.equal(record.preservation.all_existing_master_facts_retained,true,'existing_master_preservation_required');
  assert.equal(record.preservation.earlier_four_card_authority_unchanged,true,'closed_four_card_authority_unchanged');
  assert.equal(record.preservation.execution_authority,false,'no_execution_authority');
  assert.deepEqual(record,reviewed,'only_the_frozen_reviewed_source_record_is_supported');
  return {metadata_valid:true,original_bytes_verified:false,canonical_execution_ready:false};
}

export function qualifySolgaleoCosmosOriginalsV1(record,originals){
  validateSolgaleoCosmosSourceReviewV1(record);
  assert.ok(originals instanceof Map,'actual_original_bytes_required');
  assert.equal(originals.size,4,'all_four_originals_required');
  for(const artifact of record.artifacts){const original=originals.get(artifact.id);assert.ok(Buffer.isBuffer(original),'actual_original_bytes_required:'+artifact.id);assert.equal(original.length,artifact.bytes,'original_length_changed:'+artifact.id);assert.equal(sha(original),artifact.sha256,'original_hash_changed:'+artifact.id);}
  const text=id=>originals.get(id).toString('utf8').replace(/<[^>]*>/g,' ').replace(/&nbsp;/g,' ').replace(/\s+/g,' ');
  const primary=text('primary-report-html'),collector=text('collector-page-html');
  assert.match(primary,/exclusive cosmofoil version/i,'primary_exact_cosmofoil_claim_required');
  assert.match(primary,/Cosmic Eclipse set logo/i,'primary_exact_stamp_claim_required');
  assert.match(primary,/142\/236/,'primary_exact_number_required');
  assert.match(collector,/Cosmos Holo/i,'collector_exact_cosmos_claim_required');
  assert.match(collector,/Solgaleo/i);assert.match(collector,/142\/236/);assert.match(collector,/Cosmic Eclipse/);
  return {version:'SOLGALEO_COSMOS_POSITIVE_SOURCE_QUALIFICATION_V1',at:new Date().toISOString(),pass:true,audit_only:true,db_writes:false,whole_set_completion:false,status:'master_admissible',qualification_scope:'exact_positive_finish_fact',fact:structuredClone(SOLGALEO_COSMOS_FACT_V1),source_count:2,source_artifacts:record.artifacts.map(a=>({id:a.id,source_uri:a.url,sha256:a.sha256,bytes:a.bytes})),reviewed_source_sha256:sha(bytes),original_bytes_verified:true,canonical_execution_ready:false,existing_reverse_adjudicated:false,earlier_four_card_authority_extended:false,production_approval_granted:false};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const [manifestFile,resultFile,...extra]=process.argv.slice(2);assert.ok(manifestFile&&resultFile&&!extra.length,'local_evidence_manifest_and_new_result_path_required');assert.equal(fs.existsSync(resultFile),false,'retain_existing_results');
  const manifest=JSON.parse(fs.readFileSync(manifestFile,'utf8')),originals=new Map(Object.entries(manifest.artifacts).map(([id,entry])=>[id,fs.readFileSync(entry.file)]));
  const result=qualifySolgaleoCosmosOriginalsV1(reviewedSolgaleoSourceRecordV1(),originals);fs.writeFileSync(resultFile,JSON.stringify(result,null,2)+'\n',{flag:'wx'});console.log(JSON.stringify({pass:result.pass,source_count:result.source_count,original_bytes_verified:true,canonical_execution_ready:false,db_writes:false}));
}

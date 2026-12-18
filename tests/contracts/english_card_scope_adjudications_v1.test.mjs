import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {retainedEnglishCardAdjudicationsV1} from '../../scripts/workers/english_card_scope_adjudications_v1.mjs';
import {buildEnglishPokemonMasterIndexRefreshPlanV1, preserveUnobservedPrintingAuthorityV1}
  from '../../scripts/workers/english_pokemon_master_index_refresh_v1.mjs';

const original = JSON.parse(fs.readFileSync(new URL('../../docs/catalog/english_card_scope_adjudications_v1/det1_25_yoshida_v1.json', import.meta.url)));
const real = {set_key:'det1', set_name:'Detective Pikachu', card_number:'18', card_name:'Slaking', status:'master_verified', source_count:2};
const realPrinting = {...real, finish_key:'holo', sources:['tcgdex', 'pkmncards']};
const input = () => ({baselineSets:[{key:'det1'}], candidateSets:[{key:'det1'}],
  baselineCards:[real, structuredClone(original.card_fact)], candidateCards:[real],
  baselinePrintings:[realPrinting, structuredClone(original.printing_fact)], candidatePrintings:[realPrinting],
  baselineManualReview:structuredClone(original.manual_review_facts)});

test('exact erroneous English card and Normal claim are adjudicated with all original evidence retained', () => {
  const plan = buildEnglishPokemonMasterIndexRefreshPlanV1(input());
  assert.equal(plan.counts.adjudicated_card_exclusions,1);
  assert.equal(plan.counts.adjudicated_printing_exclusions,1);
  assert.equal(plan.counts.folded_alias_cards,0);
  assert.equal(plan.counts.unexplained_removed_cards,0);
  assert.equal(plan.counts.preserved_unobserved_printings,0);
  assert.deepEqual(plan.retained_card_adjudication_evidence[0].original_claims,
    {card:original.card_fact,printing:original.printing_fact,manual_review:original.manual_review_facts});
  assert.equal(plan.retained_card_adjudication_evidence[0].japanese_identity_or_printing_admitted,false);
  assert.equal(plan.boundaries.database_writes,false);
});

test('independent source, status and finish drift cannot inherit this exact adjudication', () => {
  for (const mutate of [
    i=>{i.baselineCards[1].status='master_verified';},
    i=>{i.baselineCards[1].sources.push('pkmncards');},
    i=>{i.baselinePrintings[1].finish_key='holo';},
    i=>{i.baselineManualReview[0].evidence[0].retrieved_at='2026-12-16T00:00:00Z';},
  ]) {const i=input();mutate(i);assert.throws(()=>buildEnglishPokemonMasterIndexRefreshPlanV1(i),/ADJUDICAT/);}
});

test('another missing unconfirmed English card still blocks the whole refresh', () => {
  const i=input();i.baselineCards.push({...real,card_number:'99',status:'candidate_unconfirmed',source_count:1});
  assert.throws(()=>buildEnglishPokemonMasterIndexRefreshPlanV1(i),/unexplained card facts/);
});

test('an upstream English reintroduction blocks identity and standalone printing continuity', () => {
  const i=input();i.candidateCards.push(structuredClone(original.card_fact));
  assert.throws(()=>buildEnglishPokemonMasterIndexRefreshPlanV1(i),/SCOPE_REINTRODUCED/);
  assert.throws(()=>preserveUnobservedPrintingAuthorityV1({candidatePrintings:[original.printing_fact]}),/SCOPE_REINTRODUCED/);
});

test('the next source refresh preserves exact adjudication evidence and unchanged fingerprints', () => {
  const first=buildEnglishPokemonMasterIndexRefreshPlanV1(input());
  const next=buildEnglishPokemonMasterIndexRefreshPlanV1({...input(),baselineCards:[real],baselinePrintings:[realPrinting],
    baselineManualReview:first.retained_card_adjudication_evidence});
  assert.equal(next.changed,false);
  assert.deepEqual(next.retained_card_adjudication_evidence,first.retained_card_adjudication_evidence);
  assert.equal(next.counts.adjudicated_card_exclusions,0);
  assert.equal(next.counts.adjudicated_printing_exclusions,0);
});

test('a changed preserved adjudication cannot replace the original claim or primary proof', () => {
  const first=retainedEnglishCardAdjudicationsV1(input());
  const row=structuredClone(first.review_rows[0]);row.original_claims.card.source_count=2;
  assert.throws(()=>retainedEnglishCardAdjudicationsV1({baselineManualReview:[row]}),/AUDIT_DRIFT/);
});

test('legitimate Japanese Yoshida remains outside the English exclusion coordinate', () => {
  const japanese={...real,set_key:'SMP2',card_number:'025',card_name:'ヨシダ警部補'};
  const result=retainedEnglishCardAdjudicationsV1({baselineCards:[japanese],candidateCards:[japanese]});
  assert.deepEqual(result,{card_facts:[],printing_facts:[],review_rows:[]});
});

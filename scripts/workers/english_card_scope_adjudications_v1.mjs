import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {canonicalCardNameKey, normalizeNumber} from '../audits/verified_master_set_index_v1/shared.mjs';
import {stableJson} from '../../backend/catalog/universal_catalog_discovery_v1.mjs';

const evidenceRoot = new URL('../../docs/catalog/english_card_scope_adjudications_v1/', import.meta.url);
const bytes = fs.readFileSync(new URL('det1_25_yoshida_v1.json', evidenceRoot));
const sha = value => createHash('sha256').update(value).digest('hex');
assert.equal(sha(bytes), 'e1db63df451c311d6aa45d186da196051cef39d8b67bc0cfeae4bacc152d3b17', 'ENGLISH_SCOPE_ADJUDICATION_CHANGED');
const adjudication = JSON.parse(bytes);
assert.equal(adjudication.outcome, 'wrong_set_or_alias');
for (const evidence of adjudication.evidence) {
  assert.match(evidence.file, /^[A-Za-z0-9_.-]+$/);
  assert.equal(sha(fs.readFileSync(new URL(evidence.file, evidenceRoot))), evidence.sha256,
    `ENGLISH_SCOPE_ADJUDICATION_EVIDENCE_CHANGED:${evidence.file}`);
}

const equal = (left, right) => stableJson(left) === stableJson(right);
const coordinate = row => String(row.set_key ?? '').normalize('NFKC').trim().toLowerCase() === 'det1'
  && normalizeNumber(row.card_number) === '25'
  && canonicalCardNameKey(row) === 'lt yoshida';

export function isAdjudicatedEnglishCardClaimV1(row) {
  if (!coordinate(row)) return false;
  assert.ok(equal(row, adjudication.card_fact), 'ENGLISH_ADJUDICATED_CARD_CLAIM_DRIFT');
  return true;
}

export function isAdjudicatedEnglishPrintingClaimV1(row) {
  if (!coordinate(row)) return false;
  assert.ok(equal(row, adjudication.printing_fact), 'ENGLISH_ADJUDICATED_PRINTING_CLAIM_DRIFT');
  return true;
}

function auditRow() {
  const original = adjudication.card_fact;
  return {
    fact_type: 'card_identity_adjudicated_exclusion',
    key: `${original.key}|wrong-language-adjudication-v1`,
    status: 'out_of_scope',
    set_key: original.set_key,
    set_name: original.set_name,
    card_number: original.card_number,
    card_name: original.card_name,
    finish_key: null,
    adjudication_id: adjudication.adjudication_id,
    adjudication_outcome: adjudication.outcome,
    adjudicated_at: adjudication.recorded_at,
    claimed_language: 'en',
    actual_language: 'ja',
    actual_release: 'SMP2',
    actual_printed_number: '025/024',
    actual_printed_name: adjudication.printed_name_ja,
    review_reason: adjudication.reason,
    next_action: adjudication.next_action,
    original_claims: structuredClone({card: adjudication.card_fact,
      printing: adjudication.printing_fact, manual_review: adjudication.manual_review_facts}),
    evidence: structuredClone(adjudication.evidence).map(e => ({...e,
      repository_file: `docs/catalog/english_card_scope_adjudications_v1/${e.file}`})),
    source_files: structuredClone(adjudication.source_files),
    database_writes: false,
    japanese_identity_or_printing_admitted: false,
  };
}

export function retainedEnglishCardAdjudicationsV1({
  baselineCards = [], baselinePrintings = [], baselineManualReview = [],
  candidateCards = [], candidatePrintings = [],
} = {}) {
  assert.ok(!candidateCards.some(coordinate) && !candidatePrintings.some(coordinate),
    'ADJUDICATED_ENGLISH_CARD_SCOPE_REINTRODUCED');
  const cards = baselineCards.filter(isAdjudicatedEnglishCardClaimV1);
  const printings = baselinePrintings.filter(isAdjudicatedEnglishPrintingClaimV1);
  const preserved = auditRow();
  let priorEvidence = false;
  for (const row of baselineManualReview) {
    if (row.key === preserved.key) {
      assert.ok(equal(row, preserved), 'ENGLISH_ADJUDICATION_AUDIT_DRIFT');
      priorEvidence = true;
    } else if (coordinate(row)) {
      assert.ok(adjudication.manual_review_facts.some(original => equal(original, row)),
        'ENGLISH_ADJUDICATION_ORIGINAL_REVIEW_DRIFT');
      priorEvidence = true;
    }
  }
  return {card_facts: structuredClone(cards), printing_facts: structuredClone(printings),
    review_rows: cards.length || printings.length || priorEvidence ? [preserved] : []};
}

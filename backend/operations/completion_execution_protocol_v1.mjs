import assert from 'node:assert/strict';

// The hosted dispatcher supplies PROD_SUPABASE_URL; direct operator execution
// may supply SUPABASE_URL. Preserve the dispatcher's existing precedence.
export function completionCanonicalProductionUrlV1(env) {
  const url = env.PROD_SUPABASE_URL ?? env.SUPABASE_URL;
  assert.equal(url, 'https://ycdxbpibncqcchqiihfz.supabase.co',
    'COMPLETION_CANONICAL_PRODUCTION_URL_REQUIRED');
  return url;
}

// The original outcome RPC appends a start and a terminal receipt separately.
// Exactly one successful attempt is required; a start is never a success.
export function assertCompletionStageReceiptsV1({
  receipts, workflow, stageKey, commandId, planFingerprint, rollbackStageKey,
}) {
  const index = workflow.stages.findIndex(stage => stage.stage_key === stageKey);
  assert.ok(index >= 0, 'COMPLETION_RECEIPT_UNKNOWN_ACTIVE_STAGE');
  assert.equal(receipts.length, index * 2 + 1,
    'COMPLETION_RECEIPT_STAGE_SHAPE');
  const admitted = new Set(workflow.stages.slice(0, index + 1)
    .map(stage => stage.stage_key));
  for (const receipt of receipts) {
    assert.equal(receipt.command_id, commandId,
      'COMPLETION_RECEIPT_COMMAND_CHANGED');
    assert.ok(admitted.has(receipt.stage_key),
      'COMPLETION_RECEIPT_UNEXPECTED_STAGE');
    const stageIndex = workflow.stages.findIndex(
      stage => stage.stage_key === receipt.stage_key);
    assert.equal(receipt.stage_index, stageIndex,
      'COMPLETION_RECEIPT_INDEX_CHANGED');
    assert.equal(receipt.attempt_number, 1,
      'COMPLETION_RECEIPT_ATTEMPT_CHANGED');
    assert.equal(receipt.stage_fingerprint,
      workflow.stages[stageIndex].stage_fingerprint,
      'COMPLETION_RECEIPT_FINGERPRINT_CHANGED');
  }
  const active = receipts.filter(receipt => receipt.stage_key === stageKey);
  assert.equal(active.length, 1, 'COMPLETION_ACTIVE_RECEIPT_COUNT');
  assert.equal(active[0].status, 'started',
    'COMPLETION_ACTIVE_START_REQUIRED');
  for (const previous of workflow.stages.slice(0, index)) {
    const prior = receipts.filter(receipt => receipt.stage_key === previous.stage_key);
    const starts = prior.filter(receipt => receipt.status === 'started');
    const successes = prior.filter(receipt => receipt.status === 'succeeded');
    assert.equal(prior.length, 2, 'COMPLETION_PRIOR_RECEIPT_COUNT');
    assert.equal(starts.length, 1, 'COMPLETION_PRIOR_START_REQUIRED');
    assert.equal(successes.length, 1, 'COMPLETION_PRIOR_SUCCESS_REQUIRED');
    const result = successes[0].result;
    assert.equal(result?.reconciled, true,
      'COMPLETION_PRIOR_RECONCILIATION_REQUIRED');
    assert.equal(result.plan_fingerprint, planFingerprint,
      'COMPLETION_PRIOR_PLAN_CHANGED');
    if (previous.stage_key === rollbackStageKey) {
      assert.equal(result.rollback_proven, true,
        'COMPLETION_PRIOR_ROLLBACK_REQUIRED');
      const age = Date.now() - Date.parse(result.finished_at);
      assert.ok(Number.isFinite(age) && age >= -300000 && age < 3600000,
        'COMPLETION_PRIOR_ROLLBACK_EXPIRED');
    }
  }
}

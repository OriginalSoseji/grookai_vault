import test from 'node:test';
import assert from 'node:assert/strict';
import {
  completionCanonicalProductionUrlV1,
  assertCompletionStageReceiptsV1,
} from '../../backend/operations/completion_execution_protocol_v1.mjs';
import {
  buildFounderOutcomeStageV1, buildFounderOutcomeWorkflowPlanV1,
  executeFounderOutcomeWorkflowV1, FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1,
} from '../../backend/operations/founder_outcome_workflow_v1.mjs';

const commandId = '00000000-0000-4000-8000-000000000901';
const planFingerprint = 'a'.repeat(64);
const canonical = 'https://ycdxbpibncqcchqiihfz.supabase.co';
const programmes = ['wcd', 'shadowless', 'm6a_parent', 'm6a_release'];
function fixture(programme = 'wcd', active = 2) {
  const keys = ['verify', 'rollback', 'apply']
    .map(action => `${action}_${programme}_completion_v1`);
  const workflow = buildFounderOutcomeWorkflowPlanV1({
    workflowKey: `pokemon_${programme}_completion_v1`,
    automaticTransientRetry: false,
    stages: keys.map((key, index) => buildFounderOutcomeStageV1({
      stageKey: key, handlerKey: key,
      mode: index ? 'canonical_write' : 'read_only', maxAttempts: 1,
      expectedEffects: { execution_plan_fingerprint: planFingerprint },
      exclusions: ['No production effects in this test'],
    })),
    terminalOutcome: { summary: 'Local receipt protocol qualification only' },
  });
  const receipts = workflow.stages.slice(0, active + 1).flatMap((stage, index) => {
    const base = { command_id: commandId, stage_index: index, attempt_number: 1,
      stage_key: stage.stage_key, stage_fingerprint: stage.stage_fingerprint };
    return [{ ...base, status: 'started', result: {} }, ...(index < active ? [{
      ...base, status: 'succeeded', result: { reconciled: true,
        plan_fingerprint: planFingerprint, rollback_proven: true,
        finished_at: new Date().toISOString() },
    }] : [])];
  });
  return { receipts, workflow, stageKey: keys[active], commandId,
    planFingerprint, rollbackStageKey: keys[1] };
}

for (const programme of programmes) {
  test(`${programme} progresses through actual executor start/success callbacks`, async () => {
    const input = fixture(programme, 0);
    input.receipts = [];
    const observed = [];
    const handlers = Object.fromEntries(input.workflow.stages.map(stage => [
      stage.handler_key, async ({ stage: active }) => {
        assertCompletionStageReceiptsV1({ ...input, stageKey: active.stage_key });
        observed.push(input.receipts.length);
        return { reconciled: true, plan_fingerprint: planFingerprint,
          rollback_proven: true, finished_at: new Date().toISOString() };
      },
    ]));
    const result = await executeFounderOutcomeWorkflowV1({
      workflow: input.workflow,
      registry: FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1, handlers,
      onStageReceipt: async ({ stage, stage_index, status, result: value }) => {
        input.receipts.push({ command_id: commandId, attempt_number: 1,
          stage_index, stage_key: stage.stage_key,
          stage_fingerprint: stage.stage_fingerprint, status, result: value ?? {} });
      },
    });
    assert.equal(result.reconciled, true);
    assert.deepEqual(observed, [1, 3, 5]);
    assert.deepEqual(input.receipts.map(row => row.status),
      ['started', 'succeeded', 'started', 'succeeded', 'started', 'succeeded']);
  });
}

test('UUID sorting does not determine which receipt is the successful result', () => {
  const input = fixture();
  input.receipts.reverse();
  assert.doesNotThrow(() => assertCompletionStageReceiptsV1(input));
});

const mutations = [
  ['missing prior start', input => input.receipts.splice(0, 1)],
  ['missing prior success', input => input.receipts.splice(1, 1)],
  ['failed prior result', input => { input.receipts[1].status = 'failed'; }],
  ['duplicate prior success', input => { input.receipts[0].status = 'succeeded'; }],
  ['duplicate active start', input => input.receipts.push(structuredClone(input.receipts.at(-1)))],
  ['unapproved retry', input => { input.receipts[0].attempt_number = 2; }],
  ['changed previous start fingerprint', input => { input.receipts[0].stage_fingerprint = 'b'.repeat(64); }],
  ['changed previous success fingerprint', input => { input.receipts[1].stage_fingerprint = 'b'.repeat(64); }],
  ['wrong previous start index', input => { input.receipts[0].stage_index = 1; }],
  ['foreign command', input => { input.receipts[1].command_id = 'different-command'; }],
  ['foreign plan', input => { input.receipts[1].result.plan_fingerprint = 'b'.repeat(64); }],
  ['unreconciled previous result', input => { input.receipts[1].result.reconciled = false; }],
  ['unproven rollback', input => { input.receipts[3].result.rollback_proven = false; }],
  ['expired rollback', input => { input.receipts[3].result.finished_at = new Date(Date.now() - 3600001).toISOString(); }],
  ['invalid rollback time', input => { input.receipts[3].result.finished_at = 'invalid'; }],
  ['future rollback', input => { input.receipts[3].result.finished_at = new Date(Date.now() + 600000).toISOString(); }],
  ['active terminal receipt', input => { input.receipts.at(-1).status = 'succeeded'; }],
  ['unknown stage', input => { input.receipts[0].stage_key = 'unregistered'; }],
];
for (const [name, mutate] of mutations) {
  test(`stage receipt protocol refuses ${name}`, () => {
    const input = fixture(); mutate(input);
    assert.throws(() => assertCompletionStageReceiptsV1(input));
  });
}

test('the hosted dispatcher production variable and direct canonical URL are accepted', () => {
  assert.equal(completionCanonicalProductionUrlV1({ PROD_SUPABASE_URL: canonical }), canonical);
  assert.equal(completionCanonicalProductionUrlV1({ SUPABASE_URL: canonical }), canonical);
  assert.equal(completionCanonicalProductionUrlV1({ PROD_SUPABASE_URL: canonical,
    SUPABASE_URL: 'http://127.0.0.1:54321' }), canonical);
});

test('an explicit invalid production URL cannot fall back to a canonical alias', () => {
  for (const value of ['', 'http://127.0.0.1:54321', 'https://other.supabase.co']) {
    assert.throws(() => completionCanonicalProductionUrlV1({
      PROD_SUPABASE_URL: value, SUPABASE_URL: canonical,
    }), /COMPLETION_CANONICAL_PRODUCTION_URL_REQUIRED/);
  }
  assert.throws(() => completionCanonicalProductionUrlV1({}));
});

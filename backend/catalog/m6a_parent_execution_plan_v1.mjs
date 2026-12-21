import assert from 'node:assert/strict';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
import {M6A_PARENT_REGISTRY_V1 as R,M6A_REFERENCE_SOURCE_V1 as S,proposeM6aParentAdmissionV1} from './m6a_parent_admission_v1.mjs';
import {assertM6aParentSchemaV1} from './m6a_parent_schema_v1.mjs';
import {classifyM6aParentOutcomeV1} from './m6a_parent_qualification_v1.mjs';
export const M6A_PARENT_COMPLETION_PLAN_V1='M6A_PARENT_COMPLETION_PLAN_V1';
export function freezeM6aParentCompletionPlanV1({schema,stateBefore,observedAt,sourceBuffers}){
  assertM6aParentSchemaV1(schema);assert.ok(Number.isFinite(Date.parse(observedAt)));
  assert.equal(classifyM6aParentOutcomeV1(stateBefore,schema),'before','M6A_EXECUTION_PLAN_REQUIRES_UNAPPLIED_COMPLETE_SCOPE');
  proposeM6aParentAdmissionV1(sourceBuffers?{sourceBuffers}:{});
  const p={version:M6A_PARENT_COMPLETION_PLAN_V1,registry_fingerprint:R.fingerprint,project_ref:R.project_ref,
    observed_at:observedAt,schema,state_before:{source_run:S.source_run,outcome:stateBefore},
    source_reference_sha256:R.source_reference_sha256,expected:R.expected,
    exclusions:{physical_printings:0,physical_reviews:0,provider_mappings:0,images:0,prices:0,publication:0,owners:0,deletes:0,sequences:0,schema:0},collector_ready:false};
  return{...p,fingerprint:hash(p)};
}
export function assertM6aParentCompletionPlanV1(plan){
  const {fingerprint,...body}=plan;assert.equal(hash(body),fingerprint,'M6A_BASE_EXECUTION_PLAN_CHANGED');
  assert.equal(plan.version,M6A_PARENT_COMPLETION_PLAN_V1);assert.equal(plan.registry_fingerprint,R.fingerprint);
  assert.equal(plan.project_ref,R.project_ref);assert.equal(plan.source_reference_sha256,R.source_reference_sha256);
  assertM6aParentSchemaV1(plan.schema);assert.equal(classifyM6aParentOutcomeV1(plan.state_before.outcome,plan.schema),'before');
  assert.deepEqual(plan.state_before.source_run,S.source_run);assert.deepEqual(plan.expected,R.expected);
  const rebuilt=freezeM6aParentCompletionPlanV1({schema:plan.schema,stateBefore:plan.state_before.outcome,observedAt:plan.observed_at});
  assert.deepEqual(plan,rebuilt,'M6A_SCOPE_OR_EXCLUSIONS_CHANGED');return plan;
}

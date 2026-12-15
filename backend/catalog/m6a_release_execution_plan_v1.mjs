import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
import {M6A_PARENT_REGISTRY_V1 as R,M6A_REFERENCE_SOURCE_V1 as S} from './m6a_parent_admission_v1.mjs';
import {proposeM6aReleaseCompletionV1} from './m6a_release_completion_v1.mjs';

export const M6A_RELEASE_COMPLETION_PLAN_V1='M6A_RELEASE_COMPLETION_PLAN_V1';
export function assertM6aReleaseSchemaPinV1(schema){const bytes=fs.readFileSync(new URL('../../docs/catalog/m6a_release_completion_v1/schema525.json',import.meta.url));assert.equal(createHash('sha256').update(bytes).digest('hex'),'2cb2dc14e68a0e84c8b72fd4925f12ec31e66925837565475020cca8117f9129');assert.equal(hash(schema),hash(JSON.parse(bytes)),'M6A_RELEASE_SCHEMA_SECURITY_CHANGED');return schema;}
export function freezeM6aReleaseCompletionPlanV1({schema,stateBefore,priorRows,observedAt}){
 assertM6aReleaseSchemaPinV1(schema);assert.ok(Number.isFinite(Date.parse(observedAt)));const p=proposeM6aReleaseCompletionV1();
 assert.deepEqual(stateBefore.sets,[R.existing_set_before],'M6A_RELEASE_UNAPPLIED_SET_REQUIRED');
 assert.deepEqual(Object.keys(stateBefore).sort(),['sets','raw_imports',...Object.keys(p.records)].sort());for(const [t,data]of Object.entries(stateBefore))if(t!=='sets')assert.deepEqual(data,[],'M6A_RELEASE_UNAPPLIED_COMPLETE_SCOPE_REQUIRED:'+t);
 assert.ok(Array.isArray(priorRows)&&priorRows.length>=415);assert.equal(new Set(priorRows.map(r=>r.name)).size,priorRows.length);assert.ok(priorRows.every(r=>['r','p','S'].includes(r.kind)&&/^[a-f0-9]{64}$/.test(r.digest)&&/^\d+$/.test(String(r.n))));
 const plan={version:M6A_RELEASE_COMPLETION_PLAN_V1,registry_fingerprint:p.scope_fingerprint,project_ref:R.project_ref,observed_at:observedAt,schema,state_before:{source_run:S.source_run,outcome:stateBefore,prior_rows:priorRows},source_reference_sha256:R.source_reference_sha256,expected:p.expected,existing_set_metadata_updates:1,unquoted_identity_products:p.unquoted_identity_products,exclusions:{other_existing_rows:0,images:0,prices:0,publication:0,owners:0,deletes:0,sequences:0,schema:0},collector_ready:false};return{...plan,fingerprint:hash(plan)};
}
export function assertM6aReleaseCompletionPlanV1(plan){const {fingerprint,...body}=plan;assert.equal(hash(body),fingerprint,'M6A_RELEASE_BASE_PLAN_CHANGED');assert.equal(plan.version,M6A_RELEASE_COMPLETION_PLAN_V1);assert.deepEqual(plan.state_before.source_run,S.source_run);const rebuilt=freezeM6aReleaseCompletionPlanV1({schema:plan.schema,stateBefore:plan.state_before.outcome,priorRows:plan.state_before.prior_rows,observedAt:plan.observed_at});assert.deepEqual(plan,rebuilt,'M6A_RELEASE_PLAN_SCOPE_CHANGED');return plan;}

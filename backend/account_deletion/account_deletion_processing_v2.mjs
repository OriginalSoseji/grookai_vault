import { requestIdForSubject, publicRequest } from './account_deletion_request_v1.mjs';
import { PROCESSING_PLAN_VERSION, digest } from './account_deletion_processing_policy_v2.mjs';
const DECISIONS = new Set(['independent_lifecycle_review_required','manual_binder_resolution_required',
  'billing_closeout_required','seller_closeout_required','policy_repair_required',
  'soft_delete_and_anonymized_retention_required','storage_attribution_review_required',
  'dedicated_retention_review_required','eligible_for_independent_hard_delete_review']);
export function createDeletionReviewProcessorV2({ store, planner }) {
  if (!store?.find || !store?.compareAndSetReview || !planner?.plan) throw Error('review_dependencies_required');
  return { async processForReview({ subjectId, requestId, recordReview = false }) {
    if (typeof recordReview !== 'boolean' || await requestIdForSubject(subjectId) !== requestId) throw Error('request_target_binding_rejected');
    const row = await store.find(requestId);
    if (!row) throw Error('persisted_request_required');
    const state = publicRequest(row, requestId, subjectId);
    if (state.status !== 'requested') return { status: 'existing_request_requires_independent_review', request: state, accountDeleted: false };
    const plan = await planner.plan({ subjectId, requestId });
    const { plan_sha256, ...body } = plan ?? {};
    if (plan?.version !== PROCESSING_PLAN_VERSION || plan.request_id !== requestId ||
        plan.target_fingerprint !== digest(`grookai-account-deletion-v1:${subjectId.toLowerCase()}`) ||
        plan.plan_sha256 !== digest(body) || !DECISIONS.has(plan.decision) ||
        plan.boundaries?.read_only !== true || plan.boundaries?.destructive_executor_implemented !== false ||
        plan.boundaries?.retention_periods_specified !== false) throw Error('review_plan_binding_rejected');
    if (!recordReview) return { status: 'read_only_plan', plan, reviewRecorded: false, accountDeleted: false };
    const payload = { ...row.payload, review_evidence: { version: 2, request_id: requestId,
      plan_sha256, decision: plan.decision, destructive_action_performed: false, retention_schedule_qualified: false } };
    let saved;
    try { saved = await store.compareAndSetReview(row, payload); }
    catch { return { status: 'review_recording_uncertain', requestId, plan_sha256,
      independentReadbackRequired: true, reviewRecorded: false, accountDeleted: false }; }
    if (!saved) return { status: 'request_changed_requires_readback', requestId,
      independentReadbackRequired: true, reviewRecorded: false, accountDeleted: false };
    const verified = publicRequest(saved, requestId, subjectId);
    if (verified.status !== 'needs_review' || digest(saved.payload) !== digest(payload)) throw Error('review_persistence_unconfirmed');
    return { status: 'needs_review', request: verified, plan_sha256, decision: plan.decision,
      reviewRecorded: true, accountDeleted: false };
  } };
}

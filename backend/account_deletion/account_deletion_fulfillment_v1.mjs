import { publicRequest, requestIdForSubject, REQUEST_NAME } from './account_deletion_request_v1.mjs';
import { targetFingerprint } from './account_deletion_policy_v1.mjs';
import { digest, PROCESSING_PLAN_VERSION } from './account_deletion_processing_policy_v2.mjs';
const SHA = /^[a-f0-9]{64}$/;
const CASE = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const REQUEST = /^[a-f0-9]{8}-[a-f0-9]{4}-8[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
function validDigest(value) { return typeof value === 'string' && SHA.test(value); }
function catalogQualified(plan) {
  if (!Array.isArray(plan?.references) || !plan.references.length || plan.references.length > 512 ||
      !plan.references.some(x => x.schema_name === 'auth') || !plan.references.some(x => x.schema_name === 'public')) return false;
  const metadata = plan.references.map(({ row_count, policy, key, processing_policy, ...reference }) => reference);
  const keys = metadata.map(x => `${x.schema_name}.${x.table_name}.${x.column_name}:${x.constraint_name}`);
  return new Set(keys).size === keys.length && digest(metadata) === plan.reference_catalog_sha256;
}
function validCase(value, requestId) {
  if (!value || value.version !== 1 || value.request_id !== requestId || !CASE.test(value.case_id) ||
      value.mode !== 'reviewed_hard_delete' || !validDigest(value.plan_sha256) ||
      !validDigest(value.account_data_plan_sha256) || !validDigest(value.operator_review_receipt_sha256) ||
      !validDigest(value.retention_decision_sha256)) throw Error('independently_reviewed_case_required');
  return value;
}
export async function deletionQueueSummaryV1(row, now = Date.now()) {
  if (row?.name !== REQUEST_NAME || !REQUEST.test(row.id) || !Number.isFinite(now)) throw Error('invalid_deletion_queue_record');
  let subject = row.payload?.subject_id;
  if (row.status === 'account_deletion_completed_v1') {
    if (subject !== null) throw Error('completed_subject_not_cleared');
    subject = '00000000-0000-4000-8000-000000000000';
  } else if (await requestIdForSubject(subject) !== row.id) throw Error('queue_request_binding_rejected');
  const request = publicRequest(row, row.id, subject);
  const due = Date.parse(row.created_at) + 30 * 86400000;
  return { requestId: row.id, status: request.status, requestedAt: row.created_at,
    dueAt: new Date(due).toISOString(), overdue: now > due,
    action: request.status === 'completed' ? 'send_completion_confirmation' : 'operator_review_or_fulfillment',
    completionNoticePending: request.status === 'completed' && row.payload?.completion_notice?.status === 'pending' };
}
function verifyIndependentReadback(readback, row, reviewedCase, subject) {
  const snapshot = readback?.snapshot;
  const { plan_sha256, ...body } = snapshot ?? {};
  if (!snapshot || snapshot.version !== PROCESSING_PLAN_VERSION || snapshot.request_id !== row.id ||
      snapshot.target_fingerprint !== targetFingerprint(subject) || !validDigest(plan_sha256) || digest(body) !== plan_sha256 ||
      snapshot.target_exists !== false || snapshot.target_soft_deleted !== false ||
      !catalogQualified(snapshot) ||
      !snapshot.references.every(x => x.row_count === 0) || !Array.isArray(snapshot.storage) || snapshot.storage.length !== 0 ||
      snapshot.active_owned_binders !== 0 || snapshot.boundaries?.read_only !== true ||
      snapshot.boundaries?.raw_target_or_storage_paths_in_artifact !== false) throw Error('independent_account_absence_readback_required');
  const claim = row.payload.processing_evidence;
  if (snapshot.reference_catalog_sha256 !== claim.reference_catalog_sha256 ||
      snapshot.migration_ledger_sha256 !== claim.migration_ledger_sha256) throw Error('readback_schema_changed_requires_review');
  const review = readback.account_data_review;
  if (!review || review.version !== 1 || review.request_id !== row.id || review.case_id !== reviewedCase.case_id ||
      review.snapshot_sha256 !== plan_sha256 || review.account_data_plan_sha256 !== reviewedCase.account_data_plan_sha256 ||
      review.account_data_reconciled !== true || review.retained_history_qualified !== true ||
      !validDigest(review.independent_review_receipt_sha256)) throw Error('independent_account_data_review_required');
  return { version: 1, request_id: row.id, auth_user_absent: true, user_storage_absent: true,
    account_data_reconciled: true, retained_history_qualified: true,
    plan_sha256: reviewedCase.plan_sha256, independent_readback_sha256: digest(readback) };
}
export function createDeletionFulfillmentV1({ store, independentReadback, clock = () => new Date().toISOString() }) {
  if (!store?.listOpen || !store?.find || !store?.compareAndSet || typeof independentReadback !== 'function') throw Error('fulfillment_dependencies_required');
  async function boundRow(subject, id) {
    if (await requestIdForSubject(subject) !== id) throw Error('request_target_binding_rejected');
    const row = await store.find(id);
    if (!row) throw Error('persisted_request_required');
    publicRequest(row, id, subject);return row;
  }
  async function write(snapshot, status, payload) {
    let saved;
    try { saved = await store.compareAndSet(snapshot, status, payload); }
    catch { return { state: 'write_acknowledgement_uncertain', independentReadbackRequired: true, acknowledged: false }; }
    if (!saved) return { state: 'request_changed_requires_readback', independentReadbackRequired: true, acknowledged: false };
    if (saved.id !== snapshot.id || saved.name !== snapshot.name || saved.status !== status ||
        saved.attempts !== 0 || saved.max_attempts !== 0 ||
        Date.parse(saved.created_at) !== Date.parse(snapshot.created_at) || digest(saved.payload) !== digest(payload)) throw Error('fulfillment_persistence_unconfirmed');
    return { state: status, acknowledged: true };
  }
  return {
    async queue(limit = 25) {
      const at = Date.parse(clock());
      return Promise.all((await store.listOpen(limit)).map(row => deletionQueueSummaryV1(row, at)));
    },
    async claim({ subjectId, requestId, reviewedCase, plan }) {
      const row = await boundRow(subjectId, requestId);const c = validCase(reviewedCase, requestId);
      if (row.status !== 'account_deletion_review_v1' || row.payload.review_evidence?.plan_sha256 !== c.plan_sha256) throw Error('reviewed_request_required');
      const { plan_sha256, ...body } = plan ?? {};
      if (plan?.version !== PROCESSING_PLAN_VERSION || plan.request_id !== requestId || plan.target_fingerprint !== targetFingerprint(subjectId) ||
          plan_sha256 !== c.plan_sha256 || digest(body) !== plan_sha256 || !validDigest(plan.reference_catalog_sha256) ||
          !validDigest(plan.migration_ledger_sha256) || !catalogQualified(plan) || plan.boundaries?.read_only !== true ||
          !Number.isFinite(Date.parse(clock()))) throw Error('reviewed_plan_binding_rejected');
      return write(row, 'account_deletion_processing_v1', { ...row.payload, processing_evidence: {
        version: 1, case_id: c.case_id, mode: c.mode, claimed_at: clock(),
        reviewed_case_sha256: digest(c), plan_sha256, reference_catalog_sha256: plan.reference_catalog_sha256,
        migration_ledger_sha256: plan.migration_ledger_sha256 } });
    },
    async complete({ subjectId, requestId, reviewedCase }) {
      const row = await boundRow(subjectId, requestId);const c = validCase(reviewedCase, requestId);
      if (row.status !== 'account_deletion_processing_v1' || row.payload.processing_evidence?.reviewed_case_sha256 !== digest(c)) throw Error('owned_processing_case_required');
      // No deletion/provider adapter is invoked here. A manual operator performs
      // only the separately authorized reviewed plan; this fresh reader verifies the result.
      const readback = await independentReadback({ subjectId, requestId, reviewedCase: c });
      const completion = verifyIndependentReadback(readback, row, c, subjectId);
      return write(row, 'account_deletion_completed_v1', { ...row.payload, subject_id: null,
        completion_evidence: completion, completion_notice: { version: 1, case_id: c.case_id, status: 'pending' } });
    },
    async recordConfirmation({ requestId, caseId, deliveryReceiptSha256 }) {
      if (!CASE.test(caseId) || !validDigest(deliveryReceiptSha256)) throw Error('confirmation_delivery_receipt_required');
      const row = await store.find(requestId);
      if (!row || row.status !== 'account_deletion_completed_v1' || row.payload.subject_id !== null ||
          row.payload.processing_evidence?.case_id !== caseId || row.payload.completion_notice?.status !== 'pending') throw Error('verified_completion_notice_required');
      publicRequest(row, requestId, '00000000-0000-4000-8000-000000000000');
      return write(row, row.status, { ...row.payload, completion_notice: { version: 1, case_id: caseId,
        status: 'sent', delivery_receipt_sha256: deliveryReceiptSha256 } });
    },
  };
}

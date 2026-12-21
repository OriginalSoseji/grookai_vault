const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const REQUEST_NAME = 'account_deletion_request_v1';
export const REQUEST_VERSION = 1;
export const REQUEST_STATES = Object.freeze({
  account_deletion_requested_v1: 'requested',
  account_deletion_processing_v1: 'processing',
  account_deletion_review_v1: 'needs_review',
  account_deletion_failed_v1: 'failed',
  account_deletion_completed_v1: 'completed',
});

export async function requestIdForSubject(subject) {
  if (typeof subject !== 'string' || !UUID.test(subject)) throw new Error('invalid_authenticated_subject');
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',
    new TextEncoder().encode(`grookai:account-deletion-request:v1:${subject.toLowerCase()}`)));
  // UUIDv8: a namespaced, one-way application digest. Clients cannot select another target.
  bytes[6] = (bytes[6] & 15) | 128; bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes.slice(0, 16)].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function requestRow(id, subject, now) {
  if (!UUID.test(id) || !UUID.test(subject) || !Number.isFinite(Date.parse(now))) throw new Error('invalid_request_record');
  return { id, name: REQUEST_NAME, status: 'account_deletion_requested_v1', attempts: 0, max_attempts: 0,
    payload: { version: REQUEST_VERSION, subject_id: subject.toLowerCase(), confirmation: 'delete_account_and_associated_data' },
    created_at: now, scheduled_at: now };
}

export function publicRequest(row, id, subject) {
  const completed = row?.status === 'account_deletion_completed_v1';
  const boundSubject = completed ? row?.payload?.subject_id === null
    : row?.payload?.subject_id === subject.toLowerCase();
  if (!row || row.id !== id || row.name !== REQUEST_NAME || row.payload?.version !== REQUEST_VERSION ||
      !boundSubject ||
      row.payload?.confirmation !== 'delete_account_and_associated_data' ||
      !Object.hasOwn(REQUEST_STATES, row.status) || row.max_attempts !== 0 || row.attempts !== 0 ||
      !Number.isFinite(Date.parse(row.created_at))) throw new Error('request_record_conflict');
  if (row.status === 'account_deletion_completed_v1') {
    const proof = row.payload.completion_evidence;
    if (!proof || proof.version !== 1 || proof.request_id !== id ||
        proof.auth_user_absent !== true || proof.user_storage_absent !== true ||
        proof.account_data_reconciled !== true || proof.retained_history_qualified !== true ||
        !/^[0-9a-f]{64}$/.test(proof.plan_sha256 ?? '') ||
        !/^[0-9a-f]{64}$/.test(proof.independent_readback_sha256 ?? '')) {
      throw new Error('request_record_conflict');
    }
  }
  return { requestId: id, status: REQUEST_STATES[row.status], requestedAt: row.created_at,
    accountDeleted: row.status === 'account_deletion_completed_v1' };
}

async function boundedBody(request) {
  if (Number(request.headers.get('content-length') ?? 0) > 2048) throw new Error('invalid_body');
  if ((request.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase() !== 'application/json') throw new Error('invalid_body');
  const reader = request.body?.getReader(); if (!reader) throw new Error('invalid_body');
  const chunks = []; let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length; if (size > 2048) { await reader.cancel(); throw new Error('invalid_body'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const raw = new Uint8Array(size); let offset = 0;
  for (const chunk of chunks) { raw.set(chunk, offset); offset += chunk.length; }
  const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw));
  if (!value || Array.isArray(value) || typeof value !== 'object' || Object.keys(value).length !== 1 || value.confirmation !== 'DELETE') throw new Error('invalid_body');
}

export function createDeletionRequestHandler({ authenticate, createStore, clock = () => new Date().toISOString(),
  origins = ['https://grookaivault.com', 'https://www.grookaivault.com'], recordFailure, reportFailure = () => {} }) {
  if (typeof recordFailure !== 'function') throw new Error('durable_failure_recorder_required');
  return async function handle(request) {
    const origin = request.headers.get('origin');
    const allowed = !origin || origins.includes(origin);
    const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'vary': 'Origin' };
    if (allowed && origin) headers['access-control-allow-origin'] = origin;
    const response = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });
    if (!allowed) return response(403, { error: 'origin_not_allowed' });
    if (request.method === 'OPTIONS') return response(200, { ok: true }, {
      'access-control-allow-methods': 'GET, POST, OPTIONS',
      'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
    });
    if (!['GET', 'POST'].includes(request.method)) return response(405, { error: 'method_not_allowed' }, { allow: 'GET, POST, OPTIONS' });
    if (new URL(request.url).search) return response(400, { error: 'unexpected_query' });
    let subject;
    try { subject = await authenticate(request); }
    catch { return response(401, { error: 'sign_in_required' }); }
    let id;
    try { id = await requestIdForSubject(subject); }
    catch { return response(401, { error: 'sign_in_required' }); }
    if (request.method === 'POST') {
      try { await boundedBody(request); } catch { return response(400, { error: 'confirmation_required' }); }
    }
    try {
      const store = createStore();
      if (request.method === 'GET') {
        const row = await store.find(id);
        return response(200, { request: row ? publicRequest(row, id, subject) : null });
      }
      const row = requestRow(id, subject, clock());
      const saved = await store.insertOnce(row);
      return response(202, { request: publicRequest(saved, id, subject) });
    } catch (error) {
      const conflict = error?.message === 'request_record_conflict';
      const code = conflict ? 'account_deletion_request_record_conflict' : 'account_deletion_request_storage_unavailable';
      let failureRecordId;
      try {
        const event = { id: globalThis.crypto.randomUUID(), requestId: id, operation: request.method, code, at: clock() };
        if (await recordFailure(event) === event.id) failureRecordId = event.id;
      } catch {}
      // No retry: an unconfirmed insert may already have committed. A failure receipt is never a deletion request.
      if (!failureRecordId) {
        try { reportFailure({ code: 'account_deletion_failure_persistence_unconfirmed', requestId: id }); } catch {}
      }
      const evidence = { failureRecorded: Boolean(failureRecordId), ...(failureRecordId ? { failureRecordId } : {}) };
      if (conflict) return response(409, { error: 'request_requires_review', ...evidence });
      return response(503, { error: 'request_status_uncertain', requestId: id,
        checkStatusBeforeResubmitting: true, ...evidence });
    }
  };
}

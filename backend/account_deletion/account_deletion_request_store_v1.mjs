const COLUMNS = 'id,name,payload,status,attempts,max_attempts,created_at';
export const FAILURE_NAME = 'account_deletion_request_failure_v1';
export const FAILURE_STATUS = 'account_deletion_failed_attempt_v1';
const UUID4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function failureAttemptRow(event) {
  if (!event || !UUID4.test(event.id) || !REQUEST_ID.test(event.requestId) ||
      !['GET', 'POST'].includes(event.operation) ||
      !['account_deletion_request_storage_unavailable', 'account_deletion_request_record_conflict'].includes(event.code) ||
      !Number.isFinite(Date.parse(event.at))) throw new Error('invalid_failure_attempt');
  return { id: event.id, name: FAILURE_NAME, status: FAILURE_STATUS, attempts: 0, max_attempts: 0,
    created_at: event.at, scheduled_at: event.at,
    payload: { version: 1, request_id: event.requestId, operation: event.operation,
      error_code: event.code, error_detail: event.code === 'account_deletion_request_record_conflict'
        ? 'Stored request did not match the authenticated request contract.'
        : 'The request storage result could not be independently confirmed.' } };
}

function confirmedFailure(saved, row) {
  const expected = row.payload;
  return saved && saved.id === row.id && saved.name === row.name && saved.status === row.status &&
    saved.attempts === 0 && saved.max_attempts === 0 &&
    Number.isFinite(Date.parse(saved.created_at)) && Date.parse(saved.created_at) === Date.parse(row.created_at) &&
    saved.payload && Object.keys(saved.payload).length === Object.keys(expected).length &&
    Object.entries(expected).every(([key, value]) => saved.payload[key] === value);
}
export function createDeletionRequestStore(client) {
  async function find(id) {
    const { data, error } = await client.from('jobs').select(COLUMNS).eq('id', id).maybeSingle();
    if (error) throw new Error('request_storage_unavailable');
    return data;
  }
  return {
    find,
    async recordFailure(event) {
      const row = failureAttemptRow(event);
      const { data, error } = await client.from('jobs').insert(row).select(COLUMNS).single();
      if (error || !confirmedFailure(data, row)) throw new Error('failure_persistence_unconfirmed');
      return row.id;
    },
    async insertOnce(row) {
      const { data, error } = await client.from('jobs').insert(row).select(COLUMNS).single();
      if (!error && data) return data;
      if (error?.code === '23505') {
        const existing = await find(row.id);
        if (existing) return existing;
      }
      throw new Error('request_storage_unavailable');
    },
  };
}

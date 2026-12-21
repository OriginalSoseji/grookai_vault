const COLUMNS = 'id,name,payload,status,attempts,max_attempts,created_at';
export const OPEN_REQUESTS_SQL = `select ${COLUMNS} from public.jobs
 where name='account_deletion_request_v1' and attempts=0 and max_attempts=0
 and (status in ('account_deletion_requested_v1','account_deletion_review_v1','account_deletion_processing_v1','account_deletion_failed_v1')
 or (status='account_deletion_completed_v1' and payload->'completion_notice'->>'status'='pending'))
 order by created_at,id limit $1::integer`;
export const FULFILLMENT_CAS_SQL = `update public.jobs set status=$1,payload=$2::jsonb
 where id=$3::uuid and name='account_deletion_request_v1' and status=$4
 and payload=$5::jsonb and created_at=$6::timestamptz and attempts=0 and max_attempts=0
 returning ${COLUMNS}`;
export function createDeletionFulfillmentStoreV1(query) {
  if (typeof query !== 'function') throw Error('private_query_adapter_required');
  const rows = async input => {
    const value = await query(input);
    if (!Array.isArray(value?.rows)) throw Error('private_store_response_invalid');
    return value.rows.map(row => ({ ...row,
      created_at: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at }));
  };
  return {
    async listOpen(limit = 25) {
      if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw Error('queue_limit_invalid');
      const result = await rows({ text: OPEN_REQUESTS_SQL, values: [limit] });
      if (result.length > limit) throw Error('queue_response_over_limit');
      return result;
    },
    async find(id) {
      const result = await rows({ text: `select ${COLUMNS} from public.jobs where id=$1::uuid`, values: [id] });
      if (result.length > 1) throw Error('request_record_conflict');
      return result[0] ?? null;
    },
    async compareAndSet(snapshot, status, payload) {
      const allowed = (snapshot.status === 'account_deletion_review_v1' && status === 'account_deletion_processing_v1') ||
        (snapshot.status === 'account_deletion_processing_v1' && status === 'account_deletion_completed_v1') ||
        (snapshot.status === 'account_deletion_completed_v1' && status === 'account_deletion_completed_v1');
      if (!allowed) throw Error('fulfillment_transition_rejected');
      const result = await rows({ text: FULFILLMENT_CAS_SQL,
        values: [status, JSON.stringify(payload), snapshot.id, snapshot.status, JSON.stringify(snapshot.payload), snapshot.created_at] });
      if (result.length > 1) throw Error('fulfillment_storage_invalid');
      return result[0] ?? null;
    },
  };
}

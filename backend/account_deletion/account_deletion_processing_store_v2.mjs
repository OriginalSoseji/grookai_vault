// Private jobs-store adapter. No client/environment initialization and no destructive SQL.
export const REVIEW_CAS_SQL = `update public.jobs set status='account_deletion_review_v1',payload=$1::jsonb
 where id=$2::uuid and name=$3 and status='account_deletion_requested_v1'
 and payload=$4::jsonb and attempts=0 and max_attempts=0 and created_at=$5::timestamptz
 returning id,name,payload,status,attempts,max_attempts,created_at`;
export function createDeletionProcessingStoreV2(query) {
  if (typeof query !== 'function') throw Error('private_query_adapter_required');
  return {
    async find(id) {
      const result = await query({ text: 'select id,name,payload,status,attempts,max_attempts,created_at from public.jobs where id=$1::uuid', values: [id] });
      if (result.rows.length > 1) throw Error('request_record_conflict');
      return result.rows[0] ?? null;
    },
    async compareAndSetReview(snapshot, payload) {
      const result = await query({ text: REVIEW_CAS_SQL, values: [JSON.stringify(payload), snapshot.id, snapshot.name, JSON.stringify(snapshot.payload), snapshot.created_at] });
      if (result.rows.length > 1) throw Error('review_storage_invalid');
      return result.rows[0] ?? null;
    },
  };
}

import { requestIdForSubject } from './account_deletion_request_v1.mjs';
import { targetFingerprint } from './account_deletion_policy_v1.mjs';
import { PROCESSING_PLAN_VERSION, digest, storageAttributionV2, processingDecisionV2, referenceDispositionV2 } from './account_deletion_processing_policy_v2.mjs';
export const REFERENCE_CATALOG_SQL = `select n.nspname as schema_name,c.relname as table_name,a.attname as column_name,
 not a.attnotnull as nullable,case con.confdeltype when 'a' then 'NO ACTION' when 'r' then 'RESTRICT' when 'c' then 'CASCADE' when 'n' then 'SET NULL' when 'd' then 'SET DEFAULT' end as delete_action,
 con.conname as constraint_name,cardinality(con.conkey) as key_columns,
 (select attname from pg_attribute where attrelid=con.confrelid and attnum=con.confkey[1]) as foreign_column
 from pg_constraint con join pg_class c on c.oid=con.conrelid join pg_namespace n on n.oid=c.relnamespace
 join unnest(con.conkey) with ordinality ck(attnum,ord) on true join pg_attribute a on a.attrelid=c.oid and a.attnum=ck.attnum
 where con.contype='f' and con.confrelid='auth.users'::regclass
 order by n.nspname,c.relname,a.attname,con.conname`;
export function quotePlanningIdentifier(value) {
  if (typeof value !== 'string' || !/^[a-z_][a-z0-9_]{0,62}$/.test(value)) throw Error('unsupported_reference_identifier');
  return '"' + value + '"';
}
export function createDeletionPlanningWorkerV2({ openReadOnlyClient, clock = () => Date.now() }) {
  if (typeof openReadOnlyClient !== 'function') throw Error('read_only_client_factory_required');
  return { async plan({ subjectId, requestId }) {
    if (await requestIdForSubject(subjectId) !== requestId) throw Error('request_target_binding_rejected');
    subjectId = subjectId.toLowerCase();
    const started = clock(); const client = await openReadOnlyClient(); let transaction = false;
    const query = async (text, values = []) => {
      const remaining = 60000 - (clock() - started);
      if (remaining <= 0) throw Error('planning_deadline_exceeded');
      return client.query({ text, values, query_timeout: Math.min(remaining, 60000) });
    };
    try {
      if (!client.connection?.stream?.encrypted || client.connection.stream.authorized !== true) throw Error('verified_TLS_required');
      const connection = client.connectionParameters;
      if (connection?.host !== 'db.ycdxbpibncqcchqiihfz.supabase.co' || Number(connection.port) !== 5432 ||
          connection.database !== 'postgres' || connection.user !== 'postgres' ||
          client.connection.stream.servername !== connection.host) throw Error('canonical_TLS_target_required');
      const start = (await query("select current_database() as database,current_user as role,current_setting('default_transaction_read_only') as startup_read_only,current_setting('transaction_read_only') as read_only")).rows[0];
      if (start?.database !== 'postgres' || start.role !== 'postgres' || start.startup_read_only !== 'on' || start.read_only !== 'on') throw Error('startup_read_only_required');
      await query('begin isolation level repeatable read read only'); transaction = true;
      const sanity = (await query('select (select count(*) from public.card_prints)::text as cards,(select count(*) from public.sets)::text as sets,(select count(*) from public.card_print_traits)::text as traits')).rows[0];
      if (!sanity || !['cards','sets','traits'].every(k => /^\d+$/.test(String(sanity[k]))) || BigInt(sanity.cards) < 40000n || BigInt(sanity.sets) < 150n || BigInt(sanity.traits) < 5000n) throw Error('canonical_maturity_required');
      const ledger = (await query('select version::text from supabase_migrations.schema_migrations order by version')).rows.map(x => x.version);
      if (!ledger.length || new Set(ledger).size !== ledger.length || ledger.some(x => !/^\d+$/.test(x))) throw Error('migration_ledger_required');
      const user = (await query('select deleted_at is not null as soft_deleted from auth.users where id=$1::uuid', [subjectId])).rows;
      if (user.length > 1 || (user.length === 1 && typeof user[0].soft_deleted !== 'boolean')) throw Error('auth_inventory_invalid');
      const catalog = (await query(REFERENCE_CATALOG_SQL)).rows;
      if (!catalog.length || catalog.length > 512 || !catalog.some(x => x.schema_name === 'auth') || !catalog.some(x => x.schema_name === 'public')) throw Error('reference_catalog_coverage_rejected');
      const seen = new Set(); const references = [];
      for (const row of catalog) {
        if (Number(row.key_columns) !== 1 || row.foreign_column !== 'id') throw Error('unsupported_reference_review_required');
        const key = row.schema_name + '.' + row.table_name + '.' + row.column_name + ':' + row.constraint_name;
        if (seen.has(key)) throw Error('duplicate_reference_catalog_entry'); seen.add(key);
        const result = (await query(`select count(*)::text as row_count from ${quotePlanningIdentifier(row.schema_name)}.${quotePlanningIdentifier(row.table_name)} where ${quotePlanningIdentifier(row.column_name)}=$1::uuid`, [subjectId])).rows[0];
        if (!/^\d+$/.test(String(result?.row_count)) || BigInt(result.row_count) > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('reference_count_invalid');
        references.push({ ...row, row_count: Number(result.row_count), ...referenceDispositionV2(row) });
      }
      const objects = (await query(`select to_jsonb(o) as object from storage.objects o where owner=$1::uuid or owner_id=$1::text or (bucket_id='profile-media' and name like ('profiles/'||$1::text||'/%')) or name like ($1::text||'/%') order by bucket_id,name limit 1001`, [subjectId])).rows.map(x => x.object);
      const storage = storageAttributionV2(objects, subjectId);
      const binder = (await query("select count(*)::text as row_count from public.binders where owner_user_id=$1::uuid and lifecycle in ('active','archived')", [subjectId])).rows[0];
      if (!/^\d+$/.test(String(binder?.row_count)) || BigInt(binder.row_count) > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('binder_count_invalid');
      const activeOwnedBinders = Number(binder.row_count);
      const plan = { version: PROCESSING_PLAN_VERSION, request_id: requestId, request_ticket_hash: digest(requestId),
        target_fingerprint: targetFingerprint(subjectId), target_exists: user.length === 1, target_soft_deleted: user[0]?.soft_deleted === true,
        reference_catalog_sha256: digest(catalog), migration_ledger_sha256: digest(ledger), migration_ledger_count: ledger.length,
        references, storage, active_owned_binders: activeOwnedBinders,
        decision: processingDecisionV2({ references, activeOwnedBinders, storage, targetExists: user.length === 1, targetSoftDeleted: user[0]?.soft_deleted === true }),
        boundaries: { read_only: true, destructive_executor_implemented: false, retention_periods_specified: false, raw_target_or_storage_paths_in_artifact: false } };
      plan.plan_sha256 = digest(plan);
      await query('rollback'); transaction = false;
      return plan;
    } finally {
      if (transaction) { try { await client.query('rollback'); } catch {} }
      await client.end();
    }
  } };
}

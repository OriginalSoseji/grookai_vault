import fs from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import { deletionPlanningDatabaseConfigV2 } from '../../backend/account_deletion/account_deletion_planning_tls_v2.mjs';
import { createDeletionPlanningWorkerV2 } from '../../backend/account_deletion/account_deletion_processing_plan_v2.mjs';
import { createDeletionReviewProcessorV2 } from '../../backend/account_deletion/account_deletion_processing_v2.mjs';
import { createDeletionProcessingStoreV2, REVIEW_CAS_SQL } from '../../backend/account_deletion/account_deletion_processing_store_v2.mjs';
import { createDeletionFulfillmentV1 } from '../../backend/account_deletion/account_deletion_fulfillment_v1.mjs';
import { createDeletionFulfillmentStoreV1, OPEN_REQUESTS_SQL, FULFILLMENT_CAS_SQL } from '../../backend/account_deletion/account_deletion_fulfillment_store_v1.mjs';
import { requestIdForSubject } from '../../backend/account_deletion/account_deletion_request_v1.mjs';
const MODES = new Set(['queue','plan','review','claim','readback','complete','confirm']);
const MUTATIONS = new Set(['review','claim','complete','confirm']);
const FIND_SQL = 'select id,name,payload,status,attempts,max_attempts,created_at from public.jobs where id=$1::uuid';
const SQL = new Set([FIND_SQL, OPEN_REQUESTS_SQL, REVIEW_CAS_SQL, FULFILLMENT_CAS_SQL]);
export function parseFulfillmentArgsV1(argv) {
  const args = {};
  for (const item of argv) {
    if (['--help','--connect','--apply'].includes(item)) {
      const key = item.slice(2);if (Object.hasOwn(args,key)) throw Error('duplicate_operator_argument');args[key] = true;continue;
    }
    const match = /^--(mode|packet|expected-packet-sha256)=(.+)$/.exec(item);
    if (!match || Object.hasOwn(args,match[1])) throw Error('invalid_operator_argument');args[match[1]] = match[2];
  }
  if (args.help) return { help: true };
  args.mode ??= 'queue';
  if (!MODES.has(args.mode) || (args.apply && !MUTATIONS.has(args.mode))) throw Error('invalid_operator_mode');
  return args;
}
export async function admitFulfillmentInputV1(args, environment, readFile = path => {
  const stat = fs.statSync(path);if (!stat.isFile() || stat.size > 1048576) throw Error('private_packet_size_rejected');
  return fs.readFileSync(path);
}) {
  if (!args.connect) return { dryRun: true, mode: args.mode, connects: 0, writes: 0 };
  let packet;
  if (args.mode !== 'queue') {
    if (!args.packet) throw Error('private_packet_required');
    const bytes = readFile(args.packet);
    if (bytes.length > 1048576) throw Error('private_packet_size_rejected');
    const sha = createHash('sha256').update(bytes).digest('hex');
    packet = JSON.parse(bytes.toString('utf8'));
    if (packet?.version !== 1 || packet.project_ref !== 'ycdxbpibncqcchqiihfz' ||
        await requestIdForSubject(packet.subjectId) !== packet.requestId) throw Error('private_packet_binding_rejected');
    if (MUTATIONS.has(args.mode) && (!args.apply || args['expected-packet-sha256'] !== sha ||
        environment.GROOKAI_DELETION_PRIVATE_STORE_ACK !== sha)) throw Error('exact_private_store_ack_required');
  }
  const config = deletionPlanningDatabaseConfigV2(environment.SUPABASE_DB_URL);
  return { dryRun: false, mode: args.mode, packet, config, mutatingPrivateStore: MUTATIONS.has(args.mode) };
}
export async function main(argv = process.argv.slice(2), environment = process.env) {
  const args = parseFulfillmentArgsV1(argv);
  if (args.help) {
    console.log('Private operator fulfillment: --mode=queue|plan|review|claim|readback|complete|confirm --connect [--packet=PRIVATE_JSON] [--apply --expected-packet-sha256=SHA]. Default is offline dry-run. No Auth deletion,Storage removal,provider operation or message is executed. Production use requires separate exact authorization.');return;
  }
  const input = await admitFulfillmentInputV1(args, environment);
  if (input.dryRun) { console.log(JSON.stringify(input));return; }
  const { Client } = createRequire(import.meta.url)('pg');
  const clients = new Set();
  async function open(readOnly) {
    const config = readOnly ? input.config : { ...input.config,
      options: '-c statement_timeout=60000 -c lock_timeout=5000', application_name: 'grookai_account_deletion_private_fulfillment_v1' };
    const client = new Client(config);clients.add(client);
    const end = client.end.bind(client);client.end = async () => { clients.delete(client);await end(); };
    await client.connect();
    if (!client.connection.stream.encrypted || client.connection.stream.authorized !== true) throw Error('verified_TLS_required');
    return client;
  }
  try {
    const client = await open(!input.mutatingPrivateStore);
    const query = async statement => {
      if (!SQL.has(statement.text) || (!input.mutatingPrivateStore && [REVIEW_CAS_SQL,FULFILLMENT_CAS_SQL].includes(statement.text))) throw Error('operator_statement_scope_rejected');
      return client.query({ ...statement, query_timeout: 60000 });
    };
    const store = createDeletionFulfillmentStoreV1(query);
    const planner = createDeletionPlanningWorkerV2({ openReadOnlyClient: () => open(true) });
    const packet = input.packet;
    const api = createDeletionFulfillmentV1({ store, independentReadback: async ({ subjectId,requestId }) => ({
      snapshot: await planner.plan({ subjectId,requestId }), account_data_review: packet.accountDataReview,
    }) });
    let result;
    if (args.mode === 'queue') result = await api.queue(25);
    if (args.mode === 'plan' || args.mode === 'readback') result = await planner.plan(packet);
    if (args.mode === 'review') result = await createDeletionReviewProcessorV2({ store: createDeletionProcessingStoreV2(query), planner })
      .processForReview({ subjectId: packet.subjectId, requestId: packet.requestId, recordReview: true });
    if (args.mode === 'claim') result = await api.claim({ ...packet, plan: await planner.plan(packet) });
    if (args.mode === 'complete') result = await api.complete(packet);
    if (args.mode === 'confirm') result = await api.recordConfirmation({ requestId: packet.requestId,
      caseId: packet.reviewedCase?.case_id, deliveryReceiptSha256: packet.deliveryReceiptSha256 });
    console.log(JSON.stringify({ mode: args.mode, result }));
  } finally {
    for (const client of clients) await client.end().catch(() => {});
  }
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch(() => { console.error(JSON.stringify({ error: 'account_deletion_operator_failed', no_automatic_retry: true }));process.exitCode = 1; });
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {gunzipSync,gzipSync} from 'node:zlib';
import {parseArgs} from 'node:util';
import {contractsDriftDatabaseConfigV1} from '../contracts/drift_audit_database_config_v1.mjs';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {VERSION,PROJECT,readJapaneseHolofoilLinkSchemaV1,readJapaneseHolofoilLinkStateV1,assertJapaneseHolofoilLinkSchemaV1,
  assertJapaneseHolofoilLinkFactsV1,freezeJapaneseHolofoilLinkPlanV1,assertJapaneseHolofoilLinkPlanV1,classifyJapaneseHolofoilLinkStateV1,
  protectedJapaneseHolofoilLinkStateV1} from '../../backend/pricing/japanese_existing_review_holofoil_links_v1.mjs';

const {values} = parseArgs({options: {
  mode: {type:'string'}, 'env-file': {type:'string'}, output: {type:'string'}, plan: {type:'string'}
}});
assert.ok(['prepare','preflight','readback'].includes(values.mode), 'Only read-only preparation/preflight/readback are admitted');
assert.ok(values['env-file'] && values.output, 'Explicit env file and new output pathname required');
assert.ok(!fs.existsSync(values.output), 'Preserve existing receipts; choose a new output');
assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED, '0', 'Verified TLS required');
const req = createRequire(new URL('../../backend/package.json',import.meta.url));
const {Client} = req('pg'), env = req('dotenv').parse(fs.readFileSync(values['env-file']));
assert.equal(new URL(env.SUPABASE_URL).hostname, PROJECT + '.supabase.co');
const config = fs.readFileSync(new URL('../../supabase/config.toml', import.meta.url), 'utf8');
assert.ok(config.includes(`project_id = "${PROJECT}"`) || config.includes(`project_ref = "${PROJECT}"`), 'CLI project route mismatch');
const client = new Client(contractsDriftDatabaseConfigV1(env.SUPABASE_DB_URL));
const receipt = {version:VERSION,mode:values.mode,project_ref:PROJECT,started_at:new Date().toISOString(),
  production_writes:0,publication_performed:false,execution_authorized:false};
let begun = false, plan;
try {
  if (values.mode !== 'prepare') {
    assert.ok(values.plan, 'Exact plan required');
    plan = assertJapaneseHolofoilLinkPlanV1(JSON.parse(gunzipSync(fs.readFileSync(values.plan))));
  }
  await client.connect();
  assert.equal(client.connection.stream.authorized, true);
  await client.query('begin isolation level repeatable read read only'); begun = true;
  await client.query("set local timezone='UTC'");
  receipt.sanity = (await client.query(`select current_setting('transaction_read_only') read_only,
    (select count(*)::int from public.card_prints) card_prints,(select count(*)::int from public.sets) sets,
    (select count(*)::int from public.card_print_traits) card_print_traits`)).rows[0];
  assert.equal(receipt.sanity.read_only,'on');
  assert.ok(receipt.sanity.card_prints>=40000 && receipt.sanity.sets>=150 && receipt.sanity.card_print_traits>=5000, 'Environment mismatch');
  const schema = assertJapaneseHolofoilLinkSchemaV1(await readJapaneseHolofoilLinkSchemaV1(client));
  const state = await readJapaneseHolofoilLinkStateV1(client);
  receipt.facts = assertJapaneseHolofoilLinkFactsV1(state,{fresh:values.mode!=='readback'});
  if (values.mode === 'prepare') {
    plan = freezeJapaneseHolofoilLinkPlanV1({schema,state,observedAt:new Date().toISOString()});
  } else {
    assert.equal(hash(schema),hash(plan.schema),'Schema changed');
    assert.equal(hash(protectedJapaneseHolofoilLinkStateV1(state)),hash(protectedJapaneseHolofoilLinkStateV1(plan.state_before)), 'Protected/source state changed; prepare a new plan');
  }
  receipt.plan_fingerprint = plan.fingerprint;
  receipt.code_fingerprint = plan.code_fingerprint;
  receipt.observed_state = classifyJapaneseHolofoilLinkStateV1(plan,state);
  if (values.mode === 'readback') assert.equal(receipt.observed_state,'exact','No exact durable result');
  await client.query('rollback'); begun = false; receipt.rolled_back = true;
  if (values.mode === 'prepare') {
    receipt.plan_file = values.output + '.plan.json.gz';
    fs.writeFileSync(receipt.plan_file,gzipSync(Buffer.from(JSON.stringify(plan)),{level:9}),{flag:'wx',mode:0o600});
  }
} catch (error) {
  receipt.error = {message:error.message,code:error.code};process.exitCode = 1;
} finally {
  if (begun) await client.query('rollback').catch(()=>{});
  await client.end().catch(()=>{});receipt.finished_at=new Date().toISOString();
  fs.writeFileSync(values.output,JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
  console.log(JSON.stringify({mode:receipt.mode,plan_fingerprint:receipt.plan_fingerprint,
    observed_state:receipt.observed_state,production_writes:0,error:receipt.error}));
}

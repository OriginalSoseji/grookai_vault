import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash,X509Certificate} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';

const PROJECT='ycdxbpibncqcchqiihfz',VERSION='JAPANESE_EXISTING_REVIEW_HOLOFOIL_LINKS_V1';
const repo=fileURLToPath(new URL('../../',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const same=(a,b,reason)=>assert.equal(hash(a),hash(b),reason);
const digest=value=>assert.match(value,/^[a-f0-9]{64}$/);
export const JAPANESE_HOLOFOIL_LINK_REQUIRED_CHECKS_V1=Object.freeze([
  ['Audit browser repairs (account-recovery)',15368],['Audit browser repairs (card-images)',15368],
  ['Audit browser repairs (compare)',15368],['Audit browser repairs (search-a11y)',15368],
  ['Canonical Samsung visual and accessibility gates',15368],['CodeQL',57789],
  ['Flutter CI golden-windows',15368],['binder-rollout-windows',15368],['drift-gate',15368],
  ['runtime-protection',15368],['scan',15368],['test',15368],['grookai exact-head owner review',6053432]
].map(([context,app_id])=>Object.freeze({context,app_id})));
const checkOrder=checks=>[...checks].sort((a,b)=>a.context.localeCompare(b.context));
function sealed(value,version) {
  assert.equal(value?.version,version);const {fingerprint,...body}=value;
  assert.notEqual(value.test_fixture,true,'Test evidence cannot admit production');
  assert.equal(hash(body),fingerprint,'Qualification/decision document changed');return value;
}
function window(value,now,maxAge) {
  const start=Date.parse(value.issued_at),end=Date.parse(value.expires_at);
  assert.ok(Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end&&end>start&&end-start<=maxAge,'Expired or invalid decision/qualification window');
}

export function japaneseHolofoilPriceLinkProductionConfigV1(connectionString,{readOnly=true}={}) {
  assert.notEqual(process.env.NODE_TLS_REJECT_UNAUTHORIZED,'0','Verified TLS required');
  let url;try{url=new URL(connectionString);}catch{throw Error('JAPANESE_HOLOFOIL_LINK_DATABASE_ROUTE_REJECTED');}
  assert.ok(['postgres:','postgresql:'].includes(url.protocol)&&url.hostname===`db.${PROJECT}.supabase.co`
    &&(!url.port||url.port==='5432')&&url.pathname==='/postgres'&&url.username==='postgres'&&url.password&&!url.hash,'JAPANESE_HOLOFOIL_LINK_DATABASE_ROUTE_REJECTED');
  assert.ok([...url.searchParams].every(([key,value])=>key==='sslmode'&&['require','verify-ca','verify-full'].includes(value))&&url.searchParams.getAll('sslmode').length<=1,'JAPANESE_HOLOFOIL_LINK_DATABASE_OPTIONS_REJECTED');
  const ca=fs.readFileSync(new URL('../../scripts/contracts/certs/supabase-prod-ca-2021.crt',import.meta.url));
  assert.equal(sha(ca),'700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7');
  const certificate=new X509Certificate(ca);assert.ok(certificate.ca&&Date.now()>=Date.parse(certificate.validFrom)&&Date.now()<Date.parse(certificate.validTo));
  return {host:url.hostname,port:5432,user:'postgres',database:'postgres',password:decodeURIComponent(url.password),
    ssl:{ca:ca.toString('utf8'),rejectUnauthorized:true,servername:url.hostname},
    options:`-c default_transaction_read_only=${readOnly?'on':'off'} -c statement_timeout=45000 -c lock_timeout=5000`,
    application_name:'japanese_existing_review_holofoil_links_v1',connectionTimeoutMillis:15000,query_timeout:50000};
}

export function assertJapaneseHolofoilPriceLinkClientV1(c) {
  const p=c.connectionParameters;
  assert.equal(p.host,`db.${PROJECT}.supabase.co`);assert.equal(Number(p.port),5432);
  assert.equal(p.user,'postgres');assert.equal(p.database,'postgres');assert.equal(p.ssl?.rejectUnauthorized,true);
  assert.equal(sha(p.ssl.ca),'700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7');
  assert.equal(c.connection?.stream?.encrypted,true);assert.equal(c.connection.stream.authorized,true);
}

export function assertJapaneseHolofoilPriceLinkAuthorityV1(authority,{plan,mode,codeFingerprint,now=Date.now()}) {
  sealed(authority,'JAPANESE_HOLOFOIL_PRICE_LINK_EXECUTION_AUTHORITY_V1');
  assert.equal(authority.status,'explicit_founder_approval');assert.equal(authority.project_ref,PROJECT);
  assert.equal(authority.programme,VERSION);assert.equal(authority.plan_fingerprint,plan.fingerprint);
  assert.equal(authority.code_fingerprint,codeFingerprint);same(authority.expected,plan.expected);
  same(authority.boundaries,plan.boundaries);same(authority.modes,['rollback','apply']);assert.ok(authority.modes.includes(mode));
  assert.equal(authority.scoped_preflight_ack_authorized,true);digest(authority.owner_decision_sha256);
  window(authority,now,24*3600000);
}
export function assertJapaneseHolofoilPriceLinkRollbackV1(receipt,{plan,codeFingerprint,authorityFingerprint,now=Date.now()}) {
  assert.equal(receipt?.version,VERSION);assert.equal(receipt.environment,'production');assert.equal(receipt.project_ref,PROJECT);
  assert.equal(receipt.mode,'rollback');assert.equal(receipt.plan_fingerprint,plan.fingerprint);
  assert.equal(receipt.code_fingerprint,codeFingerprint);assert.equal(receipt.authority_fingerprint,authorityFingerprint);
  assert.equal(receipt.committed,false);assert.equal(receipt.commit_uncertain,false);assert.equal(receipt.rollback_proven,true);
  assert.equal(receipt.independent_readback?.state,'before');assert.equal(receipt.independent_readback?.separate_connection,true);
  assert.equal(receipt.before_state_fingerprint,receipt.rollback_state_fingerprint);same(receipt.writes,plan.expected);
  const age=now-Date.parse(receipt.finished_at);assert.ok(Number.isFinite(age)&&age>=0&&age<3600000,'Fresh actual same-plan production rollback required');
}

// Parse existing evidence, never manufacture acceptance. Each receipt remains
// byte-bound and is re-read before DML/commit. Missing qualification stays closed.
export function readJapaneseHolofoilPriceLinkAdmissionV1(file,{plan,codeFingerprint,now=Date.now()}) {
  assert.ok(file,'JAPANESE_HOLOFOIL_LINK_EXECUTION_ADMISSION_REQUIRED');
  const original=fs.readFileSync(file),admission=sealed(JSON.parse(original),'JAPANESE_HOLOFOIL_PRICE_LINK_RELEASE_ADMISSION_V1');
  assert.equal(admission.project_ref,PROJECT);assert.equal(admission.programme,VERSION);
  assert.equal(admission.code_fingerprint,codeFingerprint);assert.equal(admission.schema_fingerprint,hash(plan.schema));
  assert.equal(admission.registry_fingerprint,plan.raw.payload.registry_fingerprint);window(admission,now,24*3600000);
  const bound=[{file,sha256:sha(original)}],read=name=>{
    const descriptor=admission.receipts?.[name];assert.ok(descriptor?.file,`Missing ${name} qualification`);digest(descriptor.sha256);
    const bytes=fs.readFileSync(descriptor.file);assert.equal(sha(bytes),descriptor.sha256,`${name} receipt changed`);
    bound.push({file:descriptor.file,sha256:descriptor.sha256});return JSON.parse(bytes);
  };
  const source=read('source');assert.equal(source.version,'JAPANESE_HOLOFOIL_PRICE_LINK_SOURCE_RELEASE_V1');
  assert.equal(source.code_fingerprint,codeFingerprint);assert.match(source.source_commit,/^[a-f0-9]{40}$/);
  assert.equal(source.normal_command,'npm run shipcheck');assert.equal(source.normal_exit_code,0);
  assert.equal(source.normal_source_commit,source.source_commit);digest(source.normal_log_sha256);
  const normalLog=admission.receipts.normal_log;assert.ok(normalLog?.file);digest(normalLog.sha256);
  const log=fs.readFileSync(normalLog.file);assert.equal(sha(log),normalLog.sha256);assert.equal(normalLog.sha256,source.normal_log_sha256);
  bound.push(normalLog);
  const hosted=read('hosted');assert.equal(hosted.repository,'OriginalSoseji/grookai_vault');
  assert.equal(hosted.released_commit,source.source_commit);assert.equal(hosted.checked_tree,hosted.released_tree);
  assert.match(hosted.released_tree,/^[a-f0-9]{40}$/);assert.match(hosted.checked_commit,/^[a-f0-9]{40}$/);
  same(checkOrder(hosted.required_checks),checkOrder(JAPANESE_HOLOFOIL_LINK_REQUIRED_CHECKS_V1),'Exact thirteen App-bound required checks needed');
  assert.equal(hosted.protection_strict,true);
  for(const required of hosted.required_checks){
    const runs=hosted.check_runs.filter(c=>c.name===required.context&&c.app?.id===required.app_id&&c.head_sha===hosted.checked_commit);
    assert.equal(runs.length,1,'Exact required App-bound check missing/ambiguous');assert.equal(runs[0].status,'completed');assert.equal(runs[0].conclusion,'success');assert.ok(runs[0].id>0);
  }
  assert.equal(hosted.protected_main_contains_source,true);assert.equal(hosted.normal_merge_verified,true);
  const schema=read('schema');assert.equal(schema.project_ref,PROJECT);assert.equal(schema.production_read_only,true);
  same([...schema.schemas].sort(),['auth','extensions','public','storage']);same(schema.ledger,plan.schema.ledger);
  assert.ok(schema.canonical_definitions&&schema.owned_definitions&&schema.canonical_security&&schema.owned_security);
  for(const field of ['canonical_definitions','owned_definitions','canonical_security','owned_security']){
    same(Object.keys(schema[field]).sort(),['auth','extensions','public','storage']);
    for(const entry of Object.values(schema[field])){
      digest(entry.sha256);assert.ok(Number.isInteger(entry.bytes)&&entry.bytes>0,'Empty schema/security evidence');
      assert.ok(Number.isInteger(entry.object_count)&&entry.object_count>0,'Empty schema/security inventory');
    }
  }
  same(schema.canonical_definitions,schema.owned_definitions,'Full schema definition qualification mismatch');
  same(schema.canonical_security,schema.owned_security,'Full raw security qualification mismatch');
  assert.equal(schema.selected_schema_fingerprint,hash(plan.schema));
  const local=read('local');assert.equal(local.version,VERSION);assert.equal(local.environment,'local_qualification');
  assert.equal(local.code_fingerprint,codeFingerprint);assert.equal(local.registry_fingerprint,admission.registry_fingerprint);
  assert.equal(local.schema_fingerprint,admission.schema_fingerprint);assert.equal(local.production_connections,0);assert.equal(local.production_writes,0);
  assert.equal(local.real_auth_or_owner_fixtures,0);assert.equal(local.full_owned_clone_qualified,true);
  for(const name of ['rollback','duplicate_fault_rollback','protected_fault_rollback','inactive_collision','partial_collision','audit_collision','durable_apply','independent_readback','zero_write_repeat','all_table_sequence_conservation'])assert.equal(local.cases[name],true,`Unqualified ${name}`);
  const closure=read('closure');assert.equal(closure.project_ref,PROJECT);assert.equal(closure.production_ledger,525);
  assert.equal(closure.catalog523_accepted,true);assert.equal(closure.retention524_accepted,true);
  assert.equal(closure.current_api_data_security_accepted,true);assert.equal(closure.original_controls_or_explicit_owner_holds_verified,true);
  const age=now-Date.parse(closure.verified_at);assert.ok(Number.isFinite(age)&&age>=0&&age<3600000,'Fresh independently verified current closure required');
  const git=(...args)=>execFileSync('git',args,{cwd:repo,encoding:'utf8',maxBuffer:16*1024*1024}).trim();
  assert.equal(git('rev-parse','HEAD'),source.source_commit,'Use exact released source');
  assert.equal(git('rev-parse','HEAD^{tree}'),hosted.released_tree);assert.equal(git('status','--porcelain','--untracked-files=all'),'','Clean released source required');
  return {fingerprint:admission.fingerprint,source_commit:source.source_commit,bound_files:bound};
}

export function readJapaneseHolofoilPriceLinkAuthorityV1(file,options) {
  const bytes=fs.readFileSync(file),authority=JSON.parse(bytes);
  assertJapaneseHolofoilPriceLinkAuthorityV1(authority,options);
  assert.ok(authority.original_decision_file);const decision=fs.readFileSync(authority.original_decision_file);
  assert.equal(sha(decision),authority.owner_decision_sha256,'Original owner decision changed');assert.ok(decision.length>0);
  return {authority,bound_files:[{file,sha256:sha(bytes)},{file:authority.original_decision_file,sha256:sha(decision)}]};
}
export function revalidateJapaneseHolofoilPriceLinkFilesV1(files) {
  for(const file of files)assert.equal(sha(fs.readFileSync(file.file)),file.sha256,'Frozen execution input changed');
}

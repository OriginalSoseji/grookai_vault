import '../../backend/env.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import pg from 'pg';
import {classifyDriftSeverityBucketV1,summarizeDriftAuditRowsV1} from './run_drift_audit_v1.mjs';
import {contractsDriftDatabaseConfigV1,executeReadOnlyContractsDriftV1} from './drift_audit_database_config_v1.mjs';
import {observeContractsDriftPhasesV1} from './observe_drift_phases_v1.mjs';

export async function runHostedDriftAuditV1(connectionString=process.env.SUPABASE_DB_URL) {
  const config=contractsDriftDatabaseConfigV1(connectionString);
  console.log(JSON.stringify({target:'REMOTE',project_ref:'ycdxbpibncqcchqiihfz',supabase_url:'https://ycdxbpibncqcchqiihfz.supabase.co',database_host:config.host,database:config.database,verified_tls_required:true,read_only_required:true}));
  const sql=await fs.readFile(new URL('./drift_audit_v1.sql',import.meta.url),'utf8');
  const {rows,transport}=await executeReadOnlyContractsDriftV1(observeContractsDriftPhasesV1(new pg.Client(config),sql),sql);
  return {summary:summarizeDriftAuditRowsV1(rows),transport,rows:rows.map(row=>({...row,gate_category:classifyDriftSeverityBucketV1(row.severity_bucket)}))};
}

export async function runHostedDriftAuditCliV1() {
  try {
    const result=await runHostedDriftAuditV1();
    console.log(JSON.stringify(result,null,2));
    if(result.summary.critical_fail_checks>0)process.exitCode=1;
  } catch(error) {
    console.error('contracts_drift_audit_failed:'+(/^[A-Z0-9_]{1,64}$/.test(error?.code??'')?error.code:'UNEXPECTED_ERROR'));
    process.exitCode=1;
  }
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  await runHostedDriftAuditCliV1();
}

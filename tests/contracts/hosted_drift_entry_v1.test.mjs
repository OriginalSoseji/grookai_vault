import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const entry of [['scripts/contracts/run_hosted_drift_audit_v1.mjs'],['scripts/contracts/run_drift_audit_v1.mjs','--hosted']])test('hosted CLI rejects loopback before credentials or SQL: '+entry[0],()=>{
 const secret='synthetic-not-a-real-credential',env={...process.env,SUPABASE_DB_URL:'postgresql://postgres:'+secret+'@127.0.0.1:1/postgres'};
 const result=spawnSync(process.execPath,entry,{cwd:root,env,encoding:'utf8',windowsHide:true,timeout:15000});assert.ifError(result.error);assert.equal(result.status,1);assert.match(result.stderr,/DRIFT_DATABASE_ROUTE_REJECTED/);assert.doesNotMatch(result.stdout+result.stderr,new RegExp(secret));
});
test('extra hosted arguments fail before using the local audit route',()=>{
 const result=spawnSync(process.execPath,['scripts/contracts/run_drift_audit_v1.mjs','--hosted','--unexpected'],{cwd:root,env:{...process.env,SUPABASE_DB_URL:'postgresql://postgres:synthetic@127.0.0.1:1/postgres'},encoding:'utf8',windowsHide:true,timeout:15000});assert.ifError(result.error);assert.equal(result.status,1);assert.match(result.stderr,/DRIFT_HOSTED_ARGUMENTS_REJECTED/);
});
test('workflow selects guarded hosted CLI while preserving the frozen package command and shared local preflight',()=>{
 const workflow=fs.readFileSync(root+'/.github/workflows/contracts-drift-gate.yml','utf8');assert.match(workflow,/name: Contracts Drift Gate/);assert.match(workflow,/run: npm run contracts:drift-audit -- --hosted/);
 const pkg=JSON.parse(fs.readFileSync(root+'package.json','utf8'));assert.equal(pkg.scripts['contracts:drift-audit'],'node scripts/contracts/run_drift_audit_v1.mjs');assert.equal(pkg.scripts['contracts:drift-audit:hosted'],undefined);
 const preflight=fs.readFileSync(root+'scripts/contracts/run_runtime_preflight_v1.mjs','utf8');assert.match(preflight,/import \{ runDriftAuditV1 \} from '.\/run_drift_audit_v1.mjs'/);assert.doesNotMatch(preflight,/runHostedDriftAudit/);
});

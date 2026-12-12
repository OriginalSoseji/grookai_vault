import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { runMtgCatalogSupervisorV1 } from '../audits/mtg_catalog_public_readonly_recovery_v1.mjs';
import { MTG_WORKER_SCHEMA_V1, mtgEvidenceHashV1 } from '../../backend/operations/mtg_worker_evidence_v1.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUTPUT = '/var/lib/grookai/mtg-catalog-supervisor';

import { checkMtgWorkerCapacityV1 } from '../../backend/operations/catalog_worker_capacity_v1.mjs';
export { checkMtgWorkerCapacityV1 };

function runtimePreflight(output) {
  const disk = fs.statfsSync(output);
  return checkMtgWorkerCapacityV1({ freeBytes: disk.bavail * disk.bsize,
    control: JSON.parse(fs.readFileSync('/var/lib/grookai/production-control-plane/current/live_control_plane_v1.json', 'utf8')) });
}

export function writeMtgWorkerReceiptV1(output, receipt) {
  const runDir = path.join(output, 'runs', receipt.run_id);
  fs.writeFileSync(path.join(runDir, 'worker_receipt.json'), JSON.stringify(receipt, null, 2), { flag: 'wx' });
  const pending = path.join(output, `${receipt.run_id}.pending`);
  fs.writeFileSync(pending, JSON.stringify(receipt, null, 2), { flag: 'wx' });
  fs.renameSync(pending, path.join(output, 'latest.json'));
}

export async function runMtgReadonlyWorkerV1({ output = OUTPUT, root = ROOT, execute = runMtgCatalogSupervisorV1, preflight = runtimePreflight, invocationId = process.env.INVOCATION_ID } = {}) {
  const started = new Date().toISOString();
  const runId = `${started.replace(/[:.]/g, '-')}-${randomUUID()}`;
  const runDir = path.join(output, 'runs', runId);
  fs.mkdirSync(runDir, { recursive: true });
  const systemdInvocationId = typeof invocationId === 'string' && /^[a-f0-9]{32}$/.test(invocationId) ? invocationId : null;
  let phase = 'invocation_identity';
  const receipt = { diagnostic_version:'MTG_READONLY_WORKER_DIAGNOSTICS_V1', systemd_invocation_id:systemdInvocationId, schema_version: MTG_WORKER_SCHEMA_V1, run_id: runId, started_at: started,
    producer_commit_sha: null, trigger: invocationId ? 'systemd' : 'operator',
    artifact_hashes: {}, status: 'running' };
  fs.writeFileSync(path.join(runDir, 'attempt.json'), JSON.stringify(receipt, null, 2), { flag: 'wx' });
  let finished = false;
  const finish = (status, error = null) => {
    if (finished) return;
    finished = true;
    for (const name of ['summary.json', 'run_plan.json', 'catalog_readback.json', 'runner_runs.json', 'failure.json']) {
      const file = path.join(runDir, name);
      if (fs.existsSync(file)) receipt.artifact_hashes[name] = mtgEvidenceHashV1(fs.readFileSync(file));
    }
    Object.assign(receipt, { status, completed_at: new Date().toISOString(), error, failure_stage:status==='failed'?phase:null, diagnostic_code:status==='failed'?'MTG_STAGE_'+phase.toUpperCase():null });
    writeMtgWorkerReceiptV1(output, receipt);
  };
  const interrupted = () => { finish('failed', { code: 'INTERRUPTED', detail: 'Worker received a termination signal.' }); process.exit(143); };
  process.once('SIGTERM', interrupted);
  process.once('SIGINT', interrupted);
  try {
    if (invocationId != null && systemdInvocationId === null) throw new Error('Invalid systemd invocation identifier');
    phase = 'runtime_identity';
    const sha = fs.readFileSync(path.join(root, 'RELEASE_COMMIT_SHA'), 'utf8').trim();
    if (!/^[a-f0-9]{40}$/.test(sha)) throw new Error('Immutable worker release SHA is invalid');
    receipt.producer_commit_sha = sha;
    phase = 'automation_mode';
    if (process.env.CATALOG_AUTOMATION_MODE !== 'shadow-only') throw new Error('Worker requires shadow-only mode');
    phase = 'resource_preflight';
    receipt.preflight = preflight(output);
    phase = 'readonly_supervisor';
    await execute(['--shadow-only', '--public-read-only', '--released-coverage', '--repository=OriginalSoseji/grookai_vault',
      `--as-of=${started.slice(0, 10)}`, '--max-sets=25', '--max-consecutive-failures=3', `--out-dir=${runDir}`]);
    phase = 'completion';
    finish('completed');
    return receipt;
  } catch (error) {
    const detail = phase === 'resource_preflight' && ['MTG background audit paused below the worker capacity target','MTG background audit requires fresh healthy launch-critical evidence'].includes(error?.message) ? error.message : ({invocation_identity:'Systemd invocation identity could not be verified.',runtime_identity:'Immutable runtime identity could not be verified.',automation_mode:'Shadow-only automation mode is required.',resource_preflight:'Worker resource or launch-health preflight failed.',readonly_supervisor:'Read-only MTG audit failed;inspect the source-bound saved artifacts.',completion:'Worker completion failed.'}[phase]);
    finish('failed', {code:'MTG_STAGE_'+phase.toUpperCase(),detail});
    throw error;
  } finally {
    process.removeListener('SIGTERM', interrupted);
    process.removeListener('SIGINT', interrupted);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw new Error('Scheduled read-only worker accepts no CLI arguments');
  runMtgReadonlyWorkerV1().catch(() => { console.error('MTG read-only worker failed; inspect its persisted receipt.'); process.exitCode = 1; });
}

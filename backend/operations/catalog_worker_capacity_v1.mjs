export function checkMtgWorkerCapacityV1({ now = new Date(), freeBytes, control } = {}) {
  const age = now.getTime() - Date.parse(control?.observed_at);
  if (!Number.isFinite(freeBytes) || freeBytes < 15_000_000_000) throw new Error('MTG background audit paused below the worker capacity target');
  if (control?.launch_status !== 'healthy' || !Number.isFinite(age) || age < -60_000 || age > 45 * 60_000) {
    throw new Error('MTG background audit requires fresh healthy launch-critical evidence');
  }
  return { free_bytes: freeBytes, launch_observed_at: control.observed_at, launch_status: control.launch_status };
}

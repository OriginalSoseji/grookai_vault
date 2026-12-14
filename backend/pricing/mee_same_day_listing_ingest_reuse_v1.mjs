// Recovered existing MEE behavior. This pure classifier grants no run authority.
const PACKAGE_ID = "MARKET-LISTING-NIGHTLY-PIPELINE-V2";
const ACCEPTED_OUTCOMES = new Set(["completed", "completed_no_results"]);
const REQUIRED_FALSE_BOUNDARIES = [
  "public_pricing_writes", "app_visible_pricing_writes", "canonical_identity_writes", "vault_writes", "deletes",
];

function asDate(value) {
  if (!(value instanceof Date) && (typeof value !== "string" || !value.trim())) return null;
  const parsed = value instanceof Date ? value : new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function count(value) {
  if (typeof value !== "number" && !(typeof value === "string" && /^\d+$/.test(value))) return null;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null;
}

function nonemptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function object(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function utcDayBoundsV1(value) {
  const date = asDate(value);
  if (!date) throw new Error("A valid timestamp is required for UTC day bounds.");
  const day = date.toISOString().slice(0, 10);
  return {
    start: `${day}T00:00:00.000Z`,
    end: new Date(`${day}T00:00:00.000Z`).getTime() + 24 * 60 * 60 * 1000,
  };
}

export function classifySameDayListingIngestReuseV1(row, workerStartedAt) {
  const bounds = utcDayBoundsV1(workerStartedAt);
  const workerTime = asDate(workerStartedAt).getTime();
  const rowStartedAt = asDate(row?.started_at);
  const rowFinishedAt = asDate(row?.finished_at);
  const payload = object(row?.payload) ? row.payload : {};
  const child = object(payload.child_report) ? payload.child_report : {};
  const boundary = object(child.boundary) ? child.boundary : {};
  const sourceRun = object(child.source_acquisition_run) ? child.source_acquisition_run : {};
  const providerCount = count(child.provider_phase_count);
  const reasons = [];
  if (!nonemptyString(row?.id)) reasons.push("phase_run_id_missing_or_invalid");
  if (!nonemptyString(row?.run_key)) reasons.push("phase_run_key_missing_or_invalid");
  if (row?.pipeline !== "mee_nightly") reasons.push("wrong_pipeline");
  if (row?.phase !== "listing_ingest") reasons.push("wrong_phase");
  if (row?.status !== "succeeded") reasons.push("not_succeeded");
  if (count(row?.failed_count) !== 0) reasons.push("failed_count_missing_invalid_or_nonzero");
  if (!rowStartedAt) {
    reasons.push("invalid_started_at");
  } else if (rowStartedAt.getTime() < new Date(bounds.start).getTime() || rowStartedAt.getTime() >= bounds.end) {
    reasons.push("outside_worker_utc_day");
  }
  if (!rowFinishedAt) reasons.push("invalid_finished_at");
  if (rowStartedAt && rowFinishedAt && rowFinishedAt.getTime() < rowStartedAt.getTime()) reasons.push("finished_before_started");
  if ((rowStartedAt && rowStartedAt.getTime() > workerTime) || (rowFinishedAt && rowFinishedAt.getTime() > workerTime)) reasons.push("evidence_after_worker_start");
  if (child.package_id !== PACKAGE_ID) reasons.push("wrong_child_package");
  if (!ACCEPTED_OUTCOMES.has(child.outcome)) reasons.push("child_outcome_not_reusable");
  if (providerCount === null || providerCount < 1) reasons.push("provider_phase_not_proven");
  if (!nonemptyString(sourceRun.id) || !nonemptyString(sourceRun.run_key)) reasons.push("source_acquisition_run_missing_or_invalid");
  for (const key of REQUIRED_FALSE_BOUNDARIES) {
    if (boundary[key] !== false) reasons.push(`child_boundary_not_sealed:${key}`);
  }
  return {
    reusable: reasons.length === 0,
    reasons,
    evidence: reasons.length ? null : {
      phase_run_id: row.id, run_key: row.run_key, started_at: row.started_at, finished_at: row.finished_at,
      child_package_id: child.package_id, child_outcome: child.outcome,
      source_acquisition_run: sourceRun, provider_phase_count: providerCount,
    },
  };
}

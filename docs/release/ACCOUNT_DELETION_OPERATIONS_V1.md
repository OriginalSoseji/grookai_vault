# Account deletion operations for grookai vault

The grookai owner checks the private queue daily and follows each request
through confirmation. Keep the original request ID, due date and a verified
private contact together. A submission receipt means the request was received.
The account stays active until the separately approved work is done.

## Identify the request

- **In the app** — Use the authenticated request already recorded by
  `account-deletion-request`. Do not ask the collector to submit it again.
  Match the request ID to the subject in the trusted private case system.
  The queue deliberately omits subject IDs and contact details. Stop and
  escalate if the binding or private contact cannot be established.
- **By email** — Follow the [web instructions](../../apps/web/src/app/account/delete/page.tsx)
  for support@grookaivault.com. Verify ownership privately, confirm the
  requested scope and check for an existing in-app case. For **partial data
  deletion**, keep the account open and handle only the requested data through
  the authorized support process. For a whole-account request without a
  matching queue record, keep the ticket open for a verified manual handoff.
  Never invent a job, request ID or second customer submission.

Process requests within 30 days after ownership is verified. Track any
permitted retention and its reason privately. The queue calculates `dueAt`
from the original submission plus 30 days. Escalate approaching deadlines,
overdue cases and failed requests to the owner. Do not restart the clock
after a hold or another submission.

## Rehearse offline

From the repository root, these commands display help and check the default
offline behavior. The second command must report zero connections and writes.
It does not list live requests.

```powershell
node scripts/ops/account_deletion_fulfillment_v1.mjs --help
node scripts/ops/account_deletion_fulfillment_v1.mjs --mode=queue
```

Use the [fulfillment CLI](../../scripts/ops/account_deletion_fulfillment_v1.mjs)
for the private request workflow. The legacy `account_deletion_worker_v1.mjs`
and its disposable exercise cannot advance this queue or track confirmation.
Never substitute their apply command or a legacy plan hash for a case transition.

## Operator sequence

Every connected operation requires separate authority. The four write modes
only update the private request record. They never delete an account, modify
a collection, transfer ownership, erase files, call a provider or send email.

| Mode | Access | What to verify before proceeding |
| --- | --- | --- |
| `queue` | Read | Review the oldest 25 open requests, including pending confirmations. A full page can hide later requests. Escalate for a complete authorized inventory and reconcile the private case list. |
| `plan` | Read | Match the subject and receipt. Inspect lifecycle, Binders, data references, billing and Storage. Resolve holds separately and take a fresh plan before recording review. |
| `review` | Write | Only a `requested` row can advance to `needs_review`. Verify `reviewRecorded`, the returned decision and the recomputed plan hash against the reviewed plan. |
| `claim` | Write | Present the independently reviewed case once. The recorded and newly computed plans must match. Require acknowledgement of `processing` before separately authorized work begins. |
| `readback` | Read | After the approved work settles, take a new account snapshot. Reconcile indirect data and any retained history independently. This snapshot cannot prove a queue write succeeded. |
| `complete` | Write | Require the same claimed case, a fresh absence check and independent account-data evidence. Completion clears the stored subject ID and leaves a pending confirmation. Preserve the private case binding before this step. |
| `confirm` | Write | Send the notice through the approved support channel first. Record the actual delivery receipt for the same case. Verify the acknowledgement and sent status. |

A completed request with a pending notice stays in the queue. Resolve that
obligation without repeating deletion. Keep the contact only as permitted
by the approved retention decision.

## When to stop

Only `eligible_for_independent_hard_delete_review` can proceed to independent
hard-delete review. Eligibility alone grants no authority to act.

- Resolve active or archived owned Binders, billing, disputes and seller
  commitments through their existing processes before proceeding.
- For `soft_delete_and_anonymized_retention_required` or
  `dedicated_retention_review_required`, hold the case for a reviewed
  retention schedule and account-specific transformation plan. Do not force a hard delete. Financial records, audit history and shared data require
  explicit decisions about fields, retention periods and ownership.
- Stop on an absent or soft-deleted subject, uncertain Storage attribution,
  unclassified references or a policy mismatch. Escalate for reconciliation.
- On changed state, an unexpected decision, a failed transition or a missing
  acknowledgement, **do not retry automatically**. Preserve sanitized evidence
  and independently reconcile the private job and case before deciding how
  to recover. Never reset a review, replace an expected hash or infer success
  from the queue page. A case already under review needs independent resolution.

## Private inputs and evidence

Use a trusted operations environment. Never place the service key in Flutter,
browser code, command output, committed files or persistent evidence. Keep
subject IDs, contact details, object paths, credentials and raw case packets
out of permanent reports. Record fingerprints, counts, reviewed hashes,
decisions and sanitized acknowledgement evidence.

- `--connect` selects the authorized canonical route with verified TLS and
  the pinned CA. The CLI reads `SUPABASE_DB_URL` from the operator environment.
  The queue requires no packet. Each other connected mode needs a private
  `--packet` file of at most 1 MiB with `version` 1, canonical `project_ref`
  (`ycdxbpibncqcchqiihfz`), `subjectId` and the matching deterministic `requestId`.
- Each private write also requires `--apply`. The `--expected-packet-sha256`
  value and `GROOKAI_DELETION_PRIVATE_STORE_ACK` must both equal SHA-256 of
  the exact packet bytes for that step. Keep this digest separate from the
  account plan hash. Never carry acknowledgement over to another packet.
- For claim and completion, retain the exact same `reviewedCase` with
  `version` 1, `request_id`, a UUIDv4 `case_id`, `mode` of
  `reviewed_hard_delete`, `plan_sha256`, `account_data_plan_sha256`,
  `operator_review_receipt_sha256` and `retention_decision_sha256`.
  Each hash must identify actual reviewed evidence.
- For completion, bind `accountDataReview` version 1 to the same `request_id`,
  `case_id` and `account_data_plan_sha256`. Its `snapshot_sha256` is the new
  readback's `plan_sha256`. Require genuine `independent_review_receipt_sha256`
  evidence for both `account_data_reconciled` and `retained_history_qualified`
  before marking either true. Verify the reference catalog and migration
  ledger still match the claim. Incomplete evidence leaves the case open.
- For confirmation retain the original private subject binding, the same
  `reviewedCase.case_id` and the actual `deliveryReceiptSha256`. A queued or
  drafted message is insufficient.

## Storage and release acceptance

Before completing a case, require the live-subject Storage boundary in
`20261215190000_storage_live_auth_subject_boundary_v2.sql` and verification of
the deployed configuration. Its restrictive policies preserve existing
bucket and path rules and serialize authenticated writes with Auth deletion.

Under the separately authorized account plan, remove only the verified
target objects through the Storage API before Auth deletion. Check retained
versions and lifecycle behavior. After writes settle, verify Auth absence,
zero direct references, zero owned Storage objects and zero owned Binders.
A disabled account or missing profile is insufficient. Reconcile indirect
data separately and preserve unrelated records.

Before release, verify the exact schema ledger, permissions, runtime and
Storage settings. Use an approved disposable account to test the installed
app, private queue, fulfillment, independent readback and confirmation
delivery. Never use a real collector for a rehearsal. Local tests alone
cannot establish production acceptance.

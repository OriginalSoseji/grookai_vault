# Market coverage refusal incorrectly retried

Status: runtime failure diagnosed; local correction under qualification. Production release and data recovery remain separate.

## Observed outcome

Existing GitHub recovery `46446810958` ran from reported commit `3700da4d276a783680e10189056919737b08273c`. Attempt 1 ran from `17:04:04.416Z` to `20:43:53.174Z` on November 30, 2026; attempt 2 ran from `20:44:53.178Z` to `20:46:50.317Z`. Both failed in publication with Japanese Pokémon material coverage loss and reported successful process-tree termination. The final job failed and uploaded its evidence successfully.

The coverage guard refusal is a protective stop. The operational defect is that process command options and stack-frame numbers were mistaken for transient transport evidence. That caused a second attempt under the same durable run key. The retained pipeline state contains the latest attempt's phase timestamps; it must not be used to invent a complete first-attempt phase history.

The warehouse receipt reports `skipped_no_change` and a resumed terminal run. Both active-ask summaries report zero before/after rows with an empty-cache warning. This is historical receipt evidence, not a new live census or proof of data loss. Qualification/snapshot or metadata writes may have occurred before the guard; the entire production recovery must not be described as read-only or write-free. There is no successful activation receipt or numerical coverage report in the archive. Current live publication state remains unverified here.

## Local repair

The operations policy moves to `TCGPLAYER_MARKET_OPERATIONS_POLICY_V1_1`. Explicit activation guard refusals stop retries. Command options and stack frames no longer create transport retry signals, while genuine transient errors retain existing bounded retry behavior. Five regressions reproduce the original three failures and verify the corrected behavior and unchanged boundaries. The scheduler's existing persisted classifications, timestamps, run keys and failure records remain the observability path.

No activation rule, threshold, price, mapping, identity, schema, lock or production control changes. No consumed run is replayed, and historical failure receipts remain immutable. The unapproved publication proposal bound to parent `90bc1c319` cannot authorize a different corrected source. Normal source qualification, an exact successor publication decision and independent runtime/data acceptance are still required.

The [audit and offline verification procedure](../audits/TCGPLAYER_MARKET_RETRY_CLASSIFICATION_AUDIT_V1.md) records the exact archive digest, source comparison and regression command. The numerical Japanese coverage cause, current pricing freshness, scheduled-service ownership, collector/calendar acceptance and actual global dispatch exclusivity remain separate open work.

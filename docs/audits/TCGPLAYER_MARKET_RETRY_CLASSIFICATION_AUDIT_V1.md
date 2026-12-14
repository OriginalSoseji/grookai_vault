# TCGplayer Market retry classification audit V1

This audit records a local correction to existing scheduler failure handling. It grants no production operation, recovery replay or publication authority. Follow the [master rulebook](../GROOKAI_RULEBOOK.md), [production readiness gate](../release/PRODUCTION_READINESS_GATE_V1.md) and unchanged [cross-TCG publication contract](../contracts/TCGPLAYER_CROSS_TCG_MARKET_PUBLICATION_V2.md).

## Evidence and cause

[Existing recovery 46446810958](https://github.com/OriginalSoseji/grookai_vault/actions/runs/46446810958) ended failed on November 30, 2026. Its two attempts reported `cross_tcg_market_activation_blocked:japanese_pokemon_material_coverage_loss` during publication, before activation. Both attempts recorded `process_tree_terminated: true`. The scheduler nevertheless classified them as `retryable_source_or_transport_failure` and retried the first attempt.

The preserved artifact ZIP SHA-256 is `ef8feb757528932678a105343c6913acf4922744c21ea05f6088266fda7fb72d`. All seven internal artifact hashes matched. The reported producer was commit `3700da4d276a783680e10189056919737b08273c`; its operations-policy bytes equal the retained local parent `90bc1c319e21e7a75b57fec1179f2ad1e808c1f2`.

Offline reproduction under Node 22.23.5 established two independent false transport signals: the wrapped command's `--database-timeout-minutes=180` option matched timeout patterns, and Node stack-frame line numbers 537/519 matched the generic 5xx pattern. Removing either noise class alone still produced a retry. Removing both restored the existing non-retryable publication fallback. These are diagnostic metadata, not evidence of a network failure.

## Correction and boundaries

Operations policy version `TCGPLAYER_MARKET_OPERATIONS_POLICY_V1_1` keeps the existing export identifier and result shape. Explicit cross-TCG activation guard refusals are non-retryable invariant failures. Transport matching excludes command options and stack frames; actual transport error text remains eligible for bounded retries. External-source blocking, reconciliation stops, health stops and expected current-source lock handling retain their behavior.

The scheduler, its advisory lock, process cleanup, attempt ceiling, source worker, activation SQL, 0.1% material-loss guard, identity/mapping authority, freshness checks, quote values, database schema and existing receipt persistence are unchanged. Earlier receipts retain their original policy version and incorrect historical classification. The corrected version will be recorded by the existing scheduler summary path when separately released.

## Verification

Run from the repository root without production credentials:

```sh
node --test tests/contracts/tcgplayer_market_failure_retry_v1.test.mjs
```

The original policy fails three of the five regression tests. The corrected policy passes all five without skips. The cases cover actual wrapped coverage refusal, option-only false signals, numeric stack frames, real connection/DNS/HTTP/rate-limit/timeouts, and unchanged source/reconciliation/health/lock boundaries. No database connection or provider call is needed. Existing full publication/continuity contracts and all unchanged normal source hooks remain required before source selection.

The archived guard artifact has no numerical coverage report or successful activation receipt. This audit does not establish current publication pointers, repaired coverage, freshness, global dispatch exclusivity or production readiness. It does not attribute the earlier original13 audit timeout to this specific backend. See the [incident record](../incidents/2026-11-30_market_guard_retry_classification.md).

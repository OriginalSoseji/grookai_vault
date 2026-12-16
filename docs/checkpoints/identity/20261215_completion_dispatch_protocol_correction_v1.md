# Pokémon completion dispatcher protocol correction

The hosted dispatcher supplies `PROD_SUPABASE_URL`, while the four new World,
Shadowless, M6a parent and M6a release handlers originally checked only
`SUPABASE_URL`. They now use the existing dispatcher precedence, then require
the exact canonical HTTPS URL. The database hostname, verified TLS certificate,
canonical maturity, source release and authenticated Founder command checks
remain mandatory.

The original outcome executor and PostgreSQL RPC append a `started` row and a
separate `succeeded` row for every completed stage. The four completion command
validators originally required one total prior receipt, so valid workflows
could not reach rollback or apply. The shared protocol validator now requires
one matching start and one successful result for each prior stage, plus exactly
one active start. It checks the command, stage index, single attempt, stage
fingerprint, reconciled result and exact plan fingerprint. The prior rollback
must be proven and recent. Missing, failed, duplicate, foreign, retried, future
or expired evidence cannot authorize progression. Receipt UUID sort order is
irrelevant. No automatic write retry is added.

The exact4058 source remains preserved. Its green hosted checks and prior
transaction qualifications did not exercise this append-only dispatcher
integration. The automated review findings are confirmed and its old personal
review packet is on hold; it must not be delivered. A successor requires its
own complete normal/push/hosted/source-review and deployed-source evidence.

Qualification evidence is retained under
`C:/grookai_vault_operator_artifacts/pokemon_100_synq_reconciliation_20261214/batch_007/`:

- `OUTCOME_DISPATCH_FIX_FOCUSED_V1.log`:65 passing checks, including25 protocol
  checks and all four programmes progressing through the actual workflow
  executor callbacks. The final managed gate must also cover the subsequent
  owned-database version changes.
- `completion_native_receipt_protocol_v2/RESULT.json`:four actual PostgreSQL
  RPC cases. Each uses the unchanged receipt function and synthetic local
  command/decision rows inside a transaction that is fully rolled back. Actual
  ledger counts at handler entry are1/3/5. All four original exact source
  validation blocks reject the valid paired prior receipts; the corrected
  validator accepts them. Original append-only guards and successful-result
  idempotence remain effective. These synthetic rows are never owner approval.
- `m6a_release_authenticated_cases_v6/RESULT.json`:27 actual PostgreSQL cases
  pass on the corrected producer, including full outcome rollback, real commit
  with simulated lost acknowledgement, independent readback, zero-write repeat,
  fault rejection and conservation of prior rows/sequences.
- `shadowless_execution_cases_v3/RESULT.json`:14 actual PostgreSQL cases pass
  on the corrected producer with201 local rows and all prior rows/22 sequences
  conserved across415 public objects.

Fresh isolated qualification databases are
`grookai_m6a_release_authenticated_qualification_v5` and
`grookai_shadowless_execution_qualification_v2`. Their older databases, source
receipts, rows and fault evidence remain preserved. The separate receipt
protocol database finishes with zero durable synthetic Auth/decision/command
rows. No production credential, owner decision, App review write, production
SQL, source merge, price publication or deployment occurred.

Pokémon remains unfinished. Generation10 independently records eleven verified
missing Japanese identities, three separate parallel products and all original
source/price gaps. MTG and One Piece remain parked.

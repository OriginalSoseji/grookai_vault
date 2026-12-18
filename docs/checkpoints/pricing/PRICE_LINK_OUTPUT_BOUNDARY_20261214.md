# Japanese price-link execution output boundary — December 14, 2026

Local corrective proposal based on PR1088 source
`823d10f09f5598be9a5f51150b88e0c52ca906bd`. The original branch, source-review
packet, qualification receipts and laboratories remain preserved.

Both the 333 Normal and 150 Holofoil execution commands previously compared
output and repository paths lexically. An outside Windows junction targeting
released source passed that comparison and redirected the initial exclusive
directory creation into source. Batch016 reproduces the exact original
guard/mkdir block in a miniature owned fixture. No production executor or
database connection was needed to reproduce it.

The shared output resolver retains the original lexical source exclusion, then
resolves the source root and existing output
parent with native realpath, compares their physical locations with consistent
Windows namespace handling, refuses every existing final entry (including a
dangling link), and returns the physical output pathname. Both commands call it
before creating a directory, SQLite journal, or reading plan and environment
inputs. Exclusive creation remains mandatory. This handles existing junctions
and symlinks; it does not claim protection against a hostile same-user process
racing filesystem changes.

Verification used pinned Node22.23.5 on Windows:

```powershell
node --test --test-concurrency=1 --test-reporter=dot tests/contracts/japanese_price_link_execution_guard_v5.test.mjs tests/contracts/japanese_holofoil_price_link_execution_guard_v1.test.mjs tests/contracts/japanese_existing_review_price_links_v5.test.mjs tests/contracts/japanese_existing_review_holofoil_links_v1.test.mjs
```

All166 checks passed, including ten new boundary/actual-CLI checks and the
existing156 source, transaction, authority and durable-journal checks. Cases
cover direct containment, Windows namespaced paths, chained junctions, source
aliases, legitimate external aliases, existing entries, absent/non-directory
parents, and each actual CLI refusing before input or journal access.
An internal junction leading outside source remains refused by the original
lexical restriction. Review found this missing case while the first full normal
attempt was running; that owned attempt was stopped before commit, with its
output and source preserved, and the additional regression was added.
The child commands use `node -- <script> ...` to delimit Node options from the
operator's `--env-file` argument. The first iteration's four failing tests were
resolved using native realpath and that option delimiter; preserve that history.

This source changes both producer fingerprints. Old plans, rollback receipts,
owner statements and source admissions do not qualify it. Full normal source,
hosted, current-source data/schema/security and genuine owner-review evidence
remain required before source adoption and any separately admitted execution.
No old check timestamp or review window is refreshed by this local result.

The authorized rerun of the old default-setup CodeQL run returned HTTP403;
batch015 retains that refusal. A genuinely necessary corrective source may
follow ordinary qualification and supported PR scanning. At preparation this local proposal
had not been committed or pushed. Subsequent normal/source qualification is
recorded separately in batch017. It has not been merged, deployed or applied. Production price
gain is zero; 100% coverage remains unproved.

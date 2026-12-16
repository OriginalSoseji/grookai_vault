# Pokémon World Championship replica identities and provider links

The World V2 change is separate from the existing all-positive V1 path.
All 1,920 identity records belong to existing cards. The 1,617 reviewed links
are to existing parents. A missing or null market value can be retained for
three named products only when the complete original responses and canonical
receipts agree. A quote missing only from the warehouse fails the plan.

## Local verification

* 159 focused checks passed, including preservation of V1, stage integrity,
  unavailable quote handling, and recovery boundaries.
* In an isolated PostgreSQL 17.4 database, 16 cases passed. The complete
  transaction inserted and rolled back 3,538 rows. An actual commit with a
  simulated lost response was independently reconciled without a write retry.
  The repeat inserted zero rows. Hashes of prior rows and sequences matched
  across 415 stored public objects, including 22 sequences.
* The source plan included 1,614 current positive quotes and three absences in
  the December 15 source files. All 3,897 retained local quote records were
  preserved across the transaction.
* Actual Windows and Linux Node 22.23.5 generated the same V2 workflow hash.
  The Linux validator accepted the Windows workflow. Earlier V1 M6a and
  Shadowless outcomes need packaging on Linux for Linux dispatch.

The qualification does not grant execution. A completed newer source generation
requires new original files and a fresh plan. Existing production rows, active
price generation, eligibility rules and release controls remain unchanged.

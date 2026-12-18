# Detective Pikachu source-scope adjudication

The scheduled Pokémon catalog refresh stopped because its preserved English
Master Index contained `det1 / 25 / Lt. Yoshida`, while the rebuilt candidate did
not. The original record was `candidate_unconfirmed`, supported only by TCGdex.
Its unqualified Normal-printing claim would otherwise have survived printing
continuity after the identity was removed.

TCGdex issue2589 and removal commit22c16afd34d6bd04ad5f3163bfe68140036d7634
identify the mistaken English entry. The official English checklist contains
cards1–18. The official Japanese detail36742 and individually viewed front show
ヨシダ警部補, SMP2 025/024 SR. The original snapshots and current public capture
receipts are retained in `docs/catalog/english_card_scope_adjudications_v1/`.
This implements the existing Master Index governance `wrong_set_or_alias`
non-promotion outcome.

The refresh permits exclusion only of the byte-pinned historical card and
Normal-printing records. It retains both complete original facts, both original
manual-review records, their source dates, and the primary correction evidence
in an explicit `out_of_scope` audit record. That record remains present and
fingerprinted on later refreshes. Different source, status, finish, historical
review or audit data refuses the scope. Reintroduction of the erroneous English
claim and unrelated card removals still stop the whole refresh. No generic
single-source or unconfirmed-fact removal is permitted.

Twenty-nine focused checks passed. Six complete CLI cases replay the actual
run49378396441 artifact against its exact main7bc526f8 baseline: the original
worker's one-fact refusal, the corrected read-only plan, a complete apply to a
separately owned directory, an exact repeat with zero authority-file writes,
English reintroduction refusal and unrelated-removal refusal. The replay retains
23,447 card facts,41,008 effective printing facts and one full adjudication
record. Original scheduled candidate files and original baseline remain
unchanged. These counts describe that retained artifact, not a fresh full live
source acquisition or completed Pokémon coverage.

Evidence:
`C:/grookai_vault_operator_artifacts/pokemon_100_synq_reconciliation_20261214/batch_007/master_card_adjudication_full_refresh_cases_v2/RESULT.json`.

A separate fresh canonical read confirms that the genuine Japanese product596464
has no parent, identity or exact provider link, while the SMP2 release has24 main
parents. Worklist generation9 records the missing secret card. This English
adjudication admits no Japanese parent, physical printing, mapping, image or
price. Full managed source gates, release and genuine production outcomes remain
required. Production cards, mappings and prices added by this work:0.

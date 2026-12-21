# Japanese source-parser completion — bounded read-only qualification

The previous Serebii parser rejects the actual127-row DP-P checklist because
it expects a numeric denominator. The new V2 adapter preserves an explicitly
printed promo-series code such as DP-P, leaves the numeric denominator null,
and does not substitute the checklist count for a printed total. The ordinary
numeric-denominator path remains available. This is source evidence, not a
canonical set alias or a provider mapping.
The caption parser also retains text before the font element, including
"Real World's" on Giratina109, instead of silently losing that owner/context.

The official Japanese V3 parser drops the empty `pcg-megamark` span from a
printed name. The new V4 adapter preserves that observed glyph as M in both
search and detail data. Its separate accessibility label remains unchanged.
Unknown image or empty semantic name markers fail closed. Inline span wrappers
cannot add a spurious identity-space. Literal source text and the original
markup/provenance remain separate facts; no broad Mega/name alias is invented.

V4 also records a source-only card-kind observation from explicit Trainer or
Energy section headings, or positive HP with a recognized Pokémon category.
Missing HP alone remains unresolved. These observations supply no finish,
species-family, provider or price authority.

The two previous adapter files and all retained published artifacts remain
unchanged. New card harvests select the new versions. A bounded offline replay
proves that an unselected prior-version source assertion and its original bytes
remain intact; it does not claim that reprocessing the same source identity
creates a separate historical assertion row.

Qualification:37 focused checks pass, including the26 existing harvest tests
and11 new checks using13 byte-bound retained fixtures. The complete captured
M6a product has172 official database records. New-parser replay agrees across
all172 search/detail names under explicitly checked NFKC comparison. The
separately reviewed second LEGEND component and three directly inspected RGB
fronts bring the bounded parent-kind evidence to176:163 Pokémon,5 Trainer
and8 Energy identities. This count does not manufacture additional official
database records or infer finishes from prices.

Evidence is retained under
`C:/grookai_vault_operator_artifacts/pokemon_100_synq_reconciliation_20261214/batch_007/`:
`JAPANESE_SOURCE_PARSER_FOCUSED_V5.log` and
`M6A_PRIMARY_KIND_AND_IDENTITY_REPLAY_V3.json`. Earlier assertion/whitespace
test failures and the original V3 name-comparison failures remain retained.
The source is under normal/release qualification; no canonical, physical,
mapping, image, storage, pricing or production mutation is authorized here.

All127 current DP-P products remain in the unresolved comparison/mapping
worklists. The independently confirmed legacy name/number/image/species
conflicts require separate identity-law reconciliation and actual physical
admission. Parsing127 rows does not clear those holds or prove overall Pokémon
completion or private SYNQ catalog parity.

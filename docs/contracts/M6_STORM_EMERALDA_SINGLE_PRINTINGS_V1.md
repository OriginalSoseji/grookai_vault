# M6 Storm Emeralda single printings V1

This proposal covers the Japanese M6 release, TCGCSV category 85 and group 24791.
The review scope is limited to the 113 listed singles in the December 16, 2026
capture. It grants no authority for a production action. M6a and the Japanese
reviewed price link releases have independent registries.

## Identity and scope

[Registry](../catalog/m6_storm_emeralda_v1/registry.json) records 113 existing
parents and active identities, distinct printed positions, Japanese titles,
official page and TCGdex evidence digests, provider products, their quoted
subtypes and the actual source run. Positions 071–076 are three left and right
pairs. A paired page has two distinct positions. Two sealed products and three
pair bundles are excluded. Abbreviated or translated labels and missing stored
totals remain unchanged.

Exactly 44 printings already have visible verified reviews. Keep each intact.
The proposal covers 69 additional observed printings and one evidence review for
each. It does not authorize inference about other finishes, copied images,
parent changes, alias writes, inventory, ownership, price history or publication.

## Reproducible checks

The [compiler](../../backend/pricing/m6_storm_emeralda_single_printings_v1.mjs)
binds the canonical registry digest, stable identifiers and the identity evidence
time. It produces one proposed raw receipt preceding 69 physical rows, 69 reviews
and 113 printing links. Any approved execution would require the existing
separate signoff, release controls and a single transaction for all 252 effects.
The proposed review actor is the evidence algorithm. No human decision is encoded.

The [reader](../../backend/pricing/m6_storm_emeralda_single_printings_v1_read.mjs)
requires a caller-managed consistent snapshot with UTC timestamps and the
public and extensions schemas on the search path. It checks both sides of
aliases, evidence attached by parent or identity, inactive provider claims,
direct TCGplayer IDs in legacy parent fields, reviews, public ID collisions
and visibility. Competing provider keys include padded and zero-prefixed IDs.
The quote check includes every product in the release and same-run observations
of the scoped products in either category used by the pricing view's duplicate
count. Source selection breaks finish-time ties by creation time and run ID.
The immutable run must still be latest, have successful source
artifacts and be less than 36 hours old. A new generation or changed observation
requires a separately rebuilt and requalified plan. The advisory evidence time
cannot renew a quote. No source observations are written by these modules.

Only a clean initial state or exact completion can pass. Reject mixed states,
foreign claims and any unexpected row changes. A repeat at exact completion
requires zero writes. Historical recovery may inspect the exact original effects
after a lost acknowledgement. That inspection cannot grant a fresh write.
Receipt and mapping checks do not establish that a price was published.

## Evidence limits

Product 709232 has Magmar's attributes in the provider feed. Its
[front](https://tcgplayer-cdn.tcgplayer.com/product/709232_400w.jpg)
and [Japanese checklist](https://www.pokemon-card.com/card-search/details.php/card/50520/regu/all)
identify Stage 1 Magmortar 079/076 with 140 HP. Keep it separate from
[Magmar 012/076](https://tcgplayer-cdn.tcgplayer.com/product/709168_400w.jpg).
Never copy the conflicting attributes into the catalog.

The proposed links retain the printed Japanese title and number evidence.
Rarity labels at 077–112, Trainer type differences at 067, 098 and 099,
the artist name at 110 and absent parent totals need separate metadata
review. A correction to any pinned parent or identity requires a fresh plan.

Run `node --test tests/contracts/m6_storm_emeralda_single_printings_v1.test.mjs` for the portable checks.

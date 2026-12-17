# M6 Storm Emeralda current source candidate V2

This candidate reuses the M6 identity and printing evidence in
[M6_STORM_EMERALDA_SINGLE_PRINTINGS_V1](M6_STORM_EMERALDA_SINGLE_PRINTINGS_V1.md).
It replaces the source-bound registry and reader for the current full sync
`d028d509-4c5d-491b-8f2d-4c5762910fb9`. It does not change the prior V1
contract or grant production execution.

The [registry](../catalog/m6_storm_emeralda_current_v2/registry.json) retains
the 113 existing parents, 44 previously reviewed printings and 69 proposed
printings. It binds the new source product and price receipts. All 113 quotes
were positive at capture. Thirty-three market amounts changed. The two sealed
products and three paired bundles remain excluded.

The [planner](../../backend/pricing/m6_storm_emeralda_current_v2.mjs) and
[reader](../../backend/pricing/m6_storm_emeralda_current_v2_read.mjs) use the
same membership and collision checks as V1. The reader selects the actual
latest completed source and the artifacts belonging to this candidate.
Changed source, stale source, a competing claim or a partial effect must fail.
A new sync requires requalification.

The local PostgreSQL trial used the native reader, candidate view and pricing
policy against this source. All 113 qualified in the scoped fixture. The
transaction rolled back. The trial does not prove global activation, public
visibility, commit recovery or production application. Before any authorized
execution, perform the original required controls, a fresh consistent read,
independent review and applicable release checks. No owner or publisher
authority is changed by this candidate.

Run `node --test tests/contracts/m6_storm_emeralda_current_v2.test.mjs`
for the portable checks.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import vm from "node:vm";
import { tcgplayerPricingBacklogDatabaseConfigV1 } from "../../backend/pricing/tcgplayer_pricing_backlog_database_config_v1.mjs";
import { fileURLToPath } from "node:url";

import {
  evaluateTcgplayerPricingBacklogV1,
} from "../../backend/pricing/tcgplayer_pricing_backlog_policy_v1.mjs";
import {
  buildTcgplayerIdentityMappingWorklistV1,
} from "../../backend/pricing/tcgplayer_identity_mapping_worklist_v1.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const BACKLOG_SCRIPT = readFileSync(
  path.resolve(__dirname, "..", "..", "scripts", "audits", "tcgplayer_pricing_backlog_v1.mjs"),
  "utf8",
);

// Exercise the actual reader without starting the audit CLI or opening a database.
const coverageReader = vm.runInNewContext(
  BACKLOG_SCRIPT.slice(BACKLOG_SCRIPT.indexOf("function integer("), BACKLOG_SCRIPT.indexOf("function markdown("))
    + "\nreadPokemonCatalogPriceCoverageV1;",
);
const coverageRow = {
  parent_count: "10",
  exact_printing_count: "12",
  parents_with_exact_printing_count: "8",
  regular_priced_parent_count: "5",
  regular_priced_exact_printing_count: "6",
  edition_sensitive_parent_count: "2",
  edition_sensitive_exact_printing_count: "3",
  japanese_parent_count: "7",
  japanese_exact_printing_count: "9",
  pocket_parent_count: "4",
  pocket_exact_printing_count: "5",
};

test("coverage reader retains the complete conservative report and separate exclusions", async () => {
  const calls = [];
  const report = await coverageReader({ query: async (sql) => {
    calls.push(sql);
    return { rows: [coverageRow] };
  } });
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^with current_publication as/);
  assert.deepEqual(JSON.parse(JSON.stringify(report)), {
    policy_version: "POKEMON_PHYSICAL_PRICE_COVERAGE_V1",
    scope: {
      game: "pokemon", identity_domain: "pokemon_eng_standard",
      set_identity_domain: "pokemon_eng_standard", app_visibility: "public_or_signed_in",
      price_basis: "TCGPLAYER_MARKET", currency: "USD",
    },
    physical_english: {
      parent_count: 10, exact_printing_count: 12, parents_with_exact_printing_count: 8,
      parents_without_exact_printing_count: 2, priced_parent_count: 5,
      unpriced_parent_count: 5, priced_exact_printing_count: 6,
      unpriced_exact_printing_count: 6, edition_sensitive_parent_count_held: 2,
      edition_sensitive_exact_printing_count_held: 3, coverage_is_conservative: true,
    },
    excluded_from_tcgplayer_us: {
      japanese_parent_count: 7, japanese_exact_printing_count: 9,
      pocket_parent_count: 4, pocket_exact_printing_count: 5,
    },
  });
});

test("coverage reader rejects a missing aggregate row", async () => {
  await assert.rejects(coverageReader({ query: async () => ({ rows: [] }) }), /returned no row/);
});

for (const key of Object.keys(coverageRow)) {
  test(`coverage reader refuses an invalid ${key} instead of publishing misleading counts`, async () => {
    await assert.rejects(coverageReader({ query: async () => ({ rows: [{ ...coverageRow, [key]: -1 }] }) }), /invalid non-negative integer/);
  });
}

test("coverage reader propagates database failure without retrying", async () => {
  let calls = 0;
  await assert.rejects(coverageReader({ query: async () => {
    calls++;
    throw new Error("owned-fixture-timeout");
  } }), /owned-fixture-timeout/);
  assert.equal(calls, 1);
});

test("current history is bounded before pricing joins without dropping unqualified edition holds", async () => {
  let query;
  await coverageReader({ query: async (sql) => {
    query = sql;
    return { rows: [coverageRow] };
  } });
  const snapshots = query.slice(query.indexOf("current_snapshots as materialized"), query.indexOf("current_decisions as materialized"));
  assert.match(snapshots, /snapshot\.publication_set_id = \(select publication_set_id from current_publication\)/);
  assert.match(snapshots, /snapshot\.run_id = \(select run_id from current_publication\)/);
  assert.doesNotMatch(snapshots, /eligible|= 'fresh'|= 'published'|36 hours/);
  const holds = query.slice(query.indexOf("edition_sensitive_parents as materialized"), query.indexOf("edition_sensitive_printings as materialized"));
  assert.match(holds, /join current_snapshots snapshot/);
  assert.match(holds, /state in \('active', 'retired'\)/);
});

test("read-only pricing backlog audit delegates its actual Client to the canonical transport", () => {
  assert.match(BACKLOG_SCRIPT, /new Client\(tcgplayerPricingBacklogDatabaseConfigV1\(url\)\)/);
  assert.doesNotMatch(BACKLOG_SCRIPT, /function sslConfig/);
  assert.match(BACKLOG_SCRIPT, /begin isolation level repeatable read read only/);
});

test("Pokemon coverage measures physical English cards separately from excluded domains", () => {
  assert.match(BACKLOG_SCRIPT, /pokemon_catalog_coverage:\s*pokemonCatalogCoverage/);
  assert.match(BACKLOG_SCRIPT, /PROVEN_UNSTAMPED_PRODUCT_ON_STAMPED_PARENT/);
  assert.match(BACKLOG_SCRIPT, /edition_sensitive_parents as materialized/);
  assert.match(BACKLOG_SCRIPT, /edition_sensitive_exact_printing_count_held/);
  assert.match(BACKLOG_SCRIPT, /coverage_is_conservative:\s*true/);
  assert.match(BACKLOG_SCRIPT, /card\.identity_domain = 'pokemon_eng_standard'/);
  assert.match(BACKLOG_SCRIPT, /catalog_set\.identity_domain_default = 'pokemon_eng_standard'/);
  assert.match(BACKLOG_SCRIPT, /identity_domain in \('pokemon_jpn', 'tcg_pocket_excluded'\)/);
  assert.match(BACKLOG_SCRIPT, /unpriced_parent_count:\s*parentCount - pricedParentCount/);
  assert.match(BACKLOG_SCRIPT, /unpriced_exact_printing_count:\s*exactPrintingCount - pricedExactPrintingCount/);
});

const run = {
  id: "e658d577-a40c-46e8-b115-b3f9a7211507",
  run_key: "gym-release-production-20261014T0214Z",
  selected_count: 208599,
  eligible_count: 165581,
  snapshot_count: 165581,
  excluded_count: 11688,
  quarantined_count: 31330,
  delayed_count: 0,
  suppressed_count: 0,
};

const primaryReasons = [
  { decision: "quarantine", primary_reason: "missing_active_source_mapping", count: 20372 },
  { decision: "exclude", primary_reason: "missing_active_source_mapping", count: 10441 },
  { decision: "quarantine", primary_reason: "missing_printed_number_evidence", count: 7394 },
  { decision: "quarantine", primary_reason: "missing_positive_market_price", count: 1695 },
  { decision: "quarantine", primary_reason: "edition_bound_pricing_authority_required", count: 1663 },
  { decision: "exclude", primary_reason: "cosmos_assignment_required", count: 569 },
  { decision: "exclude", primary_reason: "special_variant_v1_1", count: 392 },
  { decision: "exclude", primary_reason: "edition_bound_pricing_authority_required", count: 206 },
  { decision: "quarantine", primary_reason: "missing_canonical_printing_identity", count: 205 },
  { decision: "exclude", primary_reason: "missing_printed_number_evidence", count: 34 },
  { decision: "exclude", primary_reason: "cosmos_exact_finish_required", count: 32 },
  { decision: "exclude", primary_reason: "missing_canonical_printing_identity", count: 7 },
  { decision: "exclude", primary_reason: "missing_mapping_method", count: 5 },
  { decision: "exclude", primary_reason: "missing_positive_market_price", count: 2 },
  { decision: "quarantine", primary_reason: "missing_mapping_method", count: 1 },
];

test("pricing backlog is partitioned into mutually exclusive completion lanes", () => {
  const report = evaluateTcgplayerPricingBacklogV1({ run, primaryReasons });
  assert.equal(report.status, "incomplete");
  assert.deepEqual(report.findings, []);
  assert.equal(report.counts.non_published, 43018);
  assert.equal(report.counts.primary_reason_rows, 43018);
  assert.deepEqual(
    report.lanes.map((lane) => [lane.lane_id, lane.backlog_count]),
    [
      ["identity_mapping", 30819],
      ["catalog_evidence", 7428],
      ["edition_authority", 1869],
      ["source_price", 1697],
      ["finish_assignment", 601],
      ["variant_support", 392],
      ["exact_printing", 212],
    ],
  );
  assert.equal(report.lanes.some((lane) => lane.lane_id === "unclassified"), false);
});

test("a missing primary-reason row invalidates the backlog instead of hiding work", () => {
  const report = evaluateTcgplayerPricingBacklogV1({
    run,
    primaryReasons: primaryReasons.slice(1),
  });
  assert.equal(report.status, "invalid");
  assert.ok(report.findings.includes("primary_reason_partition_mismatch"));
});

test("zero backlog is the only complete pricing state", () => {
  const report = evaluateTcgplayerPricingBacklogV1({
    run: {
      ...run,
      selected_count: 100,
      eligible_count: 100,
      snapshot_count: 100,
      excluded_count: 0,
      quarantined_count: 0,
    },
  });
  assert.equal(report.status, "complete");
  assert.equal(report.counts.non_published, 0);
});

test("identity groups retain their source category for game-scoped routing", () => {
  const worklist = buildTcgplayerIdentityMappingWorklistV1([
    {
      decision: "quarantine",
      primary_reason: "missing_active_source_mapping",
      source_observation_id: "observation-1",
      source_product_id: 232318,
      source_product_name: "Bulbasaur",
      source_category_id: 3,
      source_category_name: "Pokemon",
      source_group_id: 2782,
      source_group_name: "McDonald's 25th Anniversary Promos",
      source_subtype_name: "Normal",
      product_scope_result: "in_scope",
      product_scope_rule_id: "pokemon_numbered_card",
    },
  ], { expectedRowCount: 1 });
  assert.equal(worklist.groups[0].source_category_id, 3);
  assert.equal(worklist.groups[0].source_category_name, "Pokemon");
});

const BACKLOG_DIRECT_HOST = 'db.ycdxbpibncqcchqiihfz.supabase.co';
const BACKLOG_TEST_CA = '-----BEGIN CERTIFICATE-----\nUNIT_TEST_ONLY\n-----END CERTIFICATE-----';
const backlogEnv = { SUPABASE_DB_CA_CERT: BACKLOG_TEST_CA };
const backlogUrl = (password = 'unit-only') => `postgresql://postgres:${password}@${BACKLOG_DIRECT_HOST}:5432/postgres`;

test('backlog preserves all original timeouts and installs startup read-only', () => {
  const config = tcgplayerPricingBacklogDatabaseConfigV1(backlogUrl(), backlogEnv);
  assert.equal(config.connectionTimeoutMillis, 15000);
  assert.equal(config.statement_timeout, 120000);
  assert.equal(config.query_timeout, 125000);
  assert.equal(config.application_name, 'tcgplayer_pricing_backlog_v1_read_only');
  assert.equal(config.options, '-c default_transaction_read_only=on');
  assert.equal(config.ssl.rejectUnauthorized, true);
  assert.equal(config.ssl.servername, BACKLOG_DIRECT_HOST);
  assert.equal(config.ssl.ca, BACKLOG_TEST_CA);
});

for (const password of ['unit-localhost-only', 'unit-127.0.0.1-only', 'unit-%5B%3A%3A1%5D-only']) {
  test(`remote TLS survives loopback text in a credential: ${password}`, () => {
    const config = tcgplayerPricingBacklogDatabaseConfigV1(backlogUrl(password), backlogEnv);
    assert.equal(config.ssl.rejectUnauthorized, true);
    assert.equal(config.ssl.servername, BACKLOG_DIRECT_HOST);
  });
}

for (const mode of ['require', 'verify-ca', 'verify-full']) {
  test(`pg URL ${mode} cannot replace the verified backlog TLS object`, () => {
    const config = tcgplayerPricingBacklogDatabaseConfigV1(`${backlogUrl()}?sslmode=${mode}&sslrootcert=untrusted-file&application_name=localhost`, backlogEnv);
    assert.equal(new URL(config.connectionString).search, '');
    assert.equal(config.ssl.rejectUnauthorized, true);
    assert.equal(config.ssl.ca, BACKLOG_TEST_CA);
  });
}

for (const mode of ['disable', 'prefer', 'no-verify']) {
  test(`backlog rejects insecure URL TLS mode ${mode}`, () => {
    assert.throws(() => tcgplayerPricingBacklogDatabaseConfigV1(`${backlogUrl()}?sslmode=${mode}`, backlogEnv), /INSECURE_DATABASE_TLS_MODE/);
  });
}

for (const url of [
  'postgresql://postgres:unit@localhost.attacker.invalid:5432/postgres',
  'postgresql://postgres:unit-localhost@db.otherproject.supabase.co:5432/postgres',
  `postgresql://postgres:unit@${BACKLOG_DIRECT_HOST}:5433/postgres`,
]) {
  test(`backlog rejects a noncanonical remote route: ${new URL(url).hostname}:${new URL(url).port}`, () => {
    assert.throws(() => tcgplayerPricingBacklogDatabaseConfigV1(url, backlogEnv), /DATABASE_PROJECT_MISMATCH/);
  });
}

test('backlog rejects the global TLS bypass and never accepts it as local qualification', () => {
  assert.throws(() => tcgplayerPricingBacklogDatabaseConfigV1(backlogUrl(), { NODE_TLS_REJECT_UNAUTHORIZED: '0' }), /INSECURE_DATABASE_TLS_ENVIRONMENT/);
});

for (const host of ['localhost', '127.0.0.1', '[::1]']) {
  test(`only literal loopback stays available for owned local qualification: ${host}`, () => {
    const config = tcgplayerPricingBacklogDatabaseConfigV1(`postgresql://postgres:unit@${host}:5432/local_fixture`, {});
    assert.equal(config.ssl, false);
    assert.equal(config.options, '-c default_transaction_read_only=on');
  });
}

test('URL startup options cannot turn off backlog read-only mode', () => {
  const config = tcgplayerPricingBacklogDatabaseConfigV1(`${backlogUrl()}?options=${encodeURIComponent('-c default_transaction_read_only=off')}`, backlogEnv);
  assert.ok(config.options.endsWith('-c default_transaction_read_only=on'));
});

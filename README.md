# grookai vault

Flutter and Next.js clients with Supabase-backed collection, catalog and
commerce services.

## Start here

- [Operator playbook](docs/ops/GROOKAI_OPERATOR_PLAYBOOK_V1.md): existing accounts,
  sessions, worktrees, devices, release state and operational boundaries.
- [Engineering rulebook](docs/GROOKAI_RULEBOOK.md) and
  [contract index](docs/CONTRACT_INDEX.md): binding engineering and safety rules.
- [Documentation map](docs/INDEX.md): audits, contracts, checkpoints and runbooks.
- [Backend architecture](docs/BACKEND_ARCHITECTURE.md) and
  [worker guide](docs/WORKERS_GUIDE.md): server responsibilities and shared clients.

Preserve existing worktrees, unfinished work and release artifacts. Use the
authoritative integration register and launch manifest identified by the
operator handoff to establish current release state. Dated checkpoints describe
their recorded source and observations; they are not current deployment proof.

## Local development

Inspect the existing checkout and configured environment before running the app.
Use an isolated local or staging environment; development builds must not target
production. Do not copy or edit `lib/main.dart` to insert credentials.

Flutter startup reads `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` through
[lib/secrets.dart](lib/secrets.dart). It supports build-time `--dart-define`
values and local development dotenv configuration. Verify the selected target
before launching. Server secrets must never enter client defines or bundles.
Follow the [secrets contract](docs/contracts/GV_SECRETS_CONTRACT_v1.md) for the
complete configuration and legacy compatibility rules.

The [Flutter CI workflow](.github/workflows/flutter-ci.yml) records the pinned
Flutter version and analysis/test commands. From the repository root, dependency
resolution and source analysis use:

```powershell
flutter pub get
flutter analyze
```

These commands do not qualify a release. Existing
[pre-commit](scripts/git/pre-commit) and [pre-push](scripts/git/pre-push) hooks
run the required shipcheck; preserve their controls. Check the relevant package
scripts and governed qualification process before running tests or workers.

## Imports and database work

Use the [ingestion contract](docs/contracts/INGESTION_PIPELINE_CONTRACT_V1.md)
and the applicable workflow contract, including
[native import recovery](docs/contracts/NATIVE_IMPORT_RECOVERY_V1.md) and
[web import recovery](docs/contracts/WEB_IMPORT_RECOVERY_V1.md). Source presence
does not establish current schema, data or runtime acceptance.

Follow the [migration maintenance contract](docs/contracts/GV_MIGRATION_MAINTENANCE_CONTRACT.md)
for schema inspection, local replay and exact pre-apply gates. Production
inspection, migration application, import execution and price publication need
their applicable authorization; no operational loop is a general setup step.

## Release qualification

Keep separate code, schema, data, runtime and production acceptance gates. Bind
the launch manifest to the exact source, migration ledger, website deployment,
scheduled/backend runtimes, pricing publication, Android/iOS binaries, feature
flags, blockers, rollback targets and acceptance evidence. Passing checks or
building a package alone does not establish commercial launch readiness.

Native packaging, TestFlight delivery, physical-device acceptance and public
store release are separate outcomes. Use the current governed release handoff;
do not replay a consumed operation from an older checklist.

## Historical pointers

The 2026-02-18 pricing-surface milestone remains historical context. Current
pricing rules are defined by the [pricing surface](docs/contracts/PRICING_SURFACE_CONTRACT_V1.md),
[freshness](docs/contracts/PRICING_FRESHNESS_CONTRACT_V1.md) and
[scheduler](docs/contracts/PRICING_SCHEDULER_CONTRACT_V1.md) contracts. The retained
[import-prices pipeline notes](docs/IMPORT_PRICES_PIPELINE.md) preserve the older
workflow's context; they do not grant execution authority.

# iOS TestFlight Beta Release Contract V1

Status: Active

## Purpose

This contract governs iOS beta builds distributed through TestFlight. Its
preflight exists to catch App Store Connect authentication, wrong-app, build
number, and signing-keychain problems before Flutter compilation and Xcode
archive work begins. A beta upload does not authorize or require an App Store
submission.

## Required release inputs

- The Mac release checkout, source commit, app ID, bundle ID, version, build
  number, export options, and signing team must be identified before building.
- App Store Connect API credentials must already be provisioned on the Mac in
  the ignored `.env.appstoreconnect.local` file or the documented equivalent.
  `ASC_KEY_ID`, `ASC_ISSUER_ID`, and the matching private key path are all
  required. The private key remains in the user's protected key directory and
  is never copied into the repository, chat, or build artifact.
- The API key must authenticate and read the configured App Store Connect app;
  its returned bundle ID must exactly match the release config.
- The Mac login keychain must be unlocked in the logged-in GUI session and
  expose a valid Apple Distribution identity for the `teamID` in the export
  options. Preflight must prove the private key is usable by signing and
  verifying a temporary probe binary; listing a certificate alone is not proof
  that Xcode can sign. Release archive and export commands must run from that
  Mac Terminal session, not over SSH, because remote shells do not reliably
  inherit the unlocked signing-keychain context.
- The build number must be a new, monotonically increasing App Store Connect
  build number. Reusing an uploaded number is a hard failure; select the next
  number before creating the archive.

## Fail-closed sequence

1. Run the release automation `preflight` command from the logged-in Mac
   Terminal. It must validate the API key file and issuer by calling the
   configured App Store Connect app, check exact bundle ID, verify the
   distribution identity/team and private-key signing ability in the unlocked
   keychain, and reject a build number that already exists.
2. `archive` and `upload` must run the same relevant preflight internally.
   Preflight failure stops before Flutter/Xcode compilation, archive export
   directory cleanup, or network upload.
3. Archive and upload only from the release checkout and source commit recorded
   for the candidate. Never silently fall back to another local checkout or
   working tree.
4. After upload, read App Store Connect status until the exact version/build
   reports `processingState=VALID`. A successful transfer alone is not proof
   that processing completed.
5. Read back TestFlight beta-group membership for that exact build. Report
   which internal or explicitly selected external groups contain it. Do not
   claim it is ready for testers if no intended group contains it.
6. For a beta-only release, stop after TestFlight processing and distribution
   verification. Do not submit the App Store version for review or change
   production release state.

The beta-only command sequence is:

```sh
export ASC_BUILD_NUMBER=<next-unused-build-number>
ruby scripts/app_store_connect/ios_release_automation.rb preflight
ruby scripts/app_store_connect/ios_release_automation.rb archive
ruby scripts/app_store_connect/ios_release_automation.rb upload
ruby scripts/app_store_connect/ios_release_automation.rb status
```

The `release` command includes App Store metadata application and is not the
beta-only path. Do not use it merely to make a build available in TestFlight.

## Automation requirements

- `scripts/app_store_connect/ios_release_automation.rb preflight` is the
  canonical pre-build gate.
- Calling `archive`, `upload`, or `release` must not bypass their preflight
  checks.
- `status` must report the exact build's processing state and TestFlight group
  membership; missing build or membership remains unresolved, not success.
- The contract regression test must assert the preflight checks happen before
  expensive build/export actions and that TestFlight status includes group
  readback.
- Do not put issuer IDs, API key material, Apple IDs, passwords, or signing
  credentials in checked-in files. Public IDs needed for the release may be
  read from local ignored configuration and must not be printed alongside
  credentials.

## Recovery rules

- Missing/invalid API credentials: stop before archive; repair the ignored Mac
  configuration using the existing App Store Connect key. Do not create a new
  key or ask the user to find the issuer ID again unless the existing key was
  revoked or the account changed.
- Locked/missing signing identity: stop before archive/export; unlock the Mac
  login keychain locally and rerun preflight in the GUI Terminal session.
- Duplicate build number: increment once and record the new number before
  archive. Never rebuild repeatedly with a number App Store Connect already
  owns.
- Apple processing delay or outage: preserve the uploaded archive and poll
  status; do not repeat the upload or increment the build solely because
  processing is pending.
- A `VALID` build absent from the intended TestFlight group is a distribution
  assignment issue. Resolve and read back group membership without changing
  App Store production metadata or submission state.

## Evidence required to mark a beta complete

Record the release checkout and commit, marketing version/build number, archive
path and digest, successful upload result, App Store Connect `VALID` readback,
and intended TestFlight group membership. Device installation is a separate
verification and must be reported separately from upload completion.

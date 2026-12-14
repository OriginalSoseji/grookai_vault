import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const contract = readFileSync(
  "docs/contracts/IOS_TESTFLIGHT_BETA_RELEASE_CONTRACT_V1.md",
  "utf8",
);
const index = readFileSync("docs/CONTRACT_INDEX.md", "utf8");
const rulebook = readFileSync("docs/GROOKAI_RULEBOOK.md", "utf8");
const automation = readFileSync(
  "scripts/app_store_connect/ios_release_automation.rb",
  "utf8",
);

function methodBody(name, nextName) {
  const start = automation.indexOf(`  def ${name}`);
  assert.notEqual(start, -1, `Missing ${name} in iOS release automation`);
  const end = automation.indexOf(`  def ${nextName}`, start + 1);
  assert.notEqual(end, -1, `Missing following method ${nextName}`);
  return automation.slice(start, end);
}

test("iOS TestFlight beta release contract is active and linked from rulebook", () => {
  assert.match(index, /\| IOS_TESTFLIGHT_BETA_RELEASE_CONTRACT_V1 \| Active \|/);
  assert.match(rulebook, /IOS_TESTFLIGHT_BETA_RELEASE_CONTRACT_V1/);
  assert.match(contract, /Status: Active/);
  assert.match(contract, /does not authorize or require an App Store\s+submission/);
});

test("archive validates credentials, app identity, signing team, and build number first", () => {
  const archive = methodBody("archive", "upload_archive");
  assert.ok(archive.indexOf("preflight") < archive.indexOf('"flutter"'));
  assert.ok(archive.indexOf("preflight") < archive.indexOf('"archive"'));
  assert.match(automation, /ASC_KEY_ID/);
  assert.match(automation, /ASC_ISSUER_ID/);
  assert.match(automation, /verify_app_store_connect_access!/);
  assert.match(automation, /verify_signing_identity!/);
  assert.match(automation, /verify_build_number_available!/);
  assert.match(automation, /"codesign", "--force", "--sign", identity_hash, "--timestamp=none"/);
  assert.match(automation, /codesign", "--verify", "--strict/);
});

test("upload preflight occurs before export cleanup or xcodebuild", () => {
  const upload = methodBody("upload_archive", "apply_metadata");
  assert.ok(upload.indexOf("preflight") < upload.indexOf("FileUtils.rm_rf(export_path)"));
  assert.ok(upload.indexOf("preflight") < upload.indexOf('"-exportArchive"'));
});

test("TestFlight status reads back group membership for the exact valid build", () => {
  const status = methodBody("status", "update_age_rating_declaration");
  assert.match(status, /processingState/);
  assert.match(status, /\/v1\/apps\/\#\{app_id\}\/betaGroups/);
  assert.match(status, /\/v1\/betaGroups\/\#\{group\.fetch\("id"\)\}\/builds/);
  assert.match(status, /TestFlight groups: none/);
  assert.match(status, /internal|external/);
  assert.match(status, /is not assigned to a TestFlight group/);
  assert.match(status, /processingState=VALID/);
  assert.match(status, /is not visible in App Store Connect yet/);
});

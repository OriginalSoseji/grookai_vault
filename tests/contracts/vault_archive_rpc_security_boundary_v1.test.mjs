import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

function source(relativePath) {
  return readFileSync(new URL(`../../${relativePath}`, import.meta.url), "utf8");
}

test("Vault archive RPCs remain the authenticated deletion boundary", () => {
  const migration = source(
    "supabase/migrations/20260714203000_restore_vault_archive_rpc_definer_v1.sql",
  );
  const cardService = source("lib/services/vault/vault_card_service.dart");
  const gvviService = source("lib/services/vault/vault_gvvi_service.dart");

  for (const fn of [
    "vault_archive_one_instance_v1",
    "vault_archive_all_instances_v1",
    "vault_archive_exact_instance_v1",
  ]) {
    assert.match(migration, new RegExp(`alter function public\\.${fn}[\\s\\S]*security definer`, "i"));
    assert.match(migration, new RegExp(`grant execute on function public\\.${fn}[\\s\\S]*to authenticated`, "i"));
    assert.match(migration, new RegExp(`revoke all on function public\\.${fn}[\\s\\S]*from public, anon`, "i"));
  }

  // A grouped row cannot prove which physical copy the user selected.
  const one = cardService.match(/static Future<bool> archiveOneVaultItem\([\s\S]+?\n  \}(?=\r?\n)/u)?.[0];
  const exact = gvviService.match(/static Future<void> archiveExactCopy\([\s\S]+?\n  \}(?=\r?\n)/u)?.[0];
  assert.ok(one && exact, "missing single-copy archive route");
  assert.doesNotMatch(cardService, /'vault_archive_one_instance_v1'/);
  assert.doesNotMatch(one, /\.rpc\(|archiveAllVaultItems\(/);
  assert.match(one, /client\.auth\.currentUser\?\.id != userId/);
  assert.match(one, /await chooseCopy\([\s\S]*if \(selected == null\) return false;/);
  assert.match(one, /if \(!fresh\.any\([\s\S]*copy\.instanceId == selected\.instanceId &&\s*copy\.gvviId == selected\.gvviId &&\s*copy\.cardPrintingId == selected\.cardPrintingId[\s\S]*throw Exception\(changed\);/);
  assert.match(one, /checkOwner\(\);\s*await VaultGvviService\.archiveExactCopy\(\s*client: client,\s*instanceId: selected\.instanceId,\s*\);/);
  assert.match(exact, /final normalizedInstanceId = _clean\(instanceId\);/);
  assert.match(exact, /await squareAwareVaultArchive\(\s*client: client,\s*archive: \(\) => client\.rpc\(\s*'vault_archive_exact_instance_v1',\s*params: \{'p_instance_id': normalizedInstanceId\}/);
  assert.match(cardService, /'vault_archive_all_instances_v1'/);
  assert.match(gvviService, /'vault_archive_exact_instance_v1'/);
  assert.doesNotMatch(cardService, /\.from\('vault_item_instances'\)\s*\.update\(\{'archived_at'/);
  assert.doesNotMatch(gvviService, /\.from\('vault_item_instances'\)\s*\.update\(\{'archived_at'/);
});

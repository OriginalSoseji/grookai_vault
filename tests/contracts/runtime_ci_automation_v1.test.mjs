import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

test('package command surface exposes the runtime automation commands', async () => {
  const packageJson = JSON.parse(
    await fs.readFile(new URL('../../package.json', import.meta.url), 'utf8'),
  );

  assert.equal(
    packageJson.scripts['grookai:preflight'],
    'node scripts/contracts/run_runtime_preflight_v1.mjs',
  );
  assert.equal(
    packageJson.scripts['contracts:runtime-health'],
    'node scripts/contracts/run_runtime_health_v1.mjs',
  );
  assert.equal(
    packageJson.scripts['contracts:quarantine-report'],
    'node scripts/contracts/run_quarantine_report_v1.mjs',
  );
  assert.equal(
    packageJson.scripts['contracts:deferred-report'],
    'node scripts/contracts/run_deferred_report_v1.mjs',
  );
  assert.match(packageJson.scripts['contracts:test'], /tests\/contracts\/\*\.test\.mjs/);
});

test('runtime protection workflow covers goal changes and runs focused contracts', async () => {
  const workflow = await fs.readFile(
    new URL('../../.github/workflows/contracts-runtime-protection.yml', import.meta.url),
    'utf8',
  );

  assert.equal(
    workflow.match(/\.codex\/goals\/\*\*/g)?.length,
    2,
    'push and pull-request filters must both cover selectable goal changes',
  );
  assert.equal(
    workflow.match(/lib\/screens\/binders\/\*\*/g)?.length,
    2,
    'push and pull-request filters must both run runtime protection for Binder UI changes',
  );
  assert.equal(
    workflow.match(/test\/binders\/\*\*/g)?.length,
    2,
    'push and pull-request filters must both run runtime protection for Binder tests',
  );
  assert.match(workflow, /npm run contracts:runtime-health/);
  assert.match(workflow, /npm run contracts:test/);
});

test('drift gate workflow still runs the contracts drift audit automatically', async () => {
  const workflow = await fs.readFile(
    new URL('../../.github/workflows/contracts-drift-gate.yml', import.meta.url),
    'utf8',
  );

  assert.match(workflow, /npm run contracts:drift-audit/);
});


// Existing goal/Binder/drift assertions above stay byte-for-byte unchanged.
function prEventBlock(workflow) {
  const match = workflow.match(/^  pull_request:[^\n]*\n((?:(?: {4,}[^\n]*|)\n)*)/m);
  assert.ok(match, 'pull_request event must exist');
  return match[1];
}

test('runtime required checks cover every PR path and retain explicit goal and Binder selectors', async () => {
  const workflow = await fs.readFile(new URL('../../.github/workflows/contracts-runtime-protection.yml', import.meta.url), 'utf8');
  const block = prEventBlock(workflow);
  assert.match(block, /^    paths:\s*$/m);
  const paths = [...block.matchAll(/^      - ['"]([^'"]+)['"]\s*$/gm)].map(x => x[1]);
  assert.ok(paths.includes('**'), 'universal positive path selector required');
  assert.ok(paths.includes('.codex/goals/**'));
  assert.ok(paths.includes('lib/screens/binders/**'));
  assert.ok(paths.includes('test/binders/**'));
  assert.ok(paths.every(p => !p.startsWith('!')), 'negative path filters rejected');
  assert.doesNotMatch(block, /^    (?:branches|branches-ignore|paths-ignore|types):/m);
});

test('mobile parity and Flutter PR verification have no event-path or branch restrictions', async () => {
  for (const file of ['mobile-web-parity.yml', 'flutter-ci.yml']) {
    const workflow = await fs.readFile(new URL('../../.github/workflows/' + file, import.meta.url), 'utf8');
    assert.equal(prEventBlock(workflow).trim(), '', file + ' must emit on every PR path');
  }
});

test('required runtime, mobile and Flutter jobs cannot be conditionally skipped or ignored', async () => {
  for (const file of ['contracts-runtime-protection.yml', 'mobile-web-parity.yml', 'flutter-ci.yml']) {
    const workflow = await fs.readFile(new URL('../../.github/workflows/' + file, import.meta.url), 'utf8');
    assert.doesNotMatch(workflow, /^    (?:if|continue-on-error):/m, file);
  }
});

test('golden check display names are unique while release keeps the golden job dependency', async () => {
  const names = [];
  for (const file of ['flutter-ci.yml', 'flutter-build-apk.yml', 'release.yml']) {
    const workflow = await fs.readFile(new URL('../../.github/workflows/' + file, import.meta.url), 'utf8');
    const match = workflow.match(/^  golden-windows:\s*\n    name: ([^\n]+)$/m);
    assert.ok(match, file);names.push(match[1]);
    if (file === 'release.yml') assert.match(workflow, /^    needs: golden-windows\s*$/m);
  }
  assert.equal(new Set(names).size, 3);
});

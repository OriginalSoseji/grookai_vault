import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
const moduleUrl = new URL('../../apps/web/src/lib/vault/formatVaultEvidenceDate.ts', import.meta.url).href;
for (const timezone of ['America/Denver', 'America/Los_Angeles', 'Asia/Tokyo', 'UTC']) {
  test(`Vault evidence keeps imported civil day and labels timestamp convention in ${timezone}`, () => {
    const code = `import {formatVaultEvidenceDate as f} from ${JSON.stringify(moduleUrl)};
console.log(JSON.stringify([
 f('2026-12-05T00:00:00+00:00'),
 f('2026-03-08T00:00:00Z'),
 f('2026-11-01T00:00:00Z'),
 f('2026-12-05T23:30:00-07:00'),
 f('2026-12-06T08:30:00+02:00'),f(null),f('invalid')
]));`;
    const child = spawnSync(process.execPath, ['--experimental-strip-types', '--input-type=module', '-e', code], {
      env: {...process.env, TZ: timezone}, encoding: 'utf8', timeout: 15000,
    });
    assert.equal(child.status, 0, child.stderr);
    assert.deepEqual(JSON.parse(child.stdout), [
      'Dec 5, 2026 (UTC)', 'Mar 8, 2026 (UTC)', 'Nov 1, 2026 (UTC)',
      'Dec 6, 2026 (UTC)', 'Dec 6, 2026 (UTC)', null, null,
    ]);
  });
}

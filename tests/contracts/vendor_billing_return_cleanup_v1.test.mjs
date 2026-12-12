import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ts = require('typescript');
const enabled = { enabled: true, checkoutEnabled: true, environment: 'test' };
const flush = () => new Promise(resolve => setImmediate(resolve));

function harness({ returned = true } = {}) {
  const effects = [], requests = [], reads = [], updates = [];
  const module = { exports: {} };
  const jsx = (type, props, key) => ({ type, props, key });
  const code = ts.transpileModule(fs.readFileSync('apps/web/src/components/stores/VendorBillingManager.tsx', 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(code, {
    module, exports: module.exports, URL, URLSearchParams,
    window: { location: { search: returned ? '?checkout=returned' : '', assign() { assert.fail('A status refresh must not redirect to checkout'); } } },
    fetch(url, options) {
      assert.equal(url, '/api/vendor-billing/owner');
      assert.equal(options.credentials, 'same-origin');
      assert.equal(options.cache, 'no-store');
      requests.push({ method: options.method, body: options.body && JSON.parse(options.body) });
      if (options.method === 'GET') return new Promise(resolve => reads.push(value => resolve(Response.json(value))));
      assert.deepEqual(JSON.parse(options.body), { action: 'refresh' });
      return Promise.resolve(Response.json({ status: enabled }));
    },
    require(id) {
      if (id === 'react') return {
        useEffect(effect) { effects.push(effect); },
        useRef(value) { return { current: value }; },
        useState(value) { return [value, next => updates.push(next)]; },
      };
      if (id === 'react/jsx-runtime') return { jsx, jsxs: jsx };
      if (id === 'next/link') return () => null;
      if (id.endsWith('.module.css')) return {};
      throw new Error(`Unexpected runtime dependency: ${id}`);
    },
  });
  module.exports.default();
  assert.equal(effects.length, 1);
  return { effect: effects[0], requests, reads, updates };
}

test('a cleaned-up billing load cannot dispatch checkout-return verification', async () => {
  const h = harness();
  const cleanup = h.effect();
  cleanup();
  h.reads[0](enabled);
  await flush();
  assert.deepEqual(h.requests.map(r => r.method), ['GET']);
  assert.deepEqual(h.updates, []);
});

for (const order of [[0, 1], [1, 0]]) {
  test(`billing effect cleanup/replay dispatches one refresh with read order ${order.join(',')}`, async () => {
    const h = harness();
    h.effect()();
    const cleanup = h.effect();
    for (const index of order) {
      h.reads[index](enabled);
      await flush();
    }
    assert.deepEqual(h.requests.map(r => r.method), ['GET', 'GET', 'POST']);
    assert.deepEqual(h.requests[2].body, { action: 'refresh' });
    cleanup();
  });
}

test('disabled billing and ordinary visits do not request payment verification', async () => {
  for (const [returned, status] of [[true, { ...enabled, enabled: false }], [false, enabled]]) {
    const h = harness({ returned });
    const cleanup = h.effect();
    h.reads[0](status);
    await flush();
    assert.deepEqual(h.requests.map(r => r.method), ['GET']);
    cleanup();
  }
});

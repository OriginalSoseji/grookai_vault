import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const draftId = '00000000-0000-4000-8000-000000000001';
const requestId = '00000000-0000-4000-8000-000000000002';
const origin = 'https://grookai.example';

// Exercise the real route, body/origin guards and finite error projection.
// These unit adapters supply request context and RPC outcomes; real Auth/SQL
// acceptance is recorded separately and is not claimed by this suite.
function harness({ rpcError = null, data = { id: draftId }, authenticated = true } = {}) {
  const calls = { auth: 0, rpc: [], provider: 0 };
  const client = {
    auth: { async getUser() {
      calls.auth++;
      return { data: { user: authenticated ? { id: 'owner' } : null }, error: null };
    } },
    async rpc(name, args) { calls.rpc.push({ name, args }); return { data, error: rpcError }; },
  };
  function load(relative, dependencies) {
    const exports = {};
    const source = fs.readFileSync(new URL(`../../${relative}`, import.meta.url), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: {
      module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022,
    } }).outputText;
    vm.runInNewContext(compiled, { exports, Error, Object, TextDecoder, Uint8Array,
      require(name) {
        assert.ok(Object.hasOwn(dependencies, name), `Unadmitted route dependency: ${name}`);
        return dependencies[name];
      },
    }, { filename: relative });
    return exports;
  }
  const http = load('apps/web/src/lib/ebay/sellerHttp.ts', {
    'server-only': {},
    'next/server': { NextResponse: { json: (body, options) => Response.json(body, options) } },
    '@/lib/supabase/server': { createServerComponentClient: async () => client },
    '@/lib/getSiteOrigin': { getSiteOrigin: () => origin },
    '@/lib/collectorPreview': { collectorPreview: false },
    '../../../../../backend/ebay/seller_backend_service_v1.mjs': {
      createEbaySellerBackendService() { calls.provider++; throw new Error('Unexpected provider path'); },
    },
  });
  const route = load('apps/web/src/app/api/ebay/seller/route.ts', {
    'next/server': {}, '@/lib/ebay/sellerHttp': http,
  });
  function request(method, body, suppliedOrigin = origin, id = draftId) {
    const value = new Request(`${origin}/api/ebay/seller?draftId=${id}`, {
      method, headers: { origin: suppliedOrigin, authorization: 'Bearer unit-session',
        ...(body ? { 'content-type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    value.nextUrl = new URL(value.url);
    return value;
  }
  return { ...route, calls, request };
}

function assertPrivate(response) {
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  assert.equal(response.headers.get('vary'), 'Cookie, Authorization');
  assert.equal(response.headers.get('referrer-policy'), 'no-referrer');
}
const sale = () => ({ action: 'record_sale', draftId, requestId, revision: 1,
  salePriceCents: 1235, confirmed: true });

test('foreign and missing saved drafts return the same safe definitive denial', async () => {
  const bodies = [];
  for (const id of [draftId, '00000000-0000-4000-8000-000000000099']) {
    const h = harness({ rpcError: { message: 'seller_draft_not_owned' } });
    const response = await h.GET(h.request('GET', null, origin, id));
    assert.equal(response.status, 404); assertPrivate(response);
    const body = await response.json();
    assert.equal(body.code, 'seller_draft_not_owned');
    assert.equal(body.error, 'This listing draft is unavailable for your signed-in account.');
    bodies.push(body);
    assert.equal(h.calls.rpc.length, 1); assert.equal(h.calls.provider, 0);
  }
  assert.deepEqual(bodies[0], bodies[1]);
});

test('unknown saved-draft database errors remain private and unconfirmed', async () => {
  const h = harness({ rpcError: { message: 'postgres://secret-password@private-host/customer' } });
  const response = await h.GET(h.request('GET'));
  assert.equal(response.status, 503); assertPrivate(response);
  const body = await response.json();
  assert.equal(body.code, 'seller_result_unconfirmed');
  assert.doesNotMatch(JSON.stringify(body), /secret-password|private-host|customer/);
  assert.equal(h.calls.provider, 0);
});

test('owned draft reads retain their successful payload and private headers', async () => {
  const data = { id: draftId, revision: 2 };
  const h = harness({ data }); const response = await h.GET(h.request('GET'));
  assert.equal(response.status, 200); assertPrivate(response);
  assert.deepEqual(await response.json(), { draft: data });
  assert.equal(h.calls.rpc[0].name, 'ebay_seller_draft_status_v1');
  assert.equal(h.calls.rpc[0].args.p_draft_id, draftId);
  assert.equal(h.calls.provider, 0);
});

test('unverified sessions cannot inspect drafts or call the database RPC', async () => {
  const h = harness({ authenticated: false }); const response = await h.GET(h.request('GET'));
  assert.equal(response.status, 401); assertPrivate(response);
  assert.deepEqual(await response.json(), { error: 'Sign in to your grookai account.' });
  assert.equal(h.calls.auth, 1); assert.equal(h.calls.rpc.length, 0); assert.equal(h.calls.provider, 0);
});

test('a definitive sale request conflict asks the owner to refresh saved details', async () => {
  const h = harness({ rpcError: { message: 'seller_request_id_conflict' } });
  const response = await h.POST(h.request('POST', sale()));
  assert.equal(response.status, 409); assertPrivate(response);
  const body = await response.json();
  assert.equal(body.code, 'seller_request_id_conflict');
  assert.match(body.error, /different details.*Refresh the saved sale/);
  assert.equal(h.calls.rpc[0].name, 'ebay_seller_record_sale_v1');
  assert.equal(h.calls.provider, 0);
});

test('unknown sale database errors do not disclose private database text', async () => {
  const h = harness({ rpcError: { message: 'seller_secret-password@private-host' } });
  const response = await h.POST(h.request('POST', sale()));
  assert.equal(response.status, 503); assertPrivate(response);
  const body = await response.json();
  assert.equal(body.code, 'seller_result_unconfirmed');
  assert.doesNotMatch(JSON.stringify(body), /secret-password|private-host/);
  assert.equal(h.calls.provider, 0);
});

test('an unconfirmed sale is rejected before its RPC or any provider work', async () => {
  const h = harness(); const response = await h.POST(h.request('POST', { ...sale(), confirmed: false }));
  assert.equal(response.status, 400); assertPrivate(response);
  assert.equal((await response.json()).code, 'seller_confirmed_sale_amount_required');
  assert.equal(h.calls.rpc.length, 0); assert.equal(h.calls.provider, 0);
});

test('a foreign origin is refused before authentication and database work', async () => {
  const h = harness(); const response = await h.POST(h.request('POST', sale(), 'https://foreign.example'));
  assert.equal(response.status, 403); assertPrivate(response);
  assert.deepEqual(await response.json(), { error: 'Invalid request origin.' });
  assert.equal(h.calls.auth, 0); assert.equal(h.calls.rpc.length, 0); assert.equal(h.calls.provider, 0);
});

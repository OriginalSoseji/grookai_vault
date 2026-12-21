import test from 'node:test';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createDeletionRequestHandler, requestIdForSubject, requestRow, publicRequest, REQUEST_NAME } from '../../backend/account_deletion/account_deletion_request_v1.mjs';
import { createDeletionRequestStore, FAILURE_NAME, FAILURE_STATUS, failureAttemptRow } from '../../backend/account_deletion/account_deletion_request_store_v1.mjs';

const ts = createRequire(import.meta.url)('typescript');
const A='11111111-1111-4111-8111-111111111111', B='22222222-2222-4222-8222-222222222222';
const NOW='2026-12-14T18:00:00.000Z';
function fixture(filename=':memory:'){
 const db=new DatabaseSync(filename);db.exec('CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, document TEXT NOT NULL)');
 const trace={auth:0,clients:0,inserts:0,reads:0,network:0};let subject=A,lost=false,unavailable=false,requestUnavailable=false,failureUnavailable=false,lostFailure=false,wrongFailureAck=false,normalizeFailureTime=false;
 const client={from(table){assert.equal(table,'jobs');return {
  select(){return {eq(field,id){assert.equal(field,'id');return {async maybeSingle(){trace.reads++;if(unavailable)return {error:{code:'fixture_unavailable'}};const row=db.prepare('SELECT document FROM jobs WHERE id=?').get(id);return {data:row?JSON.parse(row.document):null,error:null};}};}};},
  insert(row) {
   trace.inserts++;
   return {
    select() {
     return {
      async single() {
       const failure=row.name===FAILURE_NAME;
       if(unavailable || (failure?failureUnavailable:requestUnavailable))return {error:{code:'fixture_unavailable'}};
       try {db.prepare('INSERT INTO jobs VALUES(?,?)').run(row.id,JSON.stringify(row));}
       catch(error){if(String(error).includes('UNIQUE'))return {error:{code:'23505'}};throw error;}
       if(failure && lostFailure){lostFailure=false;throw Error('fixture_lost_failure_acknowledgement_after_commit');}
       if(!failure && lost){lost=false;throw Error('fixture_lost_acknowledgement_after_commit');}
       const saved=structuredClone(row);
       if(failure && wrongFailureAck)saved.payload.request_id='aaaaaaaa-aaaa-8aaa-aaaa-aaaaaaaaaaaa';
       if(failure && normalizeFailureTime)saved.created_at=saved.created_at.replace('Z','+00:00');
       return {data:saved,error:null};
      },
     };
    },
   };
  },
 };}};
 const handle=createDeletionRequestHandler({authenticate:async()=>{trace.auth++;if(!subject)throw Error('fixture_missing_auth');return subject;},createStore:()=>{trace.clients++;return createDeletionRequestStore(client);},recordFailure:event=>createDeletionRequestStore(client).recordFailure(event),reportFailure:()=>{trace.fallbacks=(trace.fallbacks??0)+1;},clock:()=>NOW});
 const request=(method='POST',body={confirmation:'DELETE'},origin)=>new Request('https://fixture.invalid/account-deletion-request',{method,headers:{...(method==='POST'?{'content-type':'application/json'}:{}),...(origin?{origin}:{})},...(method==='POST'?{body:JSON.stringify(body)}:{})});
 return {db,trace,handle,request,client,setSubject:x=>subject=x,setLost:()=>lost=true,setUnavailable:x=>unavailable=x,setRequestUnavailable:x=>requestUnavailable=x,setFailureUnavailable:x=>failureUnavailable=x,setLostFailure:()=>lostFailure=true,setWrongFailureAck:()=>wrongFailureAck=true,setNormalizedFailureTime:()=>normalizeFailureTime=true,count:()=>db.prepare("SELECT count(*) AS n FROM jobs WHERE json_extract(document,'$.name')=?").get(REQUEST_NAME).n,rows:()=>db.prepare('SELECT document FROM jobs ORDER BY id').all().map(x=>JSON.parse(x.document))};
}

test('server-assigned UUID is stable, subject-bound and does not expose the user UUID',async()=>{
 const id=await requestIdForSubject(A);assert.equal(id,await requestIdForSubject(A.toUpperCase()));assert.notEqual(id,await requestIdForSubject(B));assert.match(id,/^[a-f0-9-]{14}8/);assert(!id.includes(A));
});
test('unauthenticated initiation never constructs a private client or reads/writes storage',async()=>{
 const f=fixture();f.setSubject(null);assert.equal((await f.handle(f.request())).status,401);assert.equal(f.trace.clients,0);assert.equal(f.count(),0);f.db.close();
});
test('request only persists an own private request; it never deletes any account or canonical data',async()=>{
 const f=fixture();const response=await f.handle(f.request());assert.equal(response.status,202);const {request}=await response.json();assert.equal(request.status,'requested');assert.equal(request.accountDeleted,false);assert.equal(f.count(),1);assert.equal(f.rows()[0].payload.subject_id,A);assert.equal(f.rows()[0].max_attempts,0);assert.equal(f.trace.network,0);f.db.close();
});
test('repeated and concurrent initiations leave exactly one durable request per subject',async()=>{
 const f=fixture();const responses=await Promise.all(Array.from({length:12},()=>f.handle(f.request())));assert(responses.every(x=>x.status===202));assert.equal(f.count(),1);f.db.close();
});
test('different authenticated subjects cannot select, overwrite or inspect each other',async()=>{
 const f=fixture();await f.handle(f.request());const before=JSON.stringify(f.rows());f.setSubject(B);assert.deepEqual(await(await f.handle(f.request('GET'))).json(),{request:null});await f.handle(f.request());assert.equal(f.count(),2);assert.equal(JSON.stringify(f.rows().filter(x=>x.payload.subject_id===A)),before);f.db.close();
});
test('client-selected subject, request IDs or extra fields are rejected before storage access',async()=>{
 const f=fixture();for(const body of [{confirmation:'DELETE',subject_id:B},{confirmation:'DELETE',requestId:A},{confirmation:'DELETE',apply:true},{confirmation:'delete'},null,[],{}])assert.equal((await f.handle(f.request('POST',body))).status,400);assert.equal(f.trace.clients,0);f.db.close();
});
test('GET is read-only and a query cannot request another subject',async()=>{
 const f=fixture();assert.equal((await f.handle(f.request('GET'))).status,200);assert.equal(f.trace.inserts,0);const r=new Request('https://fixture.invalid/account-deletion-request?user_id='+B);assert.equal((await f.handle(r)).status,400);assert.equal(f.trace.inserts,0);f.db.close();
});
test('unapproved browser origins and methods refuse before authentication or private storage',async()=>{
 const f=fixture();assert.equal((await f.handle(f.request('POST',{confirmation:'DELETE'},'https://attacker.invalid'))).status,403);assert.equal((await f.handle(f.request('DELETE'))).status,405);assert.equal(f.trace.auth,0);assert.equal(f.trace.clients,0);f.db.close();
});
test('approved browser preflight and bearer-native route need no wildcard CORS or cookies',async()=>{
 const f=fixture();const r=await f.handle(new Request('https://fixture.invalid/',{method:'OPTIONS',headers:{origin:'https://grookaivault.com'}}));assert.equal(r.status,200);assert.equal(r.headers.get('access-control-allow-origin'),'https://grookaivault.com');assert.equal(r.headers.get('access-control-allow-credentials'),null);assert.equal(f.trace.clients,0);f.db.close();
});
test('lost post-commit acknowledgement preserves one request and GET independently recovers it',async()=>{
 const f=fixture();f.setLost();const r=await f.handle(f.request());assert.equal(r.status,503);assert.equal(f.count(),1);const inserts=f.trace.inserts;const readback=await(await f.handle(f.request('GET'))).json();assert.equal(readback.request.status,'requested');assert.equal(f.trace.inserts,inserts);await f.handle(f.request());assert.equal(f.count(),1);f.db.close();
});
test('unavailable database never acknowledges receipt or completion',async()=>{
 const f=fixture();f.setUnavailable(true);assert.equal((await f.handle(f.request())).status,503);assert.equal((await f.handle(f.request('GET'))).status,503);assert.equal(f.count(),0);f.db.close();
});
test('colliding unrelated jobs remain byte-identical and cannot be presented as own requests',async()=>{
 const f=fixture(),id=await requestIdForSubject(A),other={id,name:'unrelated_existing_job',payload:{private:'fixture'},status:'queued'};f.db.prepare('INSERT INTO jobs VALUES(?,?)').run(id,JSON.stringify(other));const own=()=>f.rows().filter(x=>x.id===id);const before=JSON.stringify(own());assert.equal((await f.handle(f.request())).status,409);assert.equal((await f.handle(f.request('GET'))).status,409);assert.equal(JSON.stringify(own()),before);assert.equal(f.rows().filter(x=>x.name===FAILURE_NAME).length,2);f.db.close();
});
test('request records cannot enter the retained generic queued/error retry status filter',async()=>{
 const row=requestRow(await requestIdForSubject(A),A,NOW);assert.notEqual(row.status,'queued');assert.notEqual(row.status,'error');assert.equal(row.max_attempts,0);assert.equal(row.attempts,0);assert.equal(row.name,REQUEST_NAME);
});
test('status alone cannot claim completed deletion without bound independent readback evidence',async()=>{
 const id=await requestIdForSubject(A),row=requestRow(id,A,NOW);row.status='account_deletion_completed_v1';assert.throws(()=>publicRequest(row,id,A),/conflict/);row.payload.completion_evidence={version:1,request_id:id,auth_user_absent:true,user_storage_absent:true,account_data_reconciled:true,retained_history_qualified:true,plan_sha256:'a'.repeat(64),independent_readback_sha256:'b'.repeat(64)};assert.throws(()=>publicRequest(row,id,A),/conflict/);row.payload.subject_id=null;assert.equal(publicRequest(row,id,A).accountDeleted,true);row.payload.completion_evidence.request_id=await requestIdForSubject(B);assert.throws(()=>publicRequest(row,id,A),/conflict/);
});
test('oversized, invalid JSON and mismatched content-type bodies never reach private storage',async()=>{
 const f=fixture();for(const r of [new Request('https://fixture.invalid/',{method:'POST',headers:{'content-type':'application/json'},body:'x'.repeat(2049)}),new Request('https://fixture.invalid/',{method:'POST',headers:{'content-type':'application/json'},body:'{broken'}),new Request('https://fixture.invalid/',{method:'POST',headers:{'content-type':'text/plain'},body:'{}'})])assert.equal((await f.handle(r)).status,400);assert.equal(f.trace.clients,0);f.db.close();
});
test('acknowledged own request survives closing and reopening the actual isolated SQLite fixture',async()=>{
 const root=process.env.GROOKAI_DELETION_TEST_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(),'grookai-account-deletion-fixture-'));
 assert(fs.statSync(root).isDirectory());const filename=path.join(root,'request-durable-fixture.sqlite');assert(!fs.existsSync(filename));
 const first=fixture(filename);await first.handle(first.request());const before=JSON.stringify(first.rows());first.db.close();
 const reopened=fixture(filename);const response=await reopened.handle(reopened.request('GET'));assert.equal(response.status,200);assert.equal((await response.json()).request.status,'requested');assert.equal(reopened.trace.inserts,0);assert.equal(JSON.stringify(reopened.rows()),before);reopened.db.close();
});

test('a failed initial request insert durably records a separate failure without manufacturing a request',async()=>{
 const f=fixture();f.setRequestUnavailable(true);const r=await f.handle(f.request());const body=await r.json();
 assert.equal(r.status,503);assert.equal(f.count(),0);assert.equal(body.failureRecorded,true);
 const events=f.rows().filter(x=>x.name===FAILURE_NAME);assert.equal(events.length,1);assert.equal(events[0].id,body.failureRecordId);
 assert.equal(events[0].payload.request_id,body.requestId);assert.equal(events[0].payload.error_code,'account_deletion_request_storage_unavailable');
 assert.equal(events[0].status,FAILURE_STATUS);assert.equal(events[0].max_attempts,0);assert.equal(events[0].attempts,0);
 assert(!JSON.stringify(events).includes(A));assert.equal(f.trace.inserts,2);assert.equal(f.trace.fallbacks??0,0);f.db.close();
});

test('lost request acknowledgement records uncertainty and still independently recovers the one original request',async()=>{
 const f=fixture();f.setLost();const response=await f.handle(f.request());const body=await response.json();
 assert.equal(response.status,503);assert.equal(body.failureRecorded,true);assert.equal(f.count(),1);assert.equal(f.rows().length,2);
 const reads=await(await f.handle(f.request('GET'))).json();assert.equal(reads.request.status,'requested');assert.equal(reads.request.accountDeleted,false);
 assert.equal(f.trace.inserts,2);f.db.close();
});

test('complete storage outage remains unrecorded uncertainty with no false durable receipt or retry',async()=>{
 const f=fixture();f.setUnavailable(true);const response=await f.handle(f.request());const body=await response.json();
 assert.equal(response.status,503);assert.equal(body.failureRecorded,false);assert.equal(body.failureRecordId,undefined);
 assert.equal(body.checkStatusBeforeResubmitting,true);assert.equal(f.rows().length,0);assert.equal(f.trace.inserts,2);assert.equal(f.trace.fallbacks,1);f.db.close();
});

test('lost failure acknowledgement never retries or claims its already committed failure receipt',async()=>{
 const f=fixture();f.setRequestUnavailable(true);f.setLostFailure();const response=await f.handle(f.request());const body=await response.json();
 assert.equal(response.status,503);assert.equal(body.failureRecorded,false);assert.equal(body.failureRecordId,undefined);
 assert.equal(f.count(),0);assert.equal(f.rows().filter(x=>x.name===FAILURE_NAME).length,1);assert.equal(f.trace.inserts,2);f.db.close();
});

test('a mismatched failure acknowledgement is refused without changing the committed event or retrying',async()=>{
 const f=fixture();f.setRequestUnavailable(true);f.setWrongFailureAck();const response=await f.handle(f.request());const body=await response.json();
 assert.equal(body.failureRecorded,false);assert.equal(body.failureRecordId,undefined);assert.equal(f.trace.inserts,2);
 assert.equal(f.rows()[0].payload.request_id,body.requestId);assert.equal(f.trace.fallbacks,1);f.db.close();
});

test('equivalent PostgreSQL timestamp serialization still verifies the exact failure receipt',async()=>{
 const f=fixture();f.setRequestUnavailable(true);f.setNormalizedFailureTime();const body=await(await f.handle(f.request())).json();
 assert.equal(body.failureRecorded,true);assert.equal(f.rows()[0].id,body.failureRecordId);f.db.close();
});

test('failure rows whitelist safe detail and cannot select a subject or leak transport error text',async()=>{
 const event={id:'33333333-3333-4333-8333-333333333333',requestId:await requestIdForSubject(A),operation:'POST',code:'account_deletion_request_storage_unavailable',at:NOW,
  subject_id:A,error:'fixture_secret_must_not_be_stored',payload:{target:B}};
 const row=failureAttemptRow(event);assert.deepEqual(Object.keys(row.payload).sort(),['error_code','error_detail','operation','request_id','version']);
 assert(!JSON.stringify(row).includes(A));assert(!JSON.stringify(row).includes(B));assert(!JSON.stringify(row).includes('fixture_secret'));
 for(const patch of [{id:event.requestId},{requestId:event.id},{code:'arbitrary_error'},{operation:'DELETE'},{at:'invalid'}])assert.throws(()=>failureAttemptRow({...event,...patch}),/invalid_failure/);
});

test('the endpoint refuses construction without an explicit durable recorder',()=>{
 assert.throws(()=>createDeletionRequestHandler({authenticate:async()=>A,createStore:()=>({})}),/durable_failure_recorder_required/);
});

test('failure receipts themselves survive closing and reopening the actual isolated SQLite fixture',async()=>{
 const root=process.env.GROOKAI_DELETION_TEST_DIR ?? fs.mkdtempSync(path.join(os.tmpdir(),'grookai-account-deletion-failure-fixture-'));assert(fs.statSync(root).isDirectory());const filename=path.join(root,'failure-durable-fixture.sqlite');assert(!fs.existsSync(filename));
 const f=fixture(filename);f.setRequestUnavailable(true);const body=await(await f.handle(f.request())).json();assert.equal(body.failureRecorded,true);
 const before=JSON.stringify(f.rows());f.db.close();const reopened=fixture(filename);assert.equal(JSON.stringify(reopened.rows()),before);
 assert.equal(reopened.count(),0);const status=await(await reopened.handle(reopened.request('GET'))).json();assert.equal(status.request,null);reopened.db.close();
});

// Keep the Edge entry, key selection and authentication real. Only the runtime
// environment and the SDK boundary are supplied by this isolated fixture.
function edgeFixture(f, configuration) {
  const env = { SUPABASE_URL: 'https://fixture.invalid', ...configuration };
  let handle;
  const clients = [];
  const sdk = {
    createClient(url, key, options) {
      clients.push({ url, key, options });
      if (options?.auth) return f.client;
      return { auth: { getUser: async token => ({
        data: { user: token === 'fixture-user' ? { id: A } : null }, error: null,
      }) } };
    },
  };
  const deno = { env: { get: name => env[name] }, serve: callback => { handle = callback; } };
  function load(file, imports) {
    const source = fs.readFileSync(new URL('../../supabase/functions/' + file, import.meta.url), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    vm.runInNewContext(outputText, {
      exports, Deno: deno,
      require(name) {
        assert.ok(Object.hasOwn(imports, name), 'Unexpected Edge import ' + name);
        return imports[name];
      },
    }, { filename: file });
    return exports;
  }
  const sdkModule = 'https://esm.sh/@supabase/supabase-js@2.81.1';
  const auth = load('_shared/auth.ts', {
    [sdkModule]: sdk,
    './key_resolver.ts': load('_shared/key_resolver.ts', {}),
  });
  load('account-deletion-request/index.ts', {
    [sdkModule]: sdk,
    '../_shared/auth.ts': auth,
    '../../../backend/account_deletion/account_deletion_request_v1.mjs': { createDeletionRequestHandler },
    '../../../backend/account_deletion/account_deletion_request_store_v1.mjs': { createDeletionRequestStore },
  });
  return {
    clients,
    send(method) {
      const req = f.request(method);
      req.headers.set('Authorization', 'Bearer fixture-user');
      return handle(req);
    },
  };
}

for (const [label, configuration, expected] of [
  ['hosted default', { SUPABASE_SECRET_KEYS: '{"default":"named-fixture"}' }, 'named-fixture'],
  ['selected key takes precedence', {
    SUPABASE_SECRET_KEYS: '{"default":"other-fixture","active":"selected-fixture"}',
    SUPABASE_SECRET_KEY_NAME: 'active', SUPABASE_SECRET_KEY: 'local-fixture',
  }, 'selected-fixture'],
  ['local key', { SUPABASE_SECRET_KEY: 'local-fixture' }, 'local-fixture'],
]) {
  test('deletion request auth and private storage use the same configuration - ' + label, async t => {
    const f = fixture();
    t.after(() => f.db.close());
    const edge = edgeFixture(f, configuration);
    assert.equal((await edge.send('GET')).status, 200);
    f.setRequestUnavailable(true);
    const failed = await edge.send('POST');
    assert.equal(failed.status, 503);
    assert.equal((await failed.json()).failureRecorded, true);
    assert.equal(f.count(), 0);
    f.setRequestUnavailable(false);
    assert.equal((await edge.send('POST')).status, 202);
    assert.equal((await (await edge.send('GET')).json()).request.status, 'requested');
    assert.equal(f.count(), 1);
    assert.ok(edge.clients.every(client => client.url === 'https://fixture.invalid' && client.key === expected));
    for (const { options } of edge.clients.filter(client => client.options?.auth)) {
      assert.equal(options.global, undefined);
      assert.equal(options.auth.persistSession, false);
      assert.equal(options.auth.autoRefreshToken, false);
    }
  });
}

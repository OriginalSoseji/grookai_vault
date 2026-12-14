import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {executeReadOnlyContractsDriftV1 as execute} from '../../scripts/contracts/drift_audit_database_config_v1.mjs';
import {observeContractsDriftPhasesV1 as observe} from '../../scripts/contracts/observe_drift_phases_v1.mjs';
const sql=fs.readFileSync(new URL('../../scripts/contracts/drift_audit_v1.sql',import.meta.url),'utf8');
const secret='synthetic-password-DO-NOT-LOG';
function fixture({failAt,code='57014',badTls=false,badStartup=false,badState=false,badMaturity=false}={}) {
 const calls=[],failure=Object.assign(new Error(secret),{code,detail:secret,query:secret});
 const result={rows:[{issue_name:'synthetic',row_count:'0',private_customer_field:secret}]};
 const client={connection:{stream:{encrypted:true,authorized:!badTls}},calls,
  async connect(){assert.equal(this,client);calls.push(['connect']);if(failAt==='connect')throw failure;},
  async end(){assert.equal(this,client);calls.push(['end']);if(failAt==='end')throw failure;},
  async query(...args){assert.equal(this,client);calls.push(['query',...args]);const q=args[0];
   const stage=q===sql?'contracts_drift_audit':q==='rollback'?'rollback':q.startsWith('begin')?'begin_readonly':q.includes('startup_read_only')?'startup_readonly':q.includes('pg_stat_ssl')?'transaction_readonly_tls':'canonical_maturity';
   if(failAt===stage)throw failure;
   if(stage==='contracts_drift_audit')return result;
   if(stage==='startup_readonly')return{rows:[{startup_read_only:badStartup?'off':'on',transaction_read_only:'on',database:'postgres',role:'postgres'}]};
   if(stage==='transaction_readonly_tls')return{rows:[{transaction_read_only:'on',tls:!badState}]};
   if(stage==='canonical_maturity')return{rows:[{card_prints:badMaturity?'0':'40000',sets:'150',card_print_traits:'5000'}]};
   return{rows:[]};
  }};return {client,failure,result};
}
function assertSafe(events) {
 assert.ok(!JSON.stringify(events).includes(secret));
 for(const e of events){assert.deepEqual(Object.keys(e).sort(),(e.status==='failed'?['event','phase','status','elapsed_ms','code']:['event','phase','status','elapsed_ms']).sort());assert.ok(Object.isFrozen(e));assert.equal(e.event,'contracts_drift_phase_v1');assert.ok(Number.isInteger(e.elapsed_ms)&&e.elapsed_ms>=0);}
}
test('original executor forwards exact calls/results once, with finite phase timing and no private values',async()=>{
 const raw=fixture(),watched=fixture(),events=[];
 const expected=await execute(raw.client,sql);const got=await execute(observe(watched.client,sql,e=>events.push(e)),sql);
 assert.deepEqual(watched.client.calls,raw.client.calls);assert.deepEqual(got,expected);
 assert.equal(watched.client.calls.filter(x=>x[1]===sql).length,1);
 const phases=['connect','startup_readonly','begin_readonly','transaction_readonly_tls','canonical_maturity','contracts_drift_audit','rollback','end'];
 assert.deepEqual(events.map(x=>[x.phase,x.status]),phases.flatMap(p=>[[p,'started'],[p,'completed']]));assertSafe(events);
});
for(const phase of ['connect','startup_readonly','begin_readonly','transaction_readonly_tls','canonical_maturity','contracts_drift_audit','rollback','end'])test('original error object, cleanup, call count and failure code preserved at '+phase,async()=>{
 const raw=fixture({failAt:phase}),watched=fixture({failAt:phase}),events=[];
 await assert.rejects(()=>execute(raw.client,sql),e=>e===raw.failure);
 await assert.rejects(()=>execute(observe(watched.client,sql,e=>events.push(e)),sql),e=>e===watched.failure);
 assert.deepEqual(watched.client.calls,raw.client.calls);assert.ok(events.some(x=>x.phase===phase&&x.status==='failed'&&x.code==='57014'));assertSafe(events);
});
for(const code of ['bad '+secret,secret+'\n57014',undefined,'x'.repeat(100),'',null])test('untrusted code/message is redacted '+String(code).length,async()=>{
 const f=fixture({failAt:'contracts_drift_audit'});f.failure.code=code;const events=[];
 await assert.rejects(()=>execute(observe(f.client,sql,e=>events.push(e)),sql),e=>e===f.failure);
 assert.equal(events.find(x=>x.status==='failed').code,'UNEXPECTED_ERROR');assertSafe(events);
});
for(const field of ['badTls','badStartup','badState','badMaturity'])test('original fail-closed refusal cannot be converted into audit acceptance: '+field,async()=>{
 const a=fixture({[field]:true}),b=fixture({[field]:true}),events=[];let code;
 await assert.rejects(()=>execute(a.client,sql),e=>{code=e.code;return true;});
 await assert.rejects(()=>execute(observe(b.client,sql,e=>events.push(e)),sql),e=>e.code===code);
 assert.deepEqual(b.client.calls,a.client.calls);assert.equal(b.client.calls.filter(x=>x[1]===sql).length,0);assertSafe(events);
});
test('changed audit SQL is rejected before any observation or connection',async()=>{
 const f=fixture(),events=[];await assert.rejects(()=>execute(observe(f.client,sql,e=>events.push(e)),sql+'\n'),{code:'DRIFT_SQL_PIN_MISMATCH'});assert.deepEqual(f.client.calls,[]);assert.deepEqual(events,[]);
});
for(const failure of [false,true])test('reporter exception does not change original execution outcome '+failure,async()=>{
 const a=fixture({failAt:failure?'contracts_drift_audit':undefined});const decorated=observe(a.client,sql,()=>{throw Error(secret);});
 if(failure)await assert.rejects(()=>execute(decorated,sql),e=>e===a.failure);else assert.ok((await execute(decorated,sql)).rows);
 assert.equal(a.client.calls.filter(x=>x[1]===sql).length,1);
});
test('arbitrary query arguments, object identity and results are forwarded without mutation or logging',async()=>{
 const q={text:secret,values:[secret]},args=[q,Symbol('synthetic')],value={},events=[];let got;
 const c={connection:{stream:{}},async query(...a){assert.equal(this,c);got=a;return value;}};
 assert.equal(await observe(c,sql,e=>events.push(e)).query(...args),value);assert.equal(got[0],q);assert.equal(got[1],args[1]);assert.equal(events[0].phase,'other_query');assertSafe(events);
});

for(const kind of ['symbol','throwing_getter','throwing_conversion'])test('malformed error-code inspection cannot replace original executor failure: '+kind,async()=>{
 const f=fixture({failAt:'contracts_drift_audit'}),events=[];
 if(kind==='throwing_getter')Object.defineProperty(f.failure,'code',{get(){throw Error(secret);}});
 else f.failure.code=kind==='symbol'?Symbol(secret):{toString(){throw Error(secret);}};
 await assert.rejects(()=>execute(observe(f.client,sql,e=>events.push(e)),sql),e=>e===f.failure);
 assert.equal(events.find(e=>e.status==='failed').code,'UNEXPECTED_ERROR');assertSafe(events);
});

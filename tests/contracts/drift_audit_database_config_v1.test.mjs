import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {contractsDriftDatabaseConfigV1 as config, executeReadOnlyContractsDriftV1 as execute} from '../../scripts/contracts/drift_audit_database_config_v1.mjs';

const url = 'postgresql://postgres:synthetic-only@db.ycdxbpibncqcchqiihfz.supabase.co:5432/postgres';
const sql = fs.readFileSync(new URL('../../scripts/contracts/drift_audit_v1.sql',import.meta.url),'utf8');
test('fixed canonical route, pinned CA, hostname TLS and startup read-only are explicit',()=>{
 const c=config(url);assert.equal(c.host,'db.ycdxbpibncqcchqiihfz.supabase.co');assert.equal(c.port,5432);
 assert.equal(c.user,'postgres');assert.equal(c.database,'postgres');assert.equal(c.password,'synthetic-only');
 assert.equal(c.ssl.rejectUnauthorized,true);assert.equal(c.ssl.servername,c.host);assert.match(c.ssl.ca,/BEGIN CERTIFICATE/);
 assert.equal(c.options,'-c default_transaction_read_only=on -c statement_timeout=60000 -c lock_timeout=5000');
 assert.equal(c.connectionTimeoutMillis,15000);assert.equal(c.query_timeout,65000);assert.equal(c.connectionString,undefined);
});
for(const suffix of ['', '?sslmode=require','?sslmode=verify-ca','?sslmode=verify-full'])test('URI TLS option cannot replace enforced verified TLS '+suffix,()=>{
 const c=config(url+suffix);assert.equal(c.ssl.rejectUnauthorized,true);assert.equal(c.ssl.servername,c.host);
});
const refusals={
 missing:undefined, malformed:'not a URL', 'wrong protocol':url.replace('postgresql:','http:'),
 'wrong project':url.replace('ycdxbpibncqcchqiihfz','aaaaaaaaaaaaaaaaaaaa'),
 'suffix impersonation':url.replace('.supabase.co','.supabase.co.evil.invalid'),
 'pooler route':url.replace('db.ycdxbpibncqcchqiihfz.supabase.co','aws-0-us-west-1.pooler.supabase.com'),
 'loopback route':url.replace('db.ycdxbpibncqcchqiihfz.supabase.co','127.0.0.1'),
 'wrong port':url.replace(':5432',':6543'), 'wrong database':url.replace('/postgres','/template1'),
 'wrong role':url.replace('//postgres:','//other:'), 'missing password':url.replace(':synthetic-only',''),
 'fragment':url+'#ignored', 'SSL disabled':url+'?sslmode=disable',
 'CA override':url+'?sslrootcert=/tmp/other.pem','host override':url+'?host=evil.invalid',
 'startup read-only override':url+'?options=-c%20default_transaction_read_only%3Doff',
 'duplicate sslmode':url+'?sslmode=require&sslmode=verify-full',
 'invalid password encoding':url.replace('synthetic-only','%XX'),
};
for(const[name,value]of Object.entries(refusals))test('rejects '+name+' before client construction',()=>{
 assert.throws(()=>config(value),e=>/^DRIFT_/.test(e.code)&&!e.message.includes('synthetic-only'));
});
function client(overrides={}){
 const calls=[];let audits=0;const c={calls,connection:{stream:{encrypted:true,authorized:true}},
 async connect(){calls.push('connect');if(overrides.connectFailure)throw Error('synthetic connect failure');},
 async end(){calls.push('end');},async query(q){calls.push(q);
  if(q===sql){audits++;if(overrides.auditFailure)throw Error('synthetic SQL failure');return{rows:[{issue_name:'synthetic',row_count:'0'}]};}
  if(q.includes("as startup_read_only"))return{rows:[{startup_read_only:'on',transaction_read_only:'on',database:'postgres',role:'postgres',...(overrides.startup??{})}]};
  if(q.includes('pg_stat_ssl'))return{rows:[{transaction_read_only:'on',tls:true,...(overrides.transaction??{})}]};
  if(q.includes('count(*)'))return{rows:[{card_prints:'40000',sets:'150',card_print_traits:'5000',...(overrides.maturity??{})}]};
  return{rows:[]};
 },get audits(){return audits;}};
 if(overrides.stream)c.connection.stream={...c.connection.stream,...overrides.stream};return c;
}
test('verified read-only session runs unchanged SQL once and rolls back before end',async()=>{
 const c=client(),result=await execute(c,sql);assert.equal(c.audits,1);assert.equal(result.transport.startup_read_only,true);
 assert.equal(result.transport.transaction_read_only,true);assert.equal(result.transport.verified_tls,true);
 assert.ok(c.calls.indexOf('begin isolation level repeatable read read only')<c.calls.indexOf(sql));
 assert.deepEqual(c.calls.slice(-2),['rollback','end']);assert.equal(c.calls.filter(x=>x==='commit').length,0);
});
for(const[name,opts]of Object.entries({
 'unencrypted socket':{stream:{encrypted:false}},'unverified certificate':{stream:{authorized:false}},
 'startup writable':{startup:{startup_read_only:'off'}},'startup transaction writable':{startup:{transaction_read_only:'off'}},
 'unexpected database':{startup:{database:'template1'}},'unexpected role':{startup:{role:'other'}},
 'transaction writable':{transaction:{transaction_read_only:'off'}},'server TLS absent':{transaction:{tls:false}},
 'cards below maturity':{maturity:{card_prints:'39999'}},'sets below maturity':{maturity:{sets:'149'}},
 'traits below maturity':{maturity:{card_print_traits:'4999'}},'missing maturity value':{maturity:{sets:undefined}},
 'invalid maturity count':{maturity:{card_prints:'NaN'}},
}))test('refuses audit SQL when '+name,async()=>{
 const c=client(opts);await assert.rejects(()=>execute(c,sql),e=>/^DRIFT_/.test(e.code));assert.equal(c.audits,0);assert.equal(c.calls.at(-1),'end');
});
test('changed SQL refuses before connection',async()=>{
 const c=client();await assert.rejects(()=>execute(c,sql+'\n'),{code:'DRIFT_SQL_PIN_MISMATCH'});assert.deepEqual(c.calls,[]);
});
test('connection failure closes client and never audits',async()=>{
 const c=client({connectFailure:true});await assert.rejects(()=>execute(c,sql));assert.equal(c.audits,0);assert.deepEqual(c.calls,['connect','end']);
});
test('audit failure rolls back and closes without accepted result',async()=>{
 const c=client({auditFailure:true});await assert.rejects(()=>execute(c,sql));assert.equal(c.audits,1);assert.deepEqual(c.calls.slice(-2),['rollback','end']);
});

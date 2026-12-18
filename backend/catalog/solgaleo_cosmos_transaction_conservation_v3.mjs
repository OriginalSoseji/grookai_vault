import assert from 'node:assert/strict';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
import {readM6aTransactionPreservationV2,assertM6aTransactionPreservationV2} from './m6a_transaction_preservation_v2.mjs';
import {assertWarehouseTransactionContextV1} from '../warehouse/transaction_context_v1.mjs';
import {readSolgaleoCosmosConservationFrameV3,assertSolgaleoCosmosConservationUnchangedV3} from './solgaleo_cosmos_conservation_reader_v3.mjs';

export const SOLGALEO_COSMOS_TRANSACTION_CONSERVATION_V3='SOLGALEO_COSMOS_TRANSACTION_CONSERVATION_V3';
const contexts=new WeakMap();
const rows=async(c,sql,args=[])=>(await c.query(sql,args)).rows;
const same=(a,b,message)=>assert.equal(hash(a),hash(b),message);
const qi=value=>{assert.match(value,/^[a-z_][a-z0-9_]*$/);return '"'+value+'"';};

async function allSchemaState(c){
 const counters=await rows(c,"select relid::text oid,schemaname schema,relname name,n_tup_ins::text inserts,n_tup_upd::text updates,n_tup_del::text deletes from pg_stat_xact_all_tables where schemaname !~ '^pg_' and schemaname<>'information_schema' order by schemaname,relname");
 const storage=await rows(c,"select c.oid::text oid,n.nspname schema,c.relname name,c.relkind,c.relfilenode::text storage_node,c.relispopulated populated from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in('r','p','m','S') and n.nspname !~ '^pg_' and n.nspname<>'information_schema' order by n.nspname,c.relname");
 const sequences=[];for(const n of storage.filter(x=>x.relkind==='S'))sequences.push({schema:n.schema,name:n.name,...(await rows(c,`select last_value::text,log_cnt::text,is_called from ${qi(n.schema)}.${qi(n.name)}`))[0]});
 return {counters,storage,sequences};
}

// The baseline stays in this module. A JSON file or caller-owned counter array
// cannot serve as transaction authority; the token is bound to one live XID.
export async function captureSolgaleoCosmosConservationV3(c,{sourceCommitSha,approvedFrame}={}){
 const tx=await assertWarehouseTransactionContextV1(c,{serializable:true});
 const native=await readM6aTransactionPreservationV2(c),all=await allSchemaState(c);
 for(const row of all.counters)for(const key of ['inserts','updates','deletes'])assert.equal(BigInt(row[key]),0n,'SOLGALEO_CONSERVATION_CAPTURE_AFTER_MUTATION');
 const graph=await readSolgaleoCosmosConservationFrameV3(c,{sourceCommitSha,readMode:'transaction'});
 same(graph.counter_inventory,all.counters.map(({oid,schema,name})=>({oid,schema,name})),'SOLGALEO_CONSERVATION_COUNTER_SCOPE_CHANGED');
 if(approvedFrame)assertSolgaleoCosmosConservationUnchangedV3(approvedFrame,graph);
 const token=Object.freeze({version:SOLGALEO_COSMOS_TRANSACTION_CONSERVATION_V3});
 contexts.set(token,{c,tx,native,all,graph,sourceCommitSha});return token;
}

export async function proveSolgaleoCosmosConservationV3(c,token){
 const before=contexts.get(token);assert.ok(before,'SOLGALEO_OPAQUE_CONSERVATION_CONTEXT_REQUIRED');assert.equal(before.c,c,'SOLGALEO_CONSERVATION_CLIENT_CHANGED');
 const tx=await assertWarehouseTransactionContextV1(c,{serializable:true});same(tx,before.tx,'SOLGALEO_CONSERVATION_TRANSACTION_CHANGED');
 const afterGraph=await readSolgaleoCosmosConservationFrameV3(c,{sourceCommitSha:before.sourceCommitSha,readMode:'transaction'});
 const graphProof=assertSolgaleoCosmosConservationUnchangedV3(before.graph,afterGraph);
 const transition=before.graph.phase+'>'+afterGraph.phase;
 assert.ok(['before>before','before>exact','exact>exact'].includes(transition),'SOLGALEO_CONSERVATION_INVALID_TRANSITION');
 const inserts=transition==='before>exact'?{raw_imports:1,card_printings:1,card_printing_truth_reviews:1}:{};
 const native=await assertM6aTransactionPreservationV2(c,before.native,{inserts}),after=await allSchemaState(c);
 same(after.storage,before.all.storage,'SOLGALEO_ALL_SCHEMA_STORAGE_CHANGED');same(after.sequences,before.all.sequences,'SOLGALEO_USER_SEQUENCE_CHANGED');
 same(after.counters.map(({oid,schema,name})=>({oid,schema,name})),before.all.counters.map(({oid,schema,name})=>({oid,schema,name})),'SOLGALEO_ALL_SCHEMA_COUNTER_SCOPE_CHANGED');
 for(let i=0;i<after.counters.length;i++)for(const [key,expected]of [['inserts',after.counters[i].schema==='public'?(inserts[after.counters[i].name]??0):0],['updates',0],['deletes',0]])assert.equal(BigInt(after.counters[i][key])-BigInt(before.all.counters[i][key]),BigInt(expected),'SOLGALEO_ALL_SCHEMA_UNEXPECTED_MUTATION:'+after.counters[i].schema+'.'+after.counters[i].name+':'+key);
 return {...native,version:SOLGALEO_COSMOS_TRANSACTION_CONSERVATION_V3,native_preservation_version:native.version,all_schema_relations:after.counters.length,all_user_sequences:after.sequences.length,graph:graphProof,json_existing_row_conservation_proven:true,json_global_reference_absence_proven:false,json_global_scan_performed:false,opaque_same_client_xid:true,transition};
}

import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';

export const M6A_TRANSACTION_PRESERVATION_V2='M6A_TRANSACTION_PRESERVATION_V2';
const qi=value=>{assert.match(value,/^[a-z0-9_]+$/);return '"'+value+'"';};
const literal=value=>"'"+value.replaceAll("'","''")+"'";
const rows=async(c,sql,args=[])=>(await c.query(sql,args)).rows;
const receipts=new WeakSet();

// Production callbacks are restricted to this filesystem-only closure. No
// caller-supplied code can disable statistics or reset counters before proof.
export function createM6aCommitReceiptWriterV2({outDir,mode}){
 assert.ok(path.isAbsolute(outDir));assert.ok(['preflight','rollback','apply'].includes(mode));
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const directory=path.resolve(outDir),relative=path.relative(root,directory);
 assert.ok(relative.startsWith('..'+path.sep)||path.isAbsolute(relative),'M6A_RECEIPT_OUTSIDE_SOURCE_REQUIRED');
 const write=async value=>{fs.mkdirSync(directory,{recursive:true});const file=path.join(directory,mode+'-before-commit.json'),fd=fs.openSync(file,'wx',0o600);try{fs.writeFileSync(fd,JSON.stringify(value,null,2)+'\n');fs.fsyncSync(fd);}finally{fs.closeSync(fd);}};
 receipts.add(write);return Object.freeze(write);
}
export function assertM6aCommitReceiptWriterV2(callback){assert.ok(receipts.has(callback),'M6A_FILESYSTEM_ONLY_PRECOMMIT_RECEIPT_REQUIRED');}

export async function readM6aTransactionPreservationV2(c){
 await c.query('set local search_path=public,extensions');
 const statisticsRole=(await rows(c,"select current_setting('track_counts')tracking,current_user role,rolsuper,has_parameter_privilege(current_user,'track_counts','SET')can_change_tracking from pg_roles where rolname=current_user"))[0];
 assert.equal(statisticsRole.tracking,'on','M6A_TRANSACTION_TRACKING_REQUIRED');assert.equal(statisticsRole.rolsuper,false,'M6A_NON_SUPERUSER_REQUIRED');assert.equal(statisticsRole.can_change_tracking,false,'M6A_IMMUTABLE_STATISTICS_ROLE_REQUIRED');
 const objects=await rows(c,`select c.oid::text oid,n.nspname schema,c.relname name,c.relkind kind,c.relfilenode::text storage_node,
 encode(extensions.digest(jsonb_build_object(
 'owner',c.relowner,'acl',c.relacl,'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'persistence',c.relpersistence,'toast',c.reltoastrelid,
 'columns',(select jsonb_agg(jsonb_build_array(a.attnum,a.attname,a.atttypid,a.atttypmod,a.attnotnull,a.attisdropped,a.attgenerated,a.attidentity,pg_get_expr(d.adbin,d.adrelid))order by a.attnum)from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0),
 'constraints',(select jsonb_agg(jsonb_build_array(k.conname,pg_get_constraintdef(k.oid,true))order by k.conname)from pg_constraint k where k.conrelid=c.oid),
 'indexes',(select jsonb_agg(pg_get_indexdef(i.indexrelid)order by i.indexrelid)from pg_index i where i.indrelid=c.oid),
 'triggers',(select jsonb_agg(jsonb_build_array(t.tgname,pg_get_triggerdef(t.oid,true),pg_get_functiondef(t.tgfoid))order by t.tgname)from pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal),
 'rules',(select jsonb_agg(pg_get_ruledef(w.oid,true)order by w.rulename)from pg_rewrite w where w.ev_class=c.oid and w.rulename<>'_RETURN')
 )::text,'sha256'),'hex') structure_sha256
 from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'and c.relkind in('r','p','S')order by c.relname`);
 assert.ok(objects.length>=415,'M6A_PUBLIC_OBJECT_INVENTORY_INCOMPLETE');
 const sequences=objects.filter(x=>x.kind==='S');assert.ok(sequences.length>=22,'M6A_SEQUENCE_INVENTORY_INCOMPLETE');
 const sequenceState=await rows(c,sequences.map(x=>`select ${literal(x.name)}::text name,encode(extensions.digest(jsonb_build_array(last_value,log_cnt,is_called)::text,'sha256'),'hex')digest from ${qi(x.schema)}.${qi(x.name)}`).join(' union all ')+' order by name');
 const counters=await rows(c,"select relid::text oid,schemaname schema,relname name,n_tup_ins::text inserts,n_tup_upd::text updates,n_tup_del::text deletes from pg_stat_xact_all_tables where schemaname='public'order by relname");
 const result={version:M6A_TRANSACTION_PRESERVATION_V2,tracking:'on',search_path:'public, extensions',statistics_role:statisticsRole,objects,sequences:sequenceState,counters};return{...result,fingerprint:hash(result)};
}
export function assertM6aTransactionPreservationContextV2(context){
 const {fingerprint,...body}=context??{};assert.equal(context?.version,M6A_TRANSACTION_PRESERVATION_V2);assert.equal(hash(body),fingerprint,'M6A_PRESERVATION_CONTEXT_CHANGED');assert.equal(context.tracking,'on');assert.equal(context.search_path,'public, extensions');assert.equal(context.statistics_role?.tracking,'on');assert.equal(context.statistics_role.rolsuper,false);assert.equal(context.statistics_role.can_change_tracking,false);
 assert.ok(context.objects.length>=415&&context.sequences.length>=22);assert.equal(new Set(context.objects.map(x=>x.name)).size,context.objects.length);
 for(const c of context.counters)for(const field of ['inserts','updates','deletes'])assert.match(String(c[field]),/^\d+$/,'M6A_NATIVE_COUNTER_BASELINE_REQUIRED');return context;
}
export async function assertM6aTransactionPreservationV2(c,before,{inserts={},updates={}}={}){
 assertM6aTransactionPreservationContextV2(before);const after=await readM6aTransactionPreservationV2(c);
 assert.equal(hash(after.statistics_role),hash(before.statistics_role),'M6A_STATISTICS_ROLE_CHANGED');
 assert.equal(hash(after.objects),hash(before.objects),'M6A_PUBLIC_STRUCTURE_OR_STORAGE_CHANGED');assert.equal(hash(after.sequences),hash(before.sequences),'M6A_PRIOR_SEQUENCE_CHANGED');
 assert.equal(after.counters.length,before.counters.length,'M6A_TRANSACTION_RELATION_SCOPE_CHANGED');
 for(const row of after.counters){const prior=before.counters.find(x=>x.name===row.name);assert.ok(prior);assert.equal(row.oid,prior.oid);
  for(const [field,expected]of [['inserts',inserts[row.name]??0],['updates',updates[row.name]??0],['deletes',0]])assert.equal(BigInt(row[field])-BigInt(prior[field]),BigInt(expected),'M6A_UNEXPECTED_TRANSACTION_MUTATION:'+row.name+':'+field);
 }
 return{version:M6A_TRANSACTION_PRESERVATION_V2,all_public_objects:after.objects.length,sequences:after.sequences.length,exact_insert_counts:inserts,exact_update_counts:updates,all_other_mutations:0,structure_and_sequences_unchanged:true};
}

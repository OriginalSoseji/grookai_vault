// Fixed-target, snapshot-bound SELECT reader. No connection or mutation API.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
import {buildPlan,readRegistry,readFrame,classify,readInsertSchema,REGISTRY_SHA256} from './solgaleo_cosmos_proposal_v2.mjs';

export const SOLGALEO_COSMOS_GRAPH_READER_V2='SOLGALEO_COSMOS_GRAPH_READER_V2';
const holdSha='8784fe32b72fb4eb79c282c58cb60dcd0bd3e13d29e756aef09fef89fe9c1ac5';
const tables=['raw_imports','card_printings','card_printing_truth_reviews'];
const registry=readRegistry(),proposal=buildPlan();
const qi=value=>{assert.match(value,/^[a-z_][a-z0-9_]*$/,'SOLGALEO_GRAPH_IDENTIFIER_REQUIRES_REVIEW');return '"'+value+'"';};
const same=(a,b,message)=>assert.equal(hash(a),hash(b),message);
const rows=async(c,sql,args=[])=>(await c.query(sql,args)).rows;
const digest="count(*)::int rows,encode(sha256(convert_to(coalesce(string_agg(encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex'),'' order by encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex')),''),'UTF8')),'hex') sha256";
function exclusion(schema,table,param=3){
 if(schema!=='public')return 'true';
 if(table==='raw_imports')return `t.id<>$${param}::bigint`;
 if(table==='card_printings'||table==='card_printing_truth_reviews')return `not(t.id=any($${param}::uuid[]))`;
 return 'true';
}
function exclusionValue(table){return table==='raw_imports'?proposal.audit.id:table==='card_printings'?[proposal.children[0].id]:[proposal.reviews[0].id];}
function retainedProjection(frame){
 const copy=structuredClone(frame);copy.children=copy.children.filter(x=>x.id!==proposal.children[0].id);copy.reviews=copy.reviews.filter(x=>x.id!==proposal.reviews[0].id);copy.raw=copy.raw.filter(x=>String(x.id)!==proposal.audit.id);copy.options=copy.options.filter(x=>x.id!==proposal.children[0].id);return copy;
}

export function assertSolgaleoCosmosGraphSecurityV2(security){
 assert.equal(security.tables.length,3);same(security.tables.map(x=>x.relation).sort(),[...tables].sort());
 for(const t of security.tables){assert.equal(t.rls,true,'SOLGALEO_GRAPH_RLS_REQUIRED');assert.equal(t.owner,'postgres');}
 assert.equal(security.roles.length,2);same(security.roles.map(x=>x.rolname).sort(),['anon','authenticated']);
 for(const role of security.roles)for(const key of ['rolcanlogin','rolsuper','rolbypassrls','public_create','auth_create'])assert.equal(role[key],false,'SOLGALEO_GRAPH_CLIENT_CAPABILITY:'+key);
 assert.equal(security.effective.length,6);const keys=new Set();
 for(const row of security.effective){assert.ok(['anon','authenticated'].includes(row.role_name));assert.ok(tables.includes(row.table_name));keys.add(row.role_name+'|'+row.table_name);for(const key of ['can_insert','can_update','can_delete','column_insert','column_update'])assert.equal(row[key],false,'SOLGALEO_GRAPH_DIRECT_CLIENT_DML:'+key);}
 assert.equal(keys.size,6);assert.equal(security.functions.length,3);
 for(const fn of security.functions){assert.equal(fn.owner,'postgres');assert.equal(fn.security_definer,true);assert.equal(fn.volatility,'s');assert.ok(typeof fn.definition==='string'&&fn.definition.length>0);}
 return security;
}

export async function readSolgaleoCosmosGraphV2(c,{sourceCommitSha,readMode='audit'}={}){
 assert.match(sourceCommitSha??'',/^[a-f0-9]{40}$/);assert.ok(['audit','transaction'].includes(readMode));
 const context=(await rows(c,"select current_setting('transaction_isolation') isolation,current_setting('transaction_read_only') read_only,current_setting('TimeZone') timezone,current_setting('statement_timeout') statement_timeout,current_user role"))[0];
 assert.ok(['repeatable read','serializable'].includes(context.isolation),'SOLGALEO_GRAPH_CONSISTENT_SNAPSHOT_REQUIRED');assert.equal(context.timezone,'UTC');if(readMode==='audit')assert.equal(context.read_only,'on','SOLGALEO_GRAPH_READ_ONLY_REQUIRED');else assert.equal(context.isolation,'serializable');
 const start=Date.now(),budget=()=>assert.ok(Date.now()-start<120000,'SOLGALEO_GRAPH_READER_BUDGET_EXHAUSTED');
 await c.query("select set_config('statement_timeout','5s',true)");
 try{
  const sanity=(await rows(c,'select(select count(*)::int from public.card_prints)parents,(select count(*)::int from public.sets)sets,(select count(*)::int from public.card_print_traits)traits'))[0];assert.ok(sanity.parents>=40000&&sanity.sets>=150&&sanity.traits>=5000,'SOLGALEO_GRAPH_CANONICAL_MATURITY_REQUIRED');
  const holdBytes=fs.readFileSync(new URL('../../docs/catalog/stamp_identity_admission_hold_v1/index.json',import.meta.url));assert.equal(createHash('sha256').update(holdBytes).digest('hex'),holdSha);const holds=new Set(JSON.parse(holdBytes).candidate_pairs.flatMap(p=>[p.play.id,p.prize.id]));assert.equal(holds.size,298);assert.equal(holds.has(registry.parent.id),false,'SOLGALEO_GRAPH_HELD_IDENTITY');
  const frame=await readFrame(c),phase=classify(frame);await readInsertSchema(c);
  const whole=[];
  for(const [table,predicate]of [['sets','t.id=$1'],['card_prints','t.set_id=$1'],['card_printings','t.card_print_id in(select id from public.card_prints where set_id=$1)'],['card_printing_truth_reviews','t.card_printing_id in(select id from public.card_printings where card_print_id in(select id from public.card_prints where set_id=$1))'],['card_print_identity','t.card_print_id in(select id from public.card_prints where set_id=$1)']]){
   const excluded=['card_printings','card_printing_truth_reviews'].includes(table),proof=(await rows(c,`select ${digest} from public.${qi(table)} t where (${predicate}) and ${excluded?exclusion('public',table,2):'true'}`,excluded?[registry.parent.set_id,exclusionValue(table)]:[registry.parent.set_id]))[0];whole.push({table,...proof});
  }
  same(whole.map(x=>[x.table,x.rows]),[['sets',1],['card_prints',273],['card_printings',548],['card_printing_truth_reviews',414],['card_print_identity',273]],'SOLGALEO_GRAPH_RETAINED_COUNTS_CHANGED');
  const security={};
  security.tables=await rows(c,"select c.relname relation,c.relrowsecurity rls,c.relforcerowsecurity force_rls,c.relowner::regrole::text owner,c.relacl::text acl from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'and c.relname=any($1::text[])order by c.relname",[tables]);
  security.columns=await rows(c,"select c.relname relation,a.attname column_name,a.attacl::text acl from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'and c.relname=any($1::text[])and a.attnum>0 and not a.attisdropped order by c.relname,a.attnum",[tables]);
  security.policies=await rows(c,"select tablename,policyname,permissive,roles,cmd,qual,with_check from pg_policies where schemaname='public'and tablename=any($1::text[])order by tablename,policyname",[tables]);
  security.grants=await rows(c,"select table_name,grantee,privilege_type,is_grantable from information_schema.role_table_grants where table_schema='public'and table_name=any($1::text[])order by table_name,grantee,privilege_type",[tables]);
  security.effective=await rows(c,"select role_name,table_name,has_table_privilege(role_name,'public.'||table_name,'INSERT')can_insert,has_table_privilege(role_name,'public.'||table_name,'UPDATE')can_update,has_table_privilege(role_name,'public.'||table_name,'DELETE')can_delete,has_table_privilege(role_name,'public.'||table_name,'SELECT')can_select,has_any_column_privilege(role_name,'public.'||table_name,'INSERT')column_insert,has_any_column_privilege(role_name,'public.'||table_name,'UPDATE')column_update from unnest(array['anon','authenticated'])role_name cross join unnest($1::text[])table_name order by role_name,table_name",[tables]);
  security.roles=await rows(c,"select rolname,rolcanlogin,rolsuper,rolbypassrls,has_schema_privilege(rolname,'public','CREATE')public_create,has_schema_privilege(rolname,'auth','CREATE')auth_create from pg_roles where rolname=any($1::text[])order by rolname",[['anon','authenticated']]);
  security.functions=await rows(c,"select p.oid::regprocedure::text signature,p.prosecdef security_definer,p.provolatile volatility,p.proowner::regrole::text owner,p.proacl::text acl,p.proconfig settings,pg_get_functiondef(p.oid)definition from pg_proc p where p.oid in('public.get_public_card_printing_options_v1(uuid[],integer,integer)'::regprocedure,'public.catalog_card_print_visible_to_request_v1(uuid)'::regprocedure,'public.get_market_pricing_read_model_v1(uuid[],uuid[])'::regprocedure)order by p.oid::regprocedure::text");
  assertSolgaleoCosmosGraphSecurityV2(security);budget();
  const foreignKeys=await rows(c,"select ns.nspname schema_name,cl.relname relation,a.attname column_name,p.relname target,cn.conname constraint_name,cardinality(cn.conkey)::int key_count,ta.attname target_column,pg_get_constraintdef(cn.oid)definition from pg_constraint cn join pg_class cl on cl.oid=cn.conrelid join pg_namespace ns on ns.oid=cl.relnamespace join pg_class p on p.oid=cn.confrelid join pg_attribute a on a.attrelid=cl.oid and a.attnum=cn.conkey[1] join pg_attribute ta on ta.attrelid=p.oid and ta.attnum=cn.confkey[1] where cn.contype='f'and cn.confrelid in('public.card_prints'::regclass,'public.card_printings'::regclass)order by ns.nspname,cl.relname,cn.conname");
  assert.ok(foreignKeys.length>=95&&foreignKeys.length<=200,'SOLGALEO_GRAPH_FOREIGN_INVENTORY_BOUND');const groups=new Map();
  for(const fk of foreignKeys){assert.equal(fk.key_count,1,'SOLGALEO_GRAPH_COMPOSITE_FK_REQUIRES_REVIEW');assert.equal(fk.target_column,'id');assert.ok(['card_prints','card_printings'].includes(fk.target));qi(fk.schema_name);qi(fk.relation);qi(fk.column_name);const key=fk.schema_name+'.'+fk.relation;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(fk);}
  const foreignFootprints=[];
  for(const [relation,edges]of groups){budget();const first=edges[0],predicate=edges.map(e=>`t.${qi(e.column_name)}=any($${e.target==='card_prints'?1:2}::uuid[])`).join(' or '),excluded=first.schema_name==='public'&&['card_printings','card_printing_truth_reviews','raw_imports'].includes(first.relation),args=[[registry.parent.id],[registry.retained_reverse.id,proposal.children[0].id],...(excluded?[exclusionValue(first.relation)]:[])];const proof=(await rows(c,`with bound as(select $1::uuid[]parents,$2::uuid[]children)select ${digest} from ${qi(first.schema_name)}.${qi(first.relation)} t where (${predicate})and ${excluded?exclusion(first.schema_name,first.relation):'true'}`,args))[0];foreignFootprints.push({relation,edges:edges.map(e=>e.constraint_name),...proof});}
  assert.equal(foreignFootprints.reduce((n,p)=>n+p.edges.length,0),foreignKeys.length);
  const jsonInventory=await rows(c,"select n.nspname schema_name,c.relname relation,a.attname column_name,c.relkind from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname not like 'pg_%'and n.nspname<>'information_schema'and c.relkind in('r','p','m')and a.attnum>0 and not a.attisdropped and a.atttypid in('json'::regtype,'jsonb'::regtype)order by n.nspname,c.relname,a.attname");
  assert.ok(jsonInventory.length>=290&&jsonInventory.length<=1200,'SOLGALEO_GRAPH_JSON_INVENTORY_BOUND');const jsonGroups=new Map();for(const item of jsonInventory){qi(item.schema_name);qi(item.relation);qi(item.column_name);const key=item.schema_name+'.'+item.relation;if(!jsonGroups.has(key))jsonGroups.set(key,[]);jsonGroups.get(key).push(item);}
  const sizes=await rows(c,"select n.nspname||'.'||c.relname relation,pg_total_relation_size(c.oid)::text bytes from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname||'.'||c.relname=any($1::text[])order by n.nspname,c.relname",[[...jsonGroups.keys()]]);assert.equal(sizes.length,jsonGroups.size);const estimated=sizes.reduce((n,x)=>n+BigInt(x.bytes),0n),scanAdmission={estimated_relation_bytes:Number(estimated),maximum_relation_bytes:268435456,relations:sizes.length};if(estimated>268435456n){const e=new Error('SOLGALEO_GRAPH_JSON_SCAN_ADMISSION_EXCEEDED');e.scan_admission=scanAdmission;throw e;}
  const needles=[proposal.children[0].id,proposal.reviews[0].id,proposal.audit.id];for(const needle of needles)assert.match(needle,/^[-a-f0-9]+$/);const pattern='(^|[^a-f0-9])('+needles.join('|')+')([^a-f0-9]|$)',jsonMatches=[];
  for(const [relation,columns]of jsonGroups){budget();const first=columns[0],predicate=columns.map(x=>`t.${qi(x.column_name)}::text ~* $1`).join(' or '),excluded=first.schema_name==='public'&&['card_printings','card_printing_truth_reviews','raw_imports'].includes(first.relation),args=[pattern,...(excluded?[exclusionValue(first.relation)]:[])];const proof=(await rows(c,`select ${digest} from ${qi(first.schema_name)}.${qi(first.relation)} t where (${predicate})and ${excluded?exclusion(first.schema_name,first.relation,2):'true'}`,args))[0];jsonMatches.push({relation,columns:columns.map(x=>x.column_name),...proof});}
  const collisions=jsonMatches.filter(x=>x.rows>0);if(collisions.length){const e=new Error('SOLGALEO_GRAPH_EXISTING_JSON_REFERENCE_REQUIRES_REVIEW');e.reference_footprints=collisions;throw e;}
  const body={version:SOLGALEO_COSMOS_GRAPH_READER_V2,source_commit_sha:sourceCommitSha,registry_sha256:REGISTRY_SHA256,phase,hold_sha256:holdSha,held_parents:holds.size,target_held:false,retained_frame_sha256:hash(retainedProjection(frame)),whole_set_retained:whole,security,foreign_keys:foreignKeys,foreign_footprints:foreignFootprints,json_inventory:jsonInventory,json_new_id_references:jsonMatches,scan_admission:scanAdmission,exclusions:{raw_import_id:proposal.audit.id,printing_id:proposal.children[0].id,review_id:proposal.reviews[0].id},customer_rows_exported:0,production_execution_authorized:false};return assertSolgaleoCosmosGraphV2({...body,fingerprint:hash(body)});
 }finally{await c.query("select set_config('statement_timeout',$1,true)",[context.statement_timeout]).catch(()=>{});}
}

export function assertSolgaleoCosmosGraphV2(graph){
 const {fingerprint,...body}=graph;assert.equal(hash(body),fingerprint,'SOLGALEO_GRAPH_FINGERPRINT_CHANGED');assert.equal(graph.version,SOLGALEO_COSMOS_GRAPH_READER_V2);assert.match(graph.source_commit_sha??'',/^[a-f0-9]{40}$/);assert.equal(graph.registry_sha256,REGISTRY_SHA256);assert.ok(['before','exact'].includes(graph.phase));assert.equal(graph.hold_sha256,holdSha);assert.equal(graph.held_parents,298);assert.equal(graph.target_held,false);assert.equal(graph.customer_rows_exported,0);assert.equal(graph.production_execution_authorized,false);assert.match(graph.retained_frame_sha256??'',/^[a-f0-9]{64}$/);assertSolgaleoCosmosGraphSecurityV2(graph.security);assert.equal(graph.scan_admission.maximum_relation_bytes,268435456);assert.ok(Number.isSafeInteger(graph.scan_admission.estimated_relation_bytes)&&graph.scan_admission.estimated_relation_bytes>=0&&graph.scan_admission.estimated_relation_bytes<=268435456);
 same(graph.exclusions,{raw_import_id:proposal.audit.id,printing_id:proposal.children[0].id,review_id:proposal.reviews[0].id},'SOLGALEO_GRAPH_EXCLUSION_EXPANSION');same(graph.whole_set_retained.map(x=>[x.table,x.rows]),[['sets',1],['card_prints',273],['card_printings',548],['card_printing_truth_reviews',414],['card_print_identity',273]]);for(const p of graph.whole_set_retained)assert.match(p.sha256,/^[a-f0-9]{64}$/);
 assert.ok(graph.foreign_keys.length>=95&&graph.foreign_keys.length<=200);const edges=new Set();for(const e of graph.foreign_keys){assert.equal(e.key_count,1);assert.equal(e.target_column,'id');assert.ok(['card_prints','card_printings'].includes(e.target));const key=e.schema_name+'.'+e.relation+'|'+e.constraint_name;assert.ok(!edges.has(key));edges.add(key);}const covered=new Set(),relations=new Set();
 for(const p of graph.foreign_footprints){assert.ok(!relations.has(p.relation));relations.add(p.relation);assert.ok(Number.isSafeInteger(p.rows)&&p.rows>=0);assert.match(p.sha256,/^[a-f0-9]{64}$/);for(const e of p.edges){const key=p.relation+'|'+e;assert.ok(edges.has(key)&&!covered.has(key));covered.add(key);}}assert.equal(covered.size,edges.size,'SOLGALEO_GRAPH_MISSING_FOREIGN_PROOF');
 assert.ok(graph.json_inventory.length>=290&&graph.json_inventory.length<=1200);const columns=new Set(graph.json_inventory.map(x=>x.schema_name+'.'+x.relation+'|'+x.column_name));assert.equal(columns.size,graph.json_inventory.length);const jsonCovered=new Set(),jsonRelations=new Set();for(const p of graph.json_new_id_references){assert.ok(!jsonRelations.has(p.relation));jsonRelations.add(p.relation);assert.equal(p.rows,0,'SOLGALEO_GRAPH_EXISTING_JSON_REFERENCE_REQUIRES_REVIEW');assert.equal(p.sha256,'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');for(const column of p.columns){const key=p.relation+'|'+column;assert.ok(columns.has(key)&&!jsonCovered.has(key));jsonCovered.add(key);}}assert.equal(jsonCovered.size,columns.size,'SOLGALEO_GRAPH_MISSING_JSON_PROOF');return graph;
}

export function assertSolgaleoCosmosGraphUnchangedV2(before,after){
 for(const graph of [before,after])assertSolgaleoCosmosGraphV2(graph);
 const retained=g=>{const copy=structuredClone(g);delete copy.fingerprint;delete copy.phase;delete copy.scan_admission;return copy;};same(retained(before),retained(after),'SOLGALEO_GRAPH_REFERENCE_OR_SECURITY_DRIFT');return {pass:true,foreign_constraints:after.foreign_keys.length,foreign_relations:after.foreign_footprints.length,json_columns:after.json_inventory.length,json_relations:after.json_new_id_references.length,customer_rows_exported:0};
}

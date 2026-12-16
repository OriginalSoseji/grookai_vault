import fs from'node:fs';
import assert from'node:assert/strict';
import{gunzipSync}from'node:zlib';
import{printingManifestHash as hash}from'../catalog/printing_completeness_gate_v1.mjs';
export{readWcdCompletionSchemaV1}from'./wcd_completion_schema_v1.mjs';

export const WCD_COMPLETION_V1='WCD_COMPLETION_V1';
export const WCD_COMPLETION_LOCAL_DATABASE_V1='pokemon_world_completion_qualification_v1';
const data=new URL('../../docs/catalog/wcd_completion_v1/',import.meta.url);
const deepFreeze=v=>{if(v&&typeof v==='object'){Object.values(v).forEach(deepFreeze);Object.freeze(v);}return v;};
export const WCD_COMPLETION_REGISTRY_V1=deepFreeze(JSON.parse(gunzipSync(fs.readFileSync(new URL('registry.json.gz',data)))));
const R=WCD_COMPLETION_REGISTRY_V1,{fingerprint,...body}=R;
assert.equal(fingerprint,'f8f7961016e7e537fd68db9796d467d7bb935879cea3acd82411de48e0489ec7');assert.equal(hash(body),fingerprint);
assert.equal(R.identities.length,1920);assert.equal(R.targets.length,1617);assert.equal(R.protected_pilot_identity_rows.length,24);assert.equal(R.protected_pilot_mapping_rows.length,24);
assert.equal(hash({version:R.version,identities:R.identities,targets:R.targets.map(({mapping,...t})=>t)}),R.facts_fingerprint);
const byProduct=new Map(R.targets.map(t=>[t.product_id,t])),byIdentity=new Map(R.identities.map(i=>[i.id,i]));
export const WCD_COMPLETION_PRODUCTS_V1=Object.freeze(R.targets.map(t=>t.product_id));
export const WCD_COMPLETION_AUDIT_ID_V1='-'+BigInt('0x'+hash({version:WCD_COMPLETION_V1,registry:fingerprint}).slice(0,15));
const sort=a=>[...a].sort((a,b)=>String(a.id).localeCompare(String(b.id))),same=(a,b,why)=>assert.equal(hash(a),hash(b),why),rowsSame=(a,b,why)=>same(sort(a),sort(b),why);
const identityKeys=['id','card_print_id','identity_domain','set_code_identity','printed_number','normalized_printed_name','source_name_raw','identity_payload','identity_key_version','identity_key_hash','is_active'];
const projectIdentity=i=>Object.fromEntries(identityKeys.map(k=>[k,i[k]]));
export function wcdCompletionProductV1(id){return byProduct.get(Number(id))??null;}
export function wcdCompletionSourceNumberV1(fields){const matches=(Array.isArray(fields)?fields:[]).filter(f=>typeof f?.name==='string'&&f.name.trim().toLowerCase()==='number');if(matches.length===0)return'';return matches.length===1&&typeof matches[0].value==='string'?matches[0].value:null;}
export function assertWcdCompletionSchemaV1(schema){
 same(schema,JSON.parse(fs.readFileSync(new URL('schema525.json',data))),'WCD schema/security/function drift');assert.equal(hash(schema),R.schema_fingerprint);assert.equal(schema.ledger.length,525);
 for(const [name,t]of Object.entries(schema.tables)){assert.equal(t.rules.length,0,'WCD rewrite rule');assert.equal(t.security.length,1);assert.equal(t.security[0].owner,'postgres');assert.equal(t.security[0].force_rls,false);assert.ok(t.columns.every(c=>c.is_generated==='NEVER'&&c.is_identity==='NO'));if(name!=='card_print_identity')assert.equal(t.triggers.length,0,'WCD indirect trigger');}
 const ts=schema.tables.card_print_identity.triggers;assert.equal(ts.length,1);assert.equal(ts[0].tgname,'trg_card_print_identity_updated_at');assert.match(ts[0].definition,/BEFORE UPDATE ON/);return schema;
}
const jsonRows=async(c,s,a=[])=>(await c.query(s,a)).rows.map(r=>r.row);
export async function readWcdCompletionStateV1(c){
 const ids=R.protected_parents.map(p=>p.id),pids=WCD_COMPLETION_PRODUCTS_V1,iids=R.identities.map(i=>i.id),mids=R.targets.map(t=>String(t.mapping.id));
 const sanity=(await c.query("select current_setting('transaction_read_only') read_only,(select count(*)::int from public.card_prints) card_prints,(select count(*)::int from public.sets) sets,(select count(*)::int from public.card_print_traits) traits")).rows[0];
 const parents=await jsonRows(c,'select to_jsonb(t) row from public.card_prints t where id=any($1::uuid[]) order by id',[ids]);
 const parent_projections=await jsonRows(c,`select jsonb_build_object('id',c.id,'projection',public.card_print_identity_backfill_projection_v1(s.source,c.set_code,s.code,c.number,c.number_plain,c.name,c.variant_key,c.printed_total,c.printed_set_abbrev)) row from public.card_prints c join public.sets s on s.id=c.set_id where c.id=any($1::uuid[]) order by c.id`,[ids]);
 const identities=await jsonRows(c,'select to_jsonb(t) row from public.card_print_identity t where card_print_id=any($1::uuid[]) or id=any($2::uuid[]) order by id',[ids,iids]);
 const global_identity_hash_matches=await jsonRows(c,"select to_jsonb(t) row from public.card_print_identity t where is_active and identity_domain='pokemon_eng_standard' and identity_key_version='pokemon_eng_standard:v1' and identity_key_hash=any($1::text[]) order by id",[R.identities.map(i=>i.identity_key_hash)]);
 const printings=await jsonRows(c,'select to_jsonb(t) row from public.card_printings t where card_print_id=any($1::uuid[]) order by id',[ids]),childIds=printings.map(p=>p.id);
 const reviews=await jsonRows(c,'select to_jsonb(t) row from public.card_printing_truth_reviews t where card_printing_id=any($1::uuid[]) order by id',[childIds]);
 const identity_aliases=await jsonRows(c,'select to_jsonb(t) row from public.card_print_identity_aliases t where canonical_card_print_id=any($1::uuid[]) or legacy_card_print_id=any($1::uuid[]) order by id',[ids]);
 const parent_mappings=await jsonRows(c,"select to_jsonb(t) row from public.external_mappings t where card_print_id=any($1::uuid[]) or id=any($2::bigint[]) or(source in('tcgplayer','tcgplayer_market') and split_part(external_id,':',1)=any($3::text[])) order by id",[ids,mids,pids.map(String)]);
 const printing_mappings=await jsonRows(c,"select to_jsonb(t) row from public.external_printing_mappings t where card_printing_id=any($1::uuid[]) or(source in('tcgplayer','tcgplayer_market') and split_part(external_id,':',1)=any($2::text[])) order by id",[childIds,pids.map(String)]);
 const source_run=(await jsonRows(c,"select to_jsonb(t) row from public.tcgcsv_source_sync_runs t where status='completed' and sync_mode='current_full_sync' and failed_count=0 order by finished_at desc,id desc limit 1"))[0];assert.ok(source_run,'Complete current source run required');
 const source_products=await jsonRows(c,'select to_jsonb(t) row from public.tcgcsv_source_products t where product_id=any($1::int[]) order by product_id',[pids]);
 const source_quotes=await jsonRows(c,'select to_jsonb(t) row from public.tcgcsv_source_price_daily_observations t where observed_on=$1::date and last_seen_run_id=$2::uuid and product_id=any($3::int[]) order by id',[source_run.observed_on,source_run.id,pids]);
 const source_artifacts=await jsonRows(c,'select to_jsonb(t) row from public.tcgcsv_source_artifacts t where id=any($1::uuid[]) order by id',[[...new Set(source_quotes.map(q=>q.source_artifact_id))]]);
 const audit=await jsonRows(c,"select (to_jsonb(t)-'id')||jsonb_build_object('id',id::text) row from public.raw_imports t where id=$1::bigint",[WCD_COMPLETION_AUDIT_ID_V1]);
 return{sanity,parents,parent_projections,identities,global_identity_hash_matches,printings,reviews,identity_aliases,parent_mappings,printing_mappings,source_run,source_products,source_quotes,source_artifacts,audit};
}
// Canonical/physical facts are shared by the separately qualified V2 proposal.
// This helper supplies no source, quote, execution or publication authority.
export function assertWcdCompletionProtectedFactsV1(s,{phase='before'}={}){
 assert.ok(['before','after'].includes(phase),'WCD canonical phase required');
 assert.ok(s.sanity.card_prints>=40000&&s.sanity.sets>=150&&s.sanity.traits>=5000,'Canonical maturity gate');
 rowsSame(s.parents,R.protected_parents,'Existing parent drift');rowsSame(s.parent_projections,R.expected_parent_projections,'Deployed identity projection drift');rowsSame(s.printings,R.protected_printings,'Physical printing drift');rowsSame(s.reviews,R.protected_reviews,'Printing review drift');rowsSame(s.identity_aliases,R.protected_identity_aliases,'Identity alias drift');assert.equal(s.printing_mappings.length,0,'Competing printing mappings');
 const expectedIdentities=phase==='after'?[...R.protected_pilot_identity_rows,...R.identities]:R.protected_pilot_identity_rows;
 rowsSame(s.identities.map(projectIdentity),expectedIdentities.map(projectIdentity),'Identity missing, partial, extra or conflicting');
 rowsSame(s.identities.filter(i=>!byIdentity.has(i.id)),R.protected_pilot_identity_rows,'Pilot identity changed');
 rowsSame(s.global_identity_hash_matches.map(projectIdentity),phase==='after'?R.identities:[],'Global identity hash collision');
 rowsSame(s.parent_mappings,phase==='after'?[...R.protected_pilot_mapping_rows,...R.targets.map(t=>t.mapping)]:R.protected_pilot_mapping_rows,'Mapping missing, partial, inactive, extra or colliding');
 return {registry_fingerprint:R.fingerprint,phase,execution_authorized:false};
}
export function assertWcdCompletionFactsV1(s,{now=Date.now(),phase='before'}={}){
 assert.ok(s.sanity.card_prints>=40000&&s.sanity.sets>=150&&s.sanity.traits>=5000,'Canonical maturity gate');
 rowsSame(s.parents,R.protected_parents,'Existing parent drift');rowsSame(s.parent_projections,R.expected_parent_projections,'Deployed identity projection drift');rowsSame(s.printings,R.protected_printings,'Physical printing drift');rowsSame(s.reviews,R.protected_reviews,'Printing review drift');rowsSame(s.identity_aliases,R.protected_identity_aliases,'Identity alias drift');assert.equal(s.printing_mappings.length,0,'Competing printing mappings');
 const run=s.source_run;assert.equal(run.status,'completed');assert.equal(run.failed_count,0);assert.equal(run.sync_mode,'current_full_sync');const age=Number(now)-Date.parse(run.finished_at);assert.ok(Number.isFinite(age)&&age>=0&&age<36*3600000,'Source stale or future');
 assert.equal(s.source_products.length,1617);assert.equal(new Set(s.source_products.map(p=>p.product_id)).size,1617);assert.equal(s.source_quotes.length,1617);assert.equal(new Set(s.source_quotes.map(q=>q.product_id)).size,1617);
 const products=new Map(s.source_products.map(p=>[p.product_id,p])),quotes=new Map(s.source_quotes.map(q=>[q.product_id,q]));
 for(const p of s.source_products){assert.ok(Array.isArray(p.raw_payload.extendedData),'Source raw extended fields required');same(p.extended_data,p.raw_payload.extendedData,'Warehouse extended fields differ from original source');}
 for(const t of R.targets){const p=products.get(t.product_id),q=quotes.get(t.product_id);assert.ok(p&&q);assert.equal(p.name,t.source_name);assert.equal(p.category_id,3);assert.equal(p.group_id,2282);assert.equal(wcdCompletionSourceNumberV1(p.extended_data),t.source_number);assert.equal(p.payload_hash,t.source_payload_hash);assert.equal(hash(p.raw_payload),p.payload_hash);assert.equal(p.source_active,true);assert.equal(p.catalog_metadata_status,'current');assert.equal(p.last_seen_run_id,run.id);assert.equal(q.category_id,3);assert.equal(q.group_id,2282);assert.equal(q.currency,'USD');assert.equal(q.subtype_name,'Normal');assert.equal(q.observed_on,run.observed_on);assert.equal(q.last_seen_run_id,run.id);assert.equal(hash(q.raw_payload),q.payload_hash);assert.equal(q.raw_payload.productId,t.product_id);assert.equal(q.raw_payload.subTypeName,'Normal');assert.ok(typeof q.raw_payload.marketPrice==='number'&&q.raw_payload.marketPrice>0);assert.equal(q.market_price,q.raw_payload.marketPrice);const a=s.source_artifacts.find(a=>a.id===q.source_artifact_id);assert.ok(a);assert.equal(a.sync_run_id,run.id);assert.equal(a.category_id,3);assert.equal(a.group_id,2282);assert.equal(a.artifact_kind,'prices');assert.equal(a.http_status,200);assert.ok(Number(a.byte_size)>0);assert.match(a.sha256,/^[a-f0-9]{64}$/);}
 assertWcdCompletionProtectedFactsV1(s,{phase});
 return{identity_inserts:1920,parent_mapping_inserts:1617,raw_inserts:1,existing_parent_printing_owner_price_updates:0,source_run_id:run.id,phase};
}
export function freezeWcdCompletionPlanV1({schema,state,observedAt=new Date().toISOString()}){
 assertWcdCompletionSchemaV1(schema);assertWcdCompletionFactsV1(state,{now:Date.parse(observedAt)});assert.equal(state.audit.length,0,'Audit collision');
 const audit={id:WCD_COMPLETION_AUDIT_ID_V1,source:WCD_COMPLETION_V1,status:'processed',notes:'1920 existing World replica identity backfills and1617 exact reviewed parent mappings; no existing row, printing, price or owner mutation.',payload:{version:WCD_COMPLETION_V1,registry_fingerprint:R.fingerprint,facts_fingerprint:R.facts_fingerprint,source_fingerprint:hash({run:state.source_run,products:state.source_products,quotes:state.source_quotes,artifacts:state.source_artifacts}),protected_fingerprint:hash({parents:state.parents,printings:state.printings,reviews:state.reviews,pilot_identities:R.protected_pilot_identity_rows,pilot_mappings:R.protected_pilot_mapping_rows}),identity_inserts:1920,parent_mapping_inserts:1617,existing_row_updates:0}};
 const plan={version:WCD_COMPLETION_V1,project_ref:R.project_ref,registry_fingerprint:R.fingerprint,observed_at:observedAt,schema,state_before:state,identities:R.identities,mappings:R.targets.map(t=>t.mapping),audit,expected:{identity_inserts:1920,parent_mapping_inserts:1617,raw_inserts:1},local_execution_database:WCD_COMPLETION_LOCAL_DATABASE_V1,production_execution_supported:false};return{...plan,fingerprint:hash(plan)};
}
export function assertWcdCompletionPlanV1(p){const{fingerprint,...body}=p;assert.equal(hash(body),fingerprint,'Plan changed');same(p,freezeWcdCompletionPlanV1({schema:p.schema,state:p.state_before,observedAt:p.observed_at}),'Plan derivation changed');return p;}
export function classifyWcdCompletionStateV1(plan,state,{now=Date.now()}={}){
 assertWcdCompletionPlanV1(plan);const phase=state.identities.length===24&&state.parent_mappings.length===24?'before':'after';assertWcdCompletionFactsV1(state,{now,phase});
 same({run:state.source_run,products:state.source_products,quotes:state.source_quotes,artifacts:state.source_artifacts},{run:plan.state_before.source_run,products:plan.state_before.source_products,quotes:plan.state_before.source_quotes,artifacts:plan.state_before.source_artifacts},'Frozen source drift');
 if(phase==='before'){assert.equal(state.audit.length,0);return'before';}assert.equal(state.audit.length,1);const a=state.audit[0];same(Object.fromEntries(Object.keys(plan.audit).map(k=>[k,a[k]])),plan.audit,'Audit readback differs');return'exact';
}

// Pure one-card proposal and consistent reader; no connection, dispatch or apply API.
import assert from 'node:assert/strict';import fs from 'node:fs';
import {printingManifestHash as hash,printingCandidateId} from './printing_completeness_gate_v1.mjs';
export const VERSION='SOLGALEO_COSMIC_ECLIPSE_COSMOS_PROPOSAL_V2';
export const REGISTRY_SHA256='c25760b458397f6632c38a41c96ed8ac0f2a3f91280a97b1c373ee52fe3d2657';
export const readRegistry=()=>JSON.parse(fs.readFileSync(new URL('../../docs/audits/english_master_index_completion_v1/solgaleo_cosmos_positive_fact_20261201/proposal-registry-v2.json',import.meta.url),'utf8'));
const same=(a,b,m)=>assert.equal(hash(a),hash(b),m),sort=rows=>[...rows].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
const uuid=h=>`${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;
export function buildPlan(r=readRegistry()){
 assert.equal(hash(r),REGISTRY_SHA256,'unrecognized_one_card_registry');assert.equal(r.version,VERSION);assert.equal(r.scope,'one_exact_positive_english_physical_printing');
 assert.equal(r.parent.id,'fdec964a-a0f1-4cbd-8942-b6cd952a2dd1');assert.equal(r.parent.gv_id,'GV-PK-SM12-142-COSMIC-ECLIPSE-STAMP');
 assert.equal(r.parent.name,'Solgaleo');assert.equal(r.parent.number_plain,'142');assert.equal(r.parent.variant_key,'cosmic_eclipse_stamp');assert.equal(r.parent.identity_domain,'pokemon_eng_standard');
 assert.equal(r.source_fact.source_count,2);assert.equal(r.source_fact.status,'master_admissible');assert.equal(r.source_fact.sha256,'9da0e2c57c4040fc99ff6197b846f767c7b0b431e9d7258a3b216d912f00b383');assert.equal(r.source_fact.fact.finish_key,'cosmos');assert.equal(r.source_fact.artifacts.length,4);
 assert.equal(r.new_child.id,printingCandidateId({card_print_id:r.parent.id,finish_key:'cosmos'}));assert.equal(r.retained_reverse.adjudication,'unchanged');assert.equal(r.boundaries.production_execution_enabled,false);assert.equal(r.boundaries.provider_mapping_writes,0);assert.equal(r.boundaries.price_writes,0);assert.equal(r.boundaries.owner_approval_encoded,false);
 const time=r.evidence_time;assert.ok(Number.isFinite(Date.parse(time)));const rawId='-'+BigInt('0x'+hash({version:VERSION,registry:REGISTRY_SHA256}).slice(0,15));const ref='raw_imports:'+rawId+'|master-index:'+REGISTRY_SHA256;
 const child={id:r.new_child.id,card_print_id:r.parent.id,finish_key:'cosmos',created_at:time,is_provisional:false,provenance_source:VERSION,provenance_ref:ref,created_by:VERSION,printing_gv_id:r.new_child.printing_gv_id,image_source:null,image_path:null,image_url:null,image_alt_url:null,image_status:null,image_note:null};
 const review={id:uuid(hash({version:VERSION,review:child.id})),card_printing_id:child.id,review_status:'verified',public_visibility:'visible',active:true,reason:'One source-admitted English Cosmic Eclipse-stamped Solgaleo Cosmos fact. Existing Reverse is preserved and unadjudicated.',confidence:'high',evidence_sources_checked:r.source_fact.artifacts.map(a=>a.source_uri),evidence_sources_for_finish:['pokeguardian_primary_report','pokumon_collector_reference'],expected_finish_keys:['cosmos'],evidence:{card_print_id:r.parent.id,finish_key:'cosmos',master_sha256:r.source_fact.sha256,registry_sha256:REGISTRY_SHA256,raw_import_id:rawId,identity_id:r.identity.id,identity_key_hash:r.identity.key_hash,provider_front_sha256:r.provider_identity.front_sha256,provider_front_role:'identity_only',provider_mapping_authorized:false,price_authorized:false,family_completeness:'not_assessed',expected_finish_keys_scope:'reviewed_positive_cosmos_only'},source_report_path:ref,reviewed_by:VERSION,reviewed_at:time,created_at:time,updated_at:time};
 const audit={id:rawId,payload:{version:VERSION,registry_sha256:REGISTRY_SHA256,registry:r,children_sha256:hash([child]),reviews_sha256:hash([review]),owner_decision_encoded:false},source:VERSION,status:'processed',ingested_at:time,processed_at:time,notes:'One positive English stamped Cosmos child only. No parent, legacy Reverse, provider mapping, price or image change.'};
 return {version:VERSION,registry_sha256:REGISTRY_SHA256,audit,children:[child],reviews:[review],links:[],effects:{raw_imports:1,card_printings:1,card_printing_truth_reviews:1},boundaries:r.boundaries,production_execution_enabled:false};
}
export const PLAN_SHA256=hash(buildPlan());
export async function executeProduction(){throw Error('solgaleo_source_and_execution_authority_not_admitted');}
function stamp(value){
 const match=/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.(\d{1,6}))?(?:Z|\+00:00)$/.exec(value);assert.ok(match,'UTC_microsecond_timestamp_required');return match[1]+'.'+(match[2]??'').padEnd(6,'0')+'Z';
}
function normalized(row){const copy=structuredClone(row);for(const k of Object.keys(copy))if(k.endsWith('_at')&&copy[k]!==null)copy[k]=stamp(copy[k]);return copy;}
function assertPlan(plan){assert.equal(hash(plan),PLAN_SHA256,'proposal_changed');assert.equal(plan.production_execution_enabled,false);assert.equal(plan.links.length,0);}
export async function readFrame(c,plan=buildPlan()){
 assertPlan(plan);const r=readRegistry();const mode=(await c.query("select current_setting('transaction_isolation') isolation,current_setting('TimeZone') timezone")).rows[0];assert.ok(['repeatable read','serializable'].includes(mode.isolation));assert.equal(mode.timezone,'UTC');
 const state={};const get=async(k,sql,args=[])=>{state[k]=(await c.query(sql,args)).rows.map(x=>x.row);};
 await get('sets','select to_jsonb(t) row from public.sets t where id=$1',[r.parent.set_id]);
 await get('parents','select to_jsonb(t) row from public.card_prints t where set_id=$1 or gv_id=$2',[r.parent.set_id,r.new_child.printing_gv_id]);
 const parents=state.parents.map(p=>p.id);
 await get('children','select to_jsonb(t) row from public.card_printings t where card_print_id=any($1::uuid[]) or id=$2 or printing_gv_id=$3 order by id',[parents,r.new_child.id,r.new_child.printing_gv_id]);
 await get('reviews','select to_jsonb(t) row from public.card_printing_truth_reviews t where card_printing_id=any($1::uuid[]) or id=$2 order by id',[state.children.map(p=>p.id).concat(r.new_child.id),plan.reviews[0].id]);
 await get('identities','select to_jsonb(t) row from public.card_print_identity t where card_print_id=any($1::uuid[]) or id=$2 order by id',[parents,r.identity.id]);
 await get('aliases','select to_jsonb(t) row from public.card_print_identity_aliases t where legacy_card_print_id=$1 or canonical_card_print_id=$1 order by id',[r.parent.id]);
 await get('raw',"select to_jsonb(t)||jsonb_build_object('id',id::text) row from public.raw_imports t where id=$1::bigint or source=$2 order by id",[plan.audit.id,VERSION]);
 await get('parent_mappings','select to_jsonb(t) row from public.external_mappings t where card_print_id=$1 order by id',[r.parent.id]);
 await get('printing_mappings','select to_jsonb(t) row from public.external_printing_mappings t where card_printing_id=any($1::uuid[]) order by id',[state.children.filter(p=>p.card_print_id===r.parent.id).map(p=>p.id)]);
 state.options=(await c.query('select * from public.get_public_card_printing_options_v1($1::uuid[],100,0) order by id',[[r.parent.id]])).rows;
 return state;
}
export function classify(state,plan=buildPlan()){
 assertPlan(plan);const r=readRegistry();assert.equal(state.sets.length,1);assert.equal(state.sets[0].id,r.parent.set_id);assert.equal(state.parents.length,273);
 const parent=state.parents.find(p=>p.id===r.parent.id);assert.ok(parent);for(const [k,v]of Object.entries(r.parent))same(parent[k],v,'exact_parent_drift:'+k);
 const identity=state.identities.filter(i=>i.card_print_id===parent.id&&i.is_active);assert.equal(identity.length,1);assert.equal(identity[0].id,r.identity.id);assert.equal(identity[0].identity_key_hash,r.identity.key_hash);assert.equal(identity[0].identity_key_version,r.identity.key_version);assert.equal(state.aliases.length,0,'target_alias_membership_changed');
 const reverse=state.children.find(p=>p.id===r.retained_reverse.id);assert.ok(reverse);assert.equal(reverse.card_print_id,parent.id);assert.equal(reverse.finish_key,'reverse');assert.equal(reverse.printing_gv_id,r.retained_reverse.printing_gv_id);assert.equal(state.reviews.filter(p=>p.card_printing_id===reverse.id&&p.active).length,0,'legacy_reverse_adjudication_changed');
 const newChild=state.children.filter(p=>p.id===r.new_child.id),newReview=state.reviews.filter(p=>p.id===plan.reviews[0].id);
 const exact=newChild.length===1&&newReview.length===1&&state.raw.length===1;
 if(exact){same(normalized(newChild[0]),normalized(plan.children[0]),'new_child_not_exact');same(normalized(newReview[0]),normalized(plan.reviews[0]),'new_review_not_exact');same(normalized(state.raw[0]),normalized(plan.audit),'new_evidence_not_exact');}
 else assert.equal(newChild.length+newReview.length+state.raw.length,0,'partial_proposal_state');
 const expected=exact?r.expected_after:r.expected_before;
 assert.equal(state.children.length,expected.children);assert.equal(state.reviews.length,expected.reviews);const finishes={};for(const c of state.children)finishes[c.finish_key]=(finishes[c.finish_key]??0)+1;same(finishes,expected.finishes,'set_finish_profile_changed');
 assert.equal(new Set(state.children.map(p=>p.card_print_id+'|'+p.finish_key)).size,state.children.length,'duplicate_exact_printing');
 same(state.options.map(p=>p.id).sort(),[r.retained_reverse.id,...(exact?[r.new_child.id]:[])].sort(),'public_option_scope_changed');
 return exact?'exact':'before';
}
export function assertRetained(before,after,plan=buildPlan()){
 assertPlan(plan);for(const k of ['sets','parents','identities','aliases','parent_mappings','printing_mappings'])same(sort(after[k]),sort(before[k]),'retained_state_changed:'+k);
 same(after.children.filter(r=>r.id!==plan.children[0].id),before.children.filter(r=>r.id!==plan.children[0].id),'retained_children_changed');
 same(after.reviews.filter(r=>r.id!==plan.reviews[0].id),before.reviews.filter(r=>r.id!==plan.reviews[0].id),'retained_reviews_changed');
 same(after.options.filter(r=>r.id!==plan.children[0].id),before.options.filter(r=>r.id!==plan.children[0].id),'retained_public_option_changed');
 return {pass:true,production_execution_enabled:false};
}
export async function readInsertSchema(c){
 const tables=['raw_imports','card_printings','card_printing_truth_reviews'];
 const columns=(await c.query("select table_name,column_name,data_type,is_nullable,column_default,is_generated,generation_expression from information_schema.columns where table_schema='public' and table_name=any($1::text[]) order by table_name,ordinal_position",[tables])).rows;
 const constraints=(await c.query("select c.relname \"table\",k.conname name,pg_get_constraintdef(k.oid) definition from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=any($1::text[]) order by c.relname,k.conname",[tables])).rows;
 const indexes=(await c.query("select tablename,indexname,indexdef from pg_indexes where schemaname='public' and tablename=any($1::text[]) order by tablename,indexname",[tables])).rows;
 const triggers=(await c.query("select c.relname \"table\",t.tgname name,t.tgenabled enabled,pg_get_triggerdef(t.oid) definition,pg_get_functiondef(t.tgfoid) function_definition from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=any($1::text[]) and not t.tgisinternal order by c.relname,t.tgname",[tables])).rows;
 const rules=(await c.query("select schemaname,tablename,rulename,definition from pg_rules where schemaname='public' and tablename=any($1::text[]) order by tablename,rulename",[tables])).rows;
 const schema={columns,constraints,indexes,triggers,rules};assert.equal(hash(schema),'6e09d4294a08b60725c1e669a4221389120a957ed14754fb5f44bfdc3aed8b77','reviewed_insert_effect_schema_changed');
 const p=buildPlan();for(const [table,row]of [['raw_imports',p.audit],['card_printings',p.children[0]],['card_printing_truth_reviews',p.reviews[0]]])same(Object.keys(row).sort(),columns.filter(c=>c.table_name===table).map(c=>c.column_name).sort(),'every_insert_column_explicit');
 return schema;
}

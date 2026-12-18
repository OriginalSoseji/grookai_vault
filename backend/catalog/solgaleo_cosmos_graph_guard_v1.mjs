// Source-bound read-only preflight frame. It grants no execution authority.
import assert from 'node:assert/strict';import {createHash} from 'node:crypto';
const canonical=v=>Array.isArray(v)?v.map(canonical):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
export const hash=v=>createHash('sha256').update(JSON.stringify(canonical(v))).digest('hex');
const same=(a,b,m)=>assert.equal(hash(a),hash(b),m);
const parent='fdec964a-a0f1-4cbd-8942-b6cd952a2dd1',reverse='6dc1e526-d271-4f78-aabc-5a19d5b4c98d',cosmos='44d2098c-7df3-5305-a50b-adfdb646ef89';
const effectKeys=['columns','constraints','indexes','triggers','rules'];
export const effectHash=g=>hash(Object.fromEntries(effectKeys.map(k=>[k,g.insert_schema[k]])));
export const securityHash=g=>hash({tables:g.insert_schema.table_security,columns:g.insert_schema.column_security,policies:g.insert_schema.policies,grants:g.insert_schema.grants,effective:g.effective_privileges,roles:g.role_capabilities,functions:g.public_functions});
const names=['raw_imports','card_printings','card_printing_truth_reviews'];
function structural(g,pins){
 assert.equal(g.source_commit,pins.source_commit,'current_source_changed');
 same(g.target,{parent,set:'ba3e2934-838e-4776-b75f-b0ea052c98f8',reverse,cosmos,gv_id:'GV-PK-SM12-142-COSMIC-ECLIPSE-STAMP'},'exact_target_scope_required');
 assert.equal(g.parent.set_id,g.target.set);assert.equal(g.parent.set_code,'sm12');
 assert.equal(g.parent.id,parent);assert.equal(g.parent.gv_id,'GV-PK-SM12-142-COSMIC-ECLIPSE-STAMP');assert.equal(g.parent.name,'Solgaleo');assert.equal(g.parent.number_plain,'142');assert.equal(g.parent.variant_key,'cosmic_eclipse_stamp');assert.equal(g.parent.identity_domain,'pokemon_eng_standard');
 same(g.counts,{parents:273,children:548,reviews:414},'set_counts_changed');same(g.profiles,[{finish_key:'cracked_ice',rows:2},{finish_key:'holo',rows:100},{finish_key:'normal',rows:252},{finish_key:'reverse',rows:194}],'set_finish_profile_changed');
 same(g.children,[{id:reverse,card_print_id:parent,finish_key:'reverse',printing_gv_id:'GV-PK-SM12-142-COSMIC-ECLIPSE-STAMP-RH'}],'retained_reverse_or_target_children_changed');
 assert.equal(effectHash(g),'6e09d4294a08b60725c1e669a4221389120a957ed14754fb5f44bfdc3aed8b77','unreviewed_insert_effects');
 assert.equal(securityHash(g),pins.security_sha256,'security_or_public_function_changed');
 assert.equal(g.insert_schema.table_security.length,3);for(const t of g.insert_schema.table_security){assert.ok(names.includes(t.relation));assert.equal(t.rls,true);assert.equal(t.owner,'postgres');}
 assert.ok(g.insert_schema.column_security.every(c=>c.acl===null),'column_privilege_needs_review');
 assert.equal(g.effective_privileges.length,6);const roles=new Set();for(const p of g.effective_privileges){assert.ok(['anon','authenticated'].includes(p.role_name));assert.ok(names.includes(p.table_name));assert.equal(p.can_insert,false);assert.equal(p.can_update,false);assert.equal(p.can_delete,false);roles.add(p.role_name+'|'+p.table_name);}assert.equal(roles.size,6);
 assert.equal(g.role_capabilities.length,2);same(g.role_capabilities.map(r=>r.rolname).sort(),['anon','authenticated']);for(const r of g.role_capabilities)for(const flag of ['rolcanlogin','rolsuper','rolbypassrls','public_create','auth_create'])assert.equal(r[flag],false,'unsafe_client_capability');
 assert.equal(g.public_functions.length,2);for(const f of g.public_functions){assert.equal(f.security_definer,true);assert.equal(f.volatility,'s');assert.equal(f.owner,'postgres');}
 assert.equal(hash(g.foreign_keys),pins.foreign_inventory_sha256,'fk_inventory_changed');assert.equal(g.foreign_keys.length,95);
 const edges=new Map();for(const e of g.foreign_keys){assert.equal(e.key_count,1);assert.equal(e.target_column,'id');assert.ok(['card_prints','card_printings'].includes(e.target));const key=e.schema_name+'.'+e.relation+'|'+e.constraint_name;assert.ok(!edges.has(key),'duplicate_fk_edge');edges.set(key,e);}
 const covered=new Set();const relations=new Set();for(const p of g.foreign_footprints){assert.match(p.sha256,/^[a-f0-9]{64}$/);assert.ok(Number.isSafeInteger(p.rows)&&p.rows>=0);assert.ok(!relations.has(p.relation),'duplicate_relation_proof');relations.add(p.relation);for(const e of p.edges){const key=p.relation+'|'+e;assert.ok(edges.has(key),'unbound_relation_edge');assert.ok(!covered.has(key),'duplicate_covered_edge');covered.add(key);}}
 assert.equal(covered.size,edges.size,'fk_coverage_incomplete');assert.equal(relations.size,79);
 assert.equal(hash(g.json_inventory),pins.json_inventory_sha256,'stored_json_inventory_changed');assert.equal(g.json_inventory.length,290);
 const whole=new Map(g.whole_set_native_sha256.map(p=>[p.table,p]));assert.equal(whole.size,5);same([...whole.keys()].sort(),['sets','card_prints','card_printings','card_printing_truth_reviews','card_print_identity'].sort());
 for(const p of whole.values()){assert.match(p.sha256,/^[a-f0-9]{64}$/);assert.ok(Number.isSafeInteger(p.rows)&&p.rows>=0);}assert.equal(whole.get('sets').rows,1);assert.equal(whole.get('card_prints').rows,273);assert.equal(whole.get('card_printings').rows,548);assert.equal(whole.get('card_printing_truth_reviews').rows,414);
 assert.equal(g.source_originals.length,4);assert.equal(hash(g.source_originals),pins.source_originals_sha256,'source_original_changed');assert.equal(g.customer_rows_exported,0);
}
export function validatePublicBaseline(http){
 assert.equal(http.pass,true);assert.equal(http.anonymous_key_present,true);assert.equal(http.no_authentication_session_created,true);assert.equal(http.production_writes,0);assert.equal(http.new_cosmos_public_acceptance,false);
 assert.equal(http.results.length,2);same(http.results.map(r=>r.role).sort(),['anonymous','system']);
 for(const r of http.results){assert.equal(r.pass,true);assert.equal(r.status,200);same(r.options,[{id:reverse,card_print_id:parent,printing_gv_id:'GV-PK-SM12-142-COSMIC-ECLIPSE-STAMP-RH',finish_key:'reverse',finish_is_active:true}],'public_before_options_changed');}
 return {pass:true,scope:'existing_public_HTTP_baseline_only',new_cosmos_public_acceptance:false};
}
export function freezeFrame(g,pins,http){
 structural(g,pins);validatePublicBaseline(http);
 const body={version:'SOLGALEO_GRAPH_SECURITY_BEFORE_FRAME_V1',source_commit:g.source_commit,target:g.target,parent:g.parent,children:g.children,counts:g.counts,profiles:g.profiles,whole_set_native_sha256:g.whole_set_native_sha256,foreign_keys:g.foreign_keys,foreign_footprints:g.foreign_footprints,json_inventory:g.json_inventory,security_sha256:securityHash(g),insert_effect_sha256:effectHash(g),source_originals:g.source_originals,production_execution_ready:false,whole_set_completion:false,json_data_scanned:false,production_writer_conservation_qualified:false};
 return {...body,fingerprint:hash(body)};
}
export function assertUnchangedBefore(frame,current,pins,http){
 const {fingerprint,...body}=frame;assert.equal(hash(body),fingerprint,'frame_hash_changed');
 const actual=freezeFrame(current,pins,http);same(frame,actual,'source_parent_reference_security_or_whole_set_drift');
 return {pass:true,scope:'exact_unchanged_prewrite_frame',production_execution_ready:false,after_insert_conservation_qualified:false};
}

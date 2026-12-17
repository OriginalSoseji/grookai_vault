import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {printingManifestHash as hash} from './printing_completeness_gate_v1.mjs';
export async function readM6aParentSchemaV1(c){
  const rows=async(sql,args=[])=>(await c.query(sql,args)).rows,tables={};
  await c.query('set local search_path=public,extensions');
  for(const table of ['sets','raw_imports','card_prints','card_print_identity','card_print_identity_source_evidence','card_print_family_review_queue']){
    const relation='public.'+table;tables[table]={
      columns:await rows("select row_number() over(order by ordinal_position)::int column_order,column_name,data_type,udt_schema,udt_name,is_nullable,column_default,is_identity,identity_generation,is_generated,generation_expression from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position",[table]),
      constraints:await rows('select conname,contype,condeferrable,condeferred,convalidated,pg_get_constraintdef(oid,true) definition from pg_constraint where conrelid=$1::regclass order by conname',[relation]),
      indexes:await rows("select indexname,indexdef from pg_indexes where schemaname='public' and tablename=$1 order by indexname",[table]),
      security:await rows('select pg_get_userbyid(relowner) owner,relrowsecurity rls,relforcerowsecurity force_rls,relacl::text acl from pg_class where oid=$1::regclass',[relation]),
      policies:await rows("select policyname,permissive,roles,cmd,qual,with_check from pg_policies where schemaname='public' and tablename=$1 order by policyname",[table]),
      triggers:await rows('select tgname,pg_get_triggerdef(oid,true) definition,pg_get_functiondef(tgfoid) function_definition from pg_trigger where tgrelid=$1::regclass and not tgisinternal order by tgname',[relation]),
      rules:await rows("select rulename,pg_get_ruledef(oid,true) definition from pg_rewrite where ev_class=$1::regclass and rulename<>'_RETURN' order by rulename",[relation]),
      inbound:await rows("select n.nspname schema,c.relname relation,k.conname,pg_get_constraintdef(k.oid,true) definition from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where k.contype='f' and k.confrelid=$1::regclass order by n.nspname,c.relname,k.conname",[relation])
    };
  }
  return{tables,ledger:await rows('select version from supabase_migrations.schema_migrations order by version'),identity_functions:await rows("select p.oid::regprocedure::text signature,pg_get_functiondef(p.oid) definition,p.prosecdef security_definer,p.proconfig config,pg_get_userbyid(p.proowner) owner,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in('card_print_identity_hash_v1','card_print_identity_serialize_key_v1','card_print_identity_approved_hash_dimension_keys_v1','card_print_identity_ordered_domain_dimensions_v1','card_print_identity_normalize_optional_text_v1') order by signature")};
}
export function assertM6aParentSchemaV1(schema){
  const bytes=fs.readFileSync(new URL('../../docs/catalog/m6a_parent_admission_v1/schema525.json',import.meta.url));
  assert.equal(createHash('sha256').update(bytes).digest('hex'),'804e72d46a4461d625f79fdfb7ee426b7debce117f3d2a9ffb22eebae6f7799f');
  const expected=JSON.parse(bytes);
  assert.equal(hash(schema),hash(expected),'M6A_SCHEMA_SECURITY_OR_IDENTITY_HASH_LAW_CHANGED');return schema;
}

import assert from'node:assert/strict';
import{assertWcdCompletionPlanV1,WCD_COMPLETION_LOCAL_DATABASE_V1,WCD_COMPLETION_REGISTRY_V1 as R}from'./wcd_completion_v1.mjs';
const literal=v=>"'"+JSON.stringify(v).replaceAll("'","''")+"'::jsonb";
const identityJson=alias=>'jsonb_build_object('+['id','card_print_id','identity_domain','set_code_identity','printed_number','normalized_printed_name','source_name_raw','identity_payload','identity_key_version','identity_key_hash','is_active'].map(k=>"'"+k+"',"+alias+'.'+k).join(',')+')';
// This is the transaction exercised by the full-schema local qualification.
// It has no production mode, connection URL, environment switch, or write CLI.
export function compileWcdCompletionLocalSqlV1(plan,{mode='rollback'}={}){
 assertWcdCompletionPlanV1(plan);assert.ok(['rollback','commit'].includes(mode));assert.equal(plan.production_execution_supported,false);assert.equal(plan.local_execution_database,WCD_COMPLETION_LOCAL_DATABASE_V1);
 const protectedChecks=`
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.card_prints t WHERE id=ANY(parent_ids);
 IF actual IS DISTINCT FROM b->'parents' THEN RAISE EXCEPTION 'WCD_PARENT_DRIFT'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.card_printings t WHERE card_print_id=ANY(parent_ids);
 IF actual IS DISTINCT FROM b->'printings' THEN RAISE EXCEPTION 'WCD_PRINTING_DRIFT'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.card_printing_truth_reviews t WHERE card_printing_id IN(SELECT id FROM public.card_printings WHERE card_print_id=ANY(parent_ids));
 IF actual IS DISTINCT FROM b->'reviews' THEN RAISE EXCEPTION 'WCD_REVIEW_DRIFT'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.card_print_identity_aliases t WHERE canonical_card_print_id=ANY(parent_ids) OR legacy_card_print_id=ANY(parent_ids);
 IF actual IS DISTINCT FROM b->'identity_aliases' THEN RAISE EXCEPTION 'WCD_ALIAS_DRIFT'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.card_print_identity t WHERE id=ANY(pilot_identity_ids);
 IF actual IS DISTINCT FROM b->'identities' THEN RAISE EXCEPTION 'WCD_PILOT_IDENTITY_DRIFT'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.external_printing_mappings t WHERE card_printing_id IN(SELECT id FROM public.card_printings WHERE card_print_id=ANY(parent_ids)) OR(source IN('tcgplayer','tcgplayer_market') AND split_part(external_id,':',1)=ANY(product_texts));
 IF actual IS DISTINCT FROM b->'printing_mappings' THEN RAISE EXCEPTION 'WCD_PRINTING_MAPPING_DRIFT'; END IF;
 SELECT to_jsonb(t) INTO actual FROM public.tcgcsv_source_sync_runs t WHERE status='completed' AND sync_mode='current_full_sync' AND failed_count=0 ORDER BY finished_at DESC,id DESC LIMIT 1;
 IF actual IS DISTINCT FROM b->'source_run' THEN RAISE EXCEPTION 'WCD_SOURCE_GENERATION_DRIFT'; END IF;
 IF now() < (actual->>'finished_at')::timestamptz OR now() >= (actual->>'finished_at')::timestamptz+interval '36 hours' THEN RAISE EXCEPTION 'WCD_STALE_OR_FUTURE_SOURCE'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY product_id),'[]') INTO actual FROM public.tcgcsv_source_products t WHERE product_id=ANY(product_ids);
 IF actual IS DISTINCT FROM b->'source_products' THEN RAISE EXCEPTION 'WCD_PRODUCT_DRIFT'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.tcgcsv_source_price_daily_observations t WHERE observed_on=(b->'source_run'->>'observed_on')::date AND last_seen_run_id=(b->'source_run'->>'id')::uuid AND product_id=ANY(product_ids);
 IF actual IS DISTINCT FROM b->'source_quotes' THEN RAISE EXCEPTION 'WCD_QUOTE_DRIFT'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO actual FROM public.tcgcsv_source_artifacts t WHERE id IN(SELECT(value->>'id')::uuid FROM jsonb_array_elements(b->'source_artifacts'));
 IF actual IS DISTINCT FROM b->'source_artifacts' THEN RAISE EXCEPTION 'WCD_ARTIFACT_DRIFT'; END IF;`;
 const readInserted=`
 SELECT coalesce(jsonb_agg(${identityJson('t')} ORDER BY t.id),'[]') INTO identities_actual FROM public.card_print_identity t WHERE (card_print_id=ANY(parent_ids) OR id=ANY(identity_ids)) AND NOT(id=ANY(pilot_identity_ids));
 SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY id),'[]') INTO mappings_actual FROM public.external_mappings t WHERE card_print_id=ANY(parent_ids) OR id=ANY(mapping_ids) OR(source IN('tcgplayer','tcgplayer_market') AND split_part(external_id,':',1)=ANY(product_texts));
 SELECT jsonb_build_object('id',id::text,'source',source,'status',status,'notes',notes,'payload',payload) INTO audit_actual FROM public.raw_imports t WHERE id=(p->'audit'->>'id')::bigint;
 SELECT coalesce(jsonb_agg(${identityJson('t')} ORDER BY t.id),'[]') INTO hashes_actual FROM public.card_print_identity t WHERE is_active AND identity_domain='pokemon_eng_standard' AND identity_key_version='pokemon_eng_standard:v1' AND identity_key_hash=ANY(identity_hashes);`;
 return `BEGIN ISOLATION LEVEL SERIALIZABLE;
SET LOCAL timezone='UTC'; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $local_only$ BEGIN IF current_database()<>'${WCD_COMPLETION_LOCAL_DATABASE_V1}' THEN RAISE EXCEPTION 'WCD_LOCAL_DATABASE_REQUIRED'; END IF; END $local_only$;
LOCK TABLE public.card_print_identity,public.external_mappings,public.raw_imports IN SHARE ROW EXCLUSIVE MODE;
DO $wcd$
DECLARE p jsonb:=${literal(plan)}; b jsonb; actual jsonb; identities_actual jsonb; mappings_actual jsonb; hashes_actual jsonb; audit_actual jsonb; identities_expected jsonb; mappings_expected jsonb; parent_ids uuid[]; pilot_identity_ids uuid[]; identity_ids uuid[]; identity_hashes text[]; product_ids integer[]; product_texts text[]; mapping_ids bigint[]; n integer;
BEGIN
 b:=p->'state_before';
 SELECT array_agg((value->>'id')::uuid) INTO parent_ids FROM jsonb_array_elements(b->'parents');
 SELECT coalesce(array_agg((value->>'id')::uuid),'{}') INTO pilot_identity_ids FROM jsonb_array_elements(b->'identities');
 SELECT array_agg((value->>'id')::uuid),array_agg(value->>'identity_key_hash'),jsonb_agg(value ORDER BY value->>'id') INTO identity_ids,identity_hashes,identities_expected FROM jsonb_array_elements(p->'identities');
 SELECT array_agg((value->>'id')::bigint),array_agg((value->>'external_id')::integer),array_agg(value->>'external_id') INTO mapping_ids,product_ids,product_texts FROM jsonb_array_elements(p->'mappings');
 SELECT jsonb_agg(value ORDER BY(value->>'id')::bigint) INTO mappings_expected FROM jsonb_array_elements((b->'parent_mappings')||(p->'mappings'));
 IF (SELECT count(*) FROM public.card_prints)<40000 OR (SELECT count(*) FROM public.sets)<150 OR (SELECT count(*) FROM public.card_print_traits)<5000 THEN RAISE EXCEPTION 'WCD_CANONICAL_MATURITY_REQUIRED'; END IF;
 IF EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid IN('public.card_print_identity'::regclass,'public.external_mappings'::regclass,'public.raw_imports'::regclass) AND NOT tgisinternal AND (tgtype&4)=4) THEN RAISE EXCEPTION 'WCD_INSERT_TRIGGER'; END IF;
 IF EXISTS(SELECT 1 FROM pg_rewrite WHERE ev_class IN('public.card_print_identity'::regclass,'public.external_mappings'::regclass,'public.raw_imports'::regclass) AND rulename<>'_RETURN') THEN RAISE EXCEPTION 'WCD_REWRITE_RULE'; END IF;
 ${protectedChecks}
 ${readInserted}
 IF identities_actual=identities_expected AND hashes_actual=identities_expected AND mappings_actual=mappings_expected AND audit_actual=p->'audit' THEN RAISE NOTICE 'WCD_EXACT_REPEAT_ZERO_WRITES'; RETURN; END IF;
 IF identities_actual<>'[]'::jsonb OR hashes_actual<>'[]'::jsonb OR mappings_actual IS DISTINCT FROM b->'parent_mappings' OR audit_actual IS NOT NULL THEN RAISE EXCEPTION 'WCD_PARTIAL_OR_COLLIDING_STATE'; END IF;
 INSERT INTO public.card_print_identity(id,card_print_id,identity_domain,set_code_identity,printed_number,normalized_printed_name,source_name_raw,identity_payload,identity_key_version,identity_key_hash,is_active)
 SELECT id,card_print_id,identity_domain,set_code_identity,printed_number,normalized_printed_name,source_name_raw,identity_payload,identity_key_version,identity_key_hash,is_active FROM jsonb_to_recordset(p->'identities') x(id uuid,card_print_id uuid,identity_domain text,set_code_identity text,printed_number text,normalized_printed_name text,source_name_raw text,identity_payload jsonb,identity_key_version text,identity_key_hash text,is_active boolean);
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1920 THEN RAISE EXCEPTION 'WCD_IDENTITY_INSERT_COUNT'; END IF;
 INSERT INTO public.external_mappings(id,card_print_id,source,external_id,meta,synced_at,active)
 SELECT id,card_print_id,source,external_id,meta,synced_at,active FROM jsonb_to_recordset(p->'mappings') x(id bigint,card_print_id uuid,source text,external_id text,meta jsonb,synced_at timestamptz,active boolean);
 GET DIAGNOSTICS n=ROW_COUNT; IF n<>1617 THEN RAISE EXCEPTION 'WCD_MAPPING_INSERT_COUNT'; END IF;
 INSERT INTO public.raw_imports(id,source,status,notes,payload) VALUES((p->'audit'->>'id')::bigint,p->'audit'->>'source',p->'audit'->>'status',p->'audit'->>'notes',p->'audit'->'payload');
 ${protectedChecks}
 ${readInserted}
 IF identities_actual IS DISTINCT FROM identities_expected OR hashes_actual IS DISTINCT FROM identities_expected OR mappings_actual IS DISTINCT FROM mappings_expected OR audit_actual IS DISTINCT FROM p->'audit' THEN RAISE EXCEPTION 'WCD_POSTWRITE_CONSERVATION_FAILED'; END IF;
 RAISE NOTICE 'WCD_1920_IDENTITIES_1617_MAPPINGS_ONE_AUDIT';
END $wcd$;
${mode==='commit'?'COMMIT':'ROLLBACK'};
`;
}

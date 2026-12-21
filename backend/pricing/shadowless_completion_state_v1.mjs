import {SHADOWLESS_COMPLETION_REGISTRY_V1 as R,proposeShadowlessCompletionRowsV1} from './shadowless_completion_v1.mjs';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
export const SHADOWLESS_COMPLETION_AUDIT_ID_V1='-'+BigInt('0x'+hash({version:R.version,registry:R.fingerprint}).slice(0,15));
export async function readShadowlessCompletionStateV1(c){
  const rows=async(sql,args=[])=>(await c.query(sql,args)).rows.map(r=>r.row),draft=proposeShadowlessCompletionRowsV1(),ids=R.targets.map(t=>t.parent_id),products=R.targets.map(t=>t.product_id),childIds=R.targets.map(t=>t.printing_id),state={};
  state.sanity=(await c.query("select current_setting('transaction_read_only') read_only,(select count(*)::int from public.card_prints) parents,(select count(*)::int from public.sets) sets,(select count(*)::int from public.card_print_traits) traits")).rows[0];
  state.parents=await rows('select to_jsonb(p) row from public.card_prints p where id=any($1::uuid[]) order by id',[ids]);
  state.printings=await rows('select to_jsonb(p) row from public.card_printings p where card_print_id=any($1::uuid[]) order by id',[ids]);
  state.reviews=await rows('select to_jsonb(r) row from public.card_printing_truth_reviews r where card_printing_id=any($1::uuid[]) order by id',[childIds]);
  state.identities=await rows('select to_jsonb(i) row from public.card_print_identity i where card_print_id=any($1::uuid[]) order by id',[ids]);
  state.identity_uuid_collisions=await rows('select to_jsonb(i) row from public.card_print_identity i where id=any($1::uuid[]) order by id',[draft.identities.map(i=>i.id)]);
  state.global_identity_hash_matches=await rows("select to_jsonb(i) row from public.card_print_identity i where is_active and identity_domain='pokemon_eng_standard' and identity_key_version='pokemon_eng_standard:v1' and identity_key_hash=any($1::text[]) order by id",[draft.identities.map(i=>i.identity_key_hash)]);
  state.mapping_id_collisions=await rows("select to_jsonb(m)||jsonb_build_object('id',m.id::text) row from public.external_mappings m where id=any($1::bigint[]) order by id",[draft.mappings.map(m=>m.id)]);
  state.active_source_mappings=await rows("select to_jsonb(m)||jsonb_build_object('id',m.id::text) row from public.external_mappings m where active and source in('tcgplayer','tcgplayer_market') and split_part(external_id,':',1)=any($1::text[]) order by id",[products.map(String)]);
  state.active_printing_mappings=await rows("select to_jsonb(m) row from public.external_printing_mappings m where active and source in('tcgplayer','tcgplayer_market') and split_part(external_id,':',1)=any($1::text[]) order by id",[products.map(String)]);
  state.identity_aliases=await rows('select to_jsonb(a) row from public.card_print_identity_aliases a where canonical_card_print_id=any($1::uuid[]) or legacy_card_print_id=any($1::uuid[]) order by id',[ids]);
  state.prior_provider_mappings=await rows("select to_jsonb(m)||jsonb_build_object('id',m.id::text) row from public.external_mappings m where card_print_id=any($1::uuid[]) order by id",[ids]);
  state.prior_printing_mappings=await rows('select to_jsonb(m) row from public.external_printing_mappings m where card_printing_id=any($1::uuid[]) order by id',[childIds]);
  state.native_parent_projections=await rows(`select jsonb_build_object('id',p.id,'projection',public.card_print_identity_backfill_projection_v1(s.source,p.set_code,s.code,p.number,p.number_plain,p.name,p.variant_key,p.printed_total,p.printed_set_abbrev)) row from public.card_prints p join public.sets s on s.id=p.set_id where p.id=any($1::uuid[]) order by p.id`,[ids]);
  state.source_run=(await rows("select to_jsonb(r) row from public.tcgcsv_source_sync_runs r where status='completed' and sync_mode='current_full_sync' and failed_count=0 order by finished_at desc,id desc limit 1"))[0];
  if(state.source_run){
    state.source_products=await rows('select to_jsonb(p) row from public.tcgcsv_source_products p where category_id=3 and product_id=any($1::int[]) order by product_id',[products]);
    state.source_quotes=await rows('select to_jsonb(q) row from public.tcgcsv_source_price_daily_observations q where category_id=3 and product_id=any($1::int[]) and observed_on=$2::date and last_seen_run_id=$3::uuid order by id',[products,state.source_run.observed_on,state.source_run.id]);
    state.source_artifacts=await rows('select to_jsonb(a) row from public.tcgcsv_source_artifacts a where id=any($1::uuid[]) order by id',[[...new Set(state.source_quotes.map(q=>q.source_artifact_id))]]);
  }
  state.public_options=(await c.query('select * from public.get_public_card_printing_options_v1($1::uuid[],1000,0)',[ids])).rows;
  state.audit=await rows("select to_jsonb(r)||jsonb_build_object('id',r.id::text) row from public.raw_imports r where id=$1::bigint",[SHADOWLESS_COMPLETION_AUDIT_ID_V1]);
  return state;
}

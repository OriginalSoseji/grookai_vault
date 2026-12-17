// Complete membership reads for M6. The caller supplies a transaction and controls its lifetime.
import {buildM6Plan, VERSION} from './m6_storm_emeralda_single_printings_v1.mjs';

export async function readM6Frame(client) {
  const {audit,links,reviews} = buildM6Plan();
  const {singles,scope} = audit.payload;
  const parents = singles.map(x=>x.parent_id);
  const identities = singles.map(x=>x.identity_id);
  const children = singles.map(x=>x.printing_id);
  const products = links.map(x=>x.external_id);
  // ECMAScript trim characters used by the warehouse's product ID reader.
  const whitespace = '\t\n\v\f\r \u00a0\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u2028\u2029\u202f\u205f\u3000\ufeff';
  const result = {};
  const get = async (key,sql,args=[]) => {
    const {rows} = await client.query(sql,args);
    result[key] = rows.map(x=>x.row);
  };
  // Match the pricing view's tie-break order. Keep incomplete evidence in
  // scope so a newer completed run with failed rows cannot renew the plan.
  await get('generation',`select to_jsonb(t) row from public.tcgcsv_source_sync_runs t
    where status='completed' and sync_mode='current_full_sync'
    order by finished_at desc,created_at desc,id desc limit 1`);
  await get('sets','select to_jsonb(t) row from public.sets t where id=$1 or code=$2',[scope.set_id,scope.set_code]);
  // The warehouse also recognizes direct product IDs on legacy parents.
  // Test each field independently so a second ID cannot mask a collision.
  await get('peers',`select to_jsonb(t) row from public.card_prints t
    where set_id=$1 or set_code=$2 or id=any($3::uuid[]) or gv_id=any($4::text[])
       or ltrim(btrim(tcgplayer_id::text,$6),'0')=any($5::text[])
       or ltrim(btrim(external_ids->>'tcgplayer',$6),'0')=any($5::text[])
       or ltrim(btrim(external_ids->>'tcgplayer_id',$6),'0')=any($5::text[])`,
    [scope.set_id,scope.set_code,parents,singles.flatMap(x=>[x.parent_gv,x.printing_gv]),products,whitespace]);
  await get('identities','select to_jsonb(t) row from public.card_print_identity t where card_print_id=any($1::uuid[]) or id=any($2::uuid[])',
    [parents,identities]);
  await get('evidence',`select to_jsonb(t) row from public.card_print_identity_source_evidence t
    where card_print_id=any($1::uuid[]) or card_print_identity_id=any($2::uuid[])`,[parents,identities]);
  await get('aliases',`select to_jsonb(t) row from public.card_print_identity_aliases t
    where legacy_card_print_id=any($1::uuid[]) or canonical_card_print_id=any($1::uuid[])`,[parents]);
  await get('children',`select to_jsonb(t) row from public.card_printings t
    where card_print_id=any($1::uuid[]) or id=any($2::uuid[]) or printing_gv_id=any($3::text[]) or provenance_source=$4`,
    [parents,children,singles.flatMap(x=>[x.parent_gv,x.printing_gv]),VERSION]);
  await get('reviews',`select to_jsonb(t) row from public.card_printing_truth_reviews t
    where card_printing_id=any($1::uuid[]) or id=any($2::uuid[]) or reviewed_by=$3`,[children,reviews.map(x=>x.id),VERSION]);
  const provider = `lower(btrim(source,$3)) in ('tcgplayer','tcgcsv','tcgplayer_market')`;
  const claim = `ltrim(btrim(split_part(external_id,':',1),$3),'0')=any($2::text[])`;
  await get('parent_mappings',`select to_jsonb(t) row from public.external_mappings t
    where ${provider} and (card_print_id=any($1::uuid[]) or ${claim})`,[parents,products,whitespace]);
  await get('printing_mappings',`select to_jsonb(t) row from public.external_printing_mappings t
    where (${provider} and (card_printing_id=any($1::uuid[]) or ${claim})) or id=any($4::uuid[]) or meta->>'raw_import_id'=$5`,
    [children,products,whitespace,links.map(x=>x.id),audit.id]);
  await get('audits',`select to_jsonb(t)||jsonb_build_object('id',id::text) row from public.raw_imports t
    where id=$1::bigint or source=$2`,[audit.id,VERSION]);
  await get('groups','select to_jsonb(t) row from public.tcgcsv_source_groups t where category_id=85 and group_id=24791');
  await get('artifacts',`select to_jsonb(t) row from public.tcgcsv_source_artifacts t
    where category_id=85 and group_id=24791 and sync_run_id=$1`,[scope.source_id]);
  await get('products',`select to_jsonb(t) row from public.tcgcsv_source_products t where source_active and
    ((category_id=85 and group_id=24791) or product_id=any($1::bigint[]))`,[products]);
  // Cross-TCG duplicate counts partition by product and subtype across groups.
  // Preserve the full group plus any same-run observations of these products.
  await get('quotes',`select to_jsonb(t) row from public.tcgcsv_source_price_daily_observations t
    where observed_on=$1 and ((category_id=85 and group_id=24791)
      or (category_id in (68,85) and last_seen_run_id=$2 and product_id=any($3::bigint[])))`,
    [scope.observed_on,scope.source_id,products]);
  await get('visible',`select jsonb_build_array(id,public.catalog_card_print_visible_to_request_v1(id)) row
    from public.card_prints where id=any($1::uuid[])`,[parents]);
  await get('views',`select jsonb_build_array(pg_get_viewdef('public.v_cross_tcg_market_targets_v2'::regclass,true),
    pg_get_viewdef('public.v_cross_tcg_market_candidates_v2'::regclass,true)) row`);
  return result;
}

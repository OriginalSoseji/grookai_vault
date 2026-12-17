import assert from 'node:assert/strict';
import test from 'node:test';
import {execFileSync} from 'node:child_process';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {
  buildM6Plan, classifyM6Frame, inspectM6Effects, PLAN_SHA256, readRegistry, REGISTRY_SHA256, VERSION
} from '../../backend/pricing/m6_storm_emeralda_single_printings_v1.mjs';
import {readM6Frame} from '../../backend/pricing/m6_storm_emeralda_single_printings_v1_read.mjs';

const registry = readRegistry(), plan = buildM6Plan(registry);
const {audit,children,reviews,links} = plan;

test('113 individual M6 positions, with both components of each of three paired pages',()=>{
  assert.equal(hash(registry),REGISTRY_SHA256);
  assert.equal(hash(plan),PLAN_SHA256);
  assert.equal(registry.singles.length,113);
  assert.deepEqual(registry.singles.filter(x=>x.side).map(x=>[x.number,x.side,x.official_id]),[
    [71,'left',50409],[72,'right',50409],[73,'left',50410],
    [74,'right',50410],[75,'left',50411],[76,'right',50411]
  ]);
  assert.equal(new Set(registry.singles.map(x=>x.official_id)).size,110);
  assert.equal(links.filter(x=>x.meta.source_subtype==='Normal').length,60);
  assert.equal(links.filter(x=>x.meta.source_subtype==='Holofoil').length,53);
  assert.equal(registry.singles.filter(x=>x.stored_total===null).length,29);
});

test('one receipt and 251 exact row proposals leave existing identities and reviewed printings alone',()=>{
  assert.deepEqual(Object.keys(plan),['audit','children','reviews','links']);
  assert.deepEqual([children.length,reviews.length,links.length],[69,69,113]);
  assert.equal(audit.source,VERSION);
  assert.equal(audit.payload.registry_sha256,REGISTRY_SHA256);
  assert.ok(BigInt(audit.id)<-BigInt(Number.MAX_SAFE_INTEGER));
  for (const [key,rows] of Object.entries({children,reviews,links})) {
    assert.equal(hash(rows),audit.payload[key+'_sha256']);
    assert.equal(new Set(rows.map(x=>x.id)).size,rows.length);
  }
  for (const x of registry.singles) {
    const link = links.find(y=>y.external_id===String(x.product_id));
    assert.equal(link.card_printing_id,x.printing_id);
    assert.equal(link.meta.source_quote_id,x.quote_id);
    assert.equal(link.meta.source_subtype,x.subtype);
    assert.equal(link.meta.raw_import_id,audit.id);
    const child = children.find(y=>y.id===x.printing_id);
    const review = reviews.find(y=>y.card_printing_id===x.printing_id);
    if (x.existing_review_id) {
      assert.equal(child,undefined);
      assert.equal(review,undefined);
      assert.equal(link.meta.review_id,x.existing_review_id);
    } else {
      assert.equal(child.card_print_id,x.parent_id);
      assert.equal(child.printing_gv_id,x.printing_gv);
      assert.equal(child.image_status,null);
      assert.equal(child.image_url,null);
      assert.equal(link.meta.review_id,review.id);
      assert.equal(review.evidence.family_completeness,'not_assessed');
      assert.equal(review.evidence.image_verified,false);
      assert.deepEqual(review.expected_finish_keys,[x.finish]);
      assert.equal(review.evidence.variant_id,x.variant_id);
    }
  }
  for (const x of registry.non_singles) assert.ok(!links.some(y=>y.external_id===String(x.product_id)));
});

test('a fresh process recreates the same clock, receipt, reviews and provider links',()=>{
  const module = new URL('../../backend/pricing/m6_storm_emeralda_single_printings_v1.mjs',import.meta.url);
  const body = "import {buildM6Plan} from '"+module.href+"'; process.stdout.write(JSON.stringify(buildM6Plan()));";
  assert.deepEqual(JSON.parse(execFileSync(process.execPath,['--input-type=module','-e',body])),plan);
});

test('rejects a changed claim for any position, forecast, source or evidence',()=>{
  for (let i=0;i<113;i++) {
    const cards = registry.singles.slice();
    cards[i] = {...cards[i],official_sha256:'0'.repeat(64)};
    assert.throws(()=>buildM6Plan({...registry,singles:cards}),/unrecognized registry/);
  }
  for (const [key,value] of Object.entries({
    parent_id:'moved',printing_id:'new',side:'left',number:9,market_usd:0,quote_id:'replaced',
    existing_review_id:null,finish:'reverse',printed_number:'001/113',variant_id:'new',title_ja:'edited'
  })) {
    const changed = structuredClone(registry);
    changed.singles[0][key] = value;
    assert.throws(()=>buildM6Plan(changed));
  }
  assert.throws(()=>buildM6Plan({...registry,source_id:'new'}));
  assert.throws(()=>buildM6Plan({...registry,singles:registry.singles.slice(1)}));
  assert.throws(()=>inspectM6Effects({}, {...plan,links:links.slice(1)}),/different M6 plan/);
});

test('reader obtains both directions and complete memberships without filtering away conflicts',async()=>{
  const calls = [];
  const frame = await readM6Frame({query:async(sql,args)=>{
    assert.match(sql,/^select /i);
    calls.push([sql,args]);
    return {rows:[]};
  }});
  assert.equal(calls.length,17);
  assert.equal(Object.keys(frame).length,calls.length);
  const query = name=>calls.find(([sql])=>sql.includes('public.'+name+' t'));
  const [evidence,ids] = query('card_print_identity_source_evidence');
  assert.match(evidence,/card_print_id=any\(\$1::uuid\[\]\) or card_print_identity_id=any\(\$2::uuid\[\]\)/);
  assert.deepEqual(ids,[
    registry.singles.map(x=>x.parent_id), registry.singles.map(x=>x.identity_id)
  ]);
  assert.match(query('card_print_identity_aliases')[0],/legacy_card_print_id=.* or canonical_card_print_id=/);
  for (const table of ['external_mappings','external_printing_mappings']) {
    const [sql,args] = query(table);
    assert.doesNotMatch(sql,/\bactive\b/);
    assert.ok(sql.includes("btrim(split_part(external_id,':',1),$3)"));
    assert.ok(sql.includes("btrim(source,$3)"));
    for (const space of [' ', '\t', '\n', '\u00a0', '\ufeff']) assert.ok(args[2].includes(space));
    assert.equal(args[0].length,113);
    assert.deepEqual(args[1],links.map(x=>x.external_id));
  }
  assert.match(query('tcgcsv_source_sync_runs')[0],/order by finished_at desc,created_at desc,id desc limit 1/);
  const [parents,params] = query('card_prints');
  for (const field of ['tcgplayer_id::text',"external_ids->>'tcgplayer'","external_ids->>'tcgplayer_id'"]) {
    assert.ok(parents.includes('btrim('+field+','));
  }
  assert.equal(parents.split('=any($5::text[])').length,4);
  assert.deepEqual(params[4],links.map(x=>x.external_id));
  assert.equal(params[5],query('external_mappings')[1][2]);
  const [prices,scope] = query('tcgcsv_source_price_daily_observations');
  assert.match(prices,/observed_on=\$1 and \(\(category_id=85 and group_id=24791\)/);
  assert.match(prices,/category_id in \(68,85\) and last_seen_run_id=\$2 and product_id=any\(\$3::bigint\[\]\)/);
  assert.deepEqual(scope,[audit.payload.scope.observed_on,audit.payload.scope.source_id,links.map(x=>x.external_id)]);
  assert.deepEqual(query('raw_imports')[1],[audit.id,VERSION]);
});

test('current run time and successful downloads are prerequisites even before digest checks',()=>{
  const finish = Date.parse(registry.finished_at);
  const frame = {generation:[{finished_at:registry.finished_at}],artifacts:[{http_status:404}]};
  for (const offset of [-1,36*3600000]) {
    assert.throws(()=>classifyM6Frame(frame,new Date(finish+offset)),/outside 36-hour/);
  }
  assert.throws(()=>classifyM6Frame(frame,new Date(finish)),/unsuccessful artifact/);
  frame.artifacts[0].http_status=200;
  assert.throws(()=>classifyM6Frame(frame,new Date(finish)),/changed in generation/);
});

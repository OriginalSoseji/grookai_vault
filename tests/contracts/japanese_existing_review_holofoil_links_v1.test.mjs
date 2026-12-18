import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {REGISTRY,RAW_ID,EXPECTED,BOUNDARIES,assertJapaneseHolofoilLinkFactsV1,assertJapaneseHolofoilLinkSchemaV1,
  freezeJapaneseHolofoilLinkPlanV1,assertJapaneseHolofoilLinkPlanV1,classifyJapaneseHolofoilLinkStateV1,
  executeJapaneseHolofoilLinksV1,qualifyJapaneseHolofoilLinksV1,QUALIFICATION_PORT,QUALIFICATION_DATABASE}
  from '../../backend/pricing/japanese_existing_review_holofoil_links_v1.mjs';

const fixture = JSON.parse(gunzipSync(fs.readFileSync(new URL('../fixtures/japanese_existing_review_holofoil_150_public_v1.json.gz', import.meta.url))));
const schema = JSON.parse(fs.readFileSync(new URL('../../docs/catalog/japanese_existing_review_holofoil_links_v1/schema525.json', import.meta.url)));
const now = Date.parse(fixture.source.run.finished_at) + 3600000;
const facts = state => assertJapaneseHolofoilLinkFactsV1(state, {now});
const plan = () => freezeJapaneseHolofoilLinkPlanV1({schema,state: structuredClone(fixture),observedAt: new Date(now).toISOString()});

test('all150 existing physical identities have exact original and positive current source proof', () => {
  assert.equal(facts(fixture).positive_current_quotes,150);
  assert.equal(REGISTRY.targets.length,150);
  assert.equal(new Set(REGISTRY.targets.map(t=>t.mapping.id)).size,150);
  assert.ok(BigInt(RAW_ID)<0n);
  assert.ok(Object.values(BOUNDARIES).every(value=>value===0));
  assert.deepEqual(EXPECTED,{printing_mapping_inserts:150,raw_inserts:1});
});
const target = REGISTRY.targets[0];
const find = (s,field,id) => s[field].find(row=>row.id===id);
const product = s => s.source.products.find(p=>p.product_id===target.product_id);
const quote = s => s.source.quotes.find(p=>p.product_id===target.product_id);
const mutations = {
  'missing physical parent': s=>s.parents.pop(),
  'changed physical name': s=>{s.parents[0].name+=' incorrect';},
  'changed finish': s=>{find(s,'printings',target.card_printing_id).finish_key='foil';},
  'provisional printing': s=>{find(s,'printings',target.card_printing_id).is_provisional=true;},
  'second active identity': s=>s.identities.push({...s.identities[0],id:'another-identity'}),
  'hidden active review': s=>s.reviews.push({...s.reviews[0],id:'hidden',public_visibility:'hidden_pending_review'}),
  'changed reviewed claim': s=>{s.reviews[0].evidence.source_claim.product_name+=' other';},
  'missing archived evidence': s=>s.evidence.pop(),
  'inbound identity alias': s=>s.aliases.push({id:'foreign'}),
  'existing parent product link': s=>s.parent_mappings.push({id:'foreign'}),
  'failed current source': s=>{s.source.run.failed_count=1;},
  'partial source counters': s=>{s.source.run.price_row_count=150;},
  'stale source': s=>{s.source.run.finished_at=new Date(now-36*3600000).toISOString();},
  'future source': s=>{s.source.run.finished_at=new Date(now+1).toISOString();},
  'foreign product category': s=>{product(s).category_id=68;},
  'inactive product': s=>{product(s).source_active=false;},
  'changed exact product number': s=>{product(s).extended_data.find(x=>x.name==='Number').value='001/999';},
  'changed product bytes': s=>{product(s).raw_payload.name='other';},
  'foreign quote subtype': s=>{quote(s).subtype_name='Foil';},
  'physical finish substituted for warehouse source label': s=>{quote(s).subtype_name_normalized='holo';},
  'ordinary Normal source label': s=>{quote(s).subtype_name_normalized='normal';},
  'duplicate current quote': s=>s.source.quotes.push({...s.source.quotes[0],id:'duplicate'}),
  'foreign currency': s=>{quote(s).currency='JPY';},
  'zero current quote': s=>{quote(s).market_price=0;},
  'negative current quote': s=>{quote(s).market_price=-1;},
  'null current quote': s=>{quote(s).market_price=null;},
  'quote amount differs from raw field': s=>{quote(s).market_price=Number(quote(s).market_price)+1;},
  'foreign quote generation': s=>{quote(s).last_seen_run_id='different';},
  'changed quote date': s=>{quote(s).observed_on='2026-12-14';},
  'changed quote bytes': s=>{quote(s).raw_payload.marketPrice=999;},
  'missing original quote': s=>s.source.original_quotes.pop(),
  'changed original raw bytes': s=>{s.source.original_quotes[0].raw_payload.marketPrice=999;},
  'missing artifact receipt': s=>{s.source.artifacts=[];},
  'failed current artifact response': s=>{s.source.artifacts.find(a=>a.id===quote(s).source_artifact_id).http_status=403;},
  'foreign current artifact URL': s=>{s.source.artifacts.find(a=>a.id===quote(s).source_artifact_id).request_url='https://example.com/prices';}
};
for (const [name,mutate] of Object.entries(mutations)) test(`rejects ${name}`,()=>{
  const state=structuredClone(fixture); mutate(state); assert.throws(()=>facts(state));
});
test('schema pin refuses indirect triggers, grants and extra columns',()=>{
  assert.doesNotThrow(()=>assertJapaneseHolofoilLinkSchemaV1(schema));
  for(const mutate of [s=>s.tables.raw_imports.triggers.push({name:'side_effect'}),
    s=>{s.tables.raw_imports.security[0].acl+=' altered';},
    s=>s.tables.external_printing_mappings.columns.push({column_name:'new_default'})]) {
    const changed=structuredClone(schema);mutate(changed);assert.throws(()=>assertJapaneseHolofoilLinkSchemaV1(changed));
  }
});
test('frozen plan binds source, exact150 inserts, code and preserved facts',()=>{
  const p=plan();assert.doesNotThrow(()=>assertJapaneseHolofoilLinkPlanV1(p));
  assert.equal(p.mappings.length,150);assert.equal(p.raw.id,RAW_ID);
  assert.equal(classifyJapaneseHolofoilLinkStateV1(p,fixture),'before');
  assert.ok(p.mappings.every(m=>m.synced_at===p.observed_at));
  for(const mutate of [p=>{p.mappings[0].external_id='other';},p=>{p.state_before.source.run.id='other';},
    p=>{p.expected.printing_mapping_inserts=151;},p=>{p.raw.payload.code_fingerprint='other';}]) {
    const changed=structuredClone(p);mutate(changed);assert.throws(()=>assertJapaneseHolofoilLinkPlanV1(changed));
  }
});
test('existing active, inactive, partial and colliding audit states cannot become a new plan',()=>{
  for(const mutate of [s=>s.printing_mappings.push({...target.mapping,active:true}),
    s=>s.printing_mappings.push({...target.mapping,active:false}),s=>s.raw.push({id:RAW_ID})]) {
    const state=structuredClone(fixture);mutate(state);
    assert.throws(()=>freezeJapaneseHolofoilLinkPlanV1({schema,state,observedAt:new Date(now).toISOString()}));
  }
});
test('only a complete unchanged durable result counts as applied; repeats can write zero rows',()=>{
  const p=plan(),state=structuredClone(fixture);
  state.printing_mappings=structuredClone(p.mappings);state.raw=[{...structuredClone(p.raw),ingested_at:p.observed_at}];
  assert.equal(classifyJapaneseHolofoilLinkStateV1(p,state),'exact');
  for(const mutate of [s=>s.printing_mappings.pop(),s=>{s.printing_mappings[0].active=false;},s=>s.raw.pop(),
    s=>{s.raw[0].payload.source_fingerprint='other';}]) {
    const changed=structuredClone(state);mutate(changed);assert.throws(()=>classifyJapaneseHolofoilLinkStateV1(p,changed));
  }
});
test('production writer stays closed and local writer rejects other routes before any SQL',async()=>{
  await assert.rejects(executeJapaneseHolofoilLinksV1(),/production_execution_unqualified/);
  for(const connectionParameters of [
    {host:'db.ycdxbpibncqcchqiihfz.supabase.co',port:60443,database:QUALIFICATION_DATABASE,user:'postgres'},
    {host:'127.0.0.1',port:5432,database:QUALIFICATION_DATABASE,user:'postgres'},
    {host:'127.0.0.1',port:QUALIFICATION_PORT,database:'postgres',user:'postgres'}]) {
    let calls=0;
    await assert.rejects(qualifyJapaneseHolofoilLinksV1({client:{connectionParameters,query:()=>{calls++;throw Error('SQL must not run');}},plan:plan(),mode:'apply'}));
    assert.equal(calls,0);
  }
});
test('daily quote changes do not mutate the immutable physical registry',()=>{
  const state=structuredClone(fixture),before=REGISTRY.fingerprint;
  const q=quote(state);q.market_price=Number(q.market_price)+1;q.raw_payload.marketPrice=q.market_price;q.payload_hash=hash(q.raw_payload);
  assert.doesNotThrow(()=>facts(state));
  const p=freezeJapaneseHolofoilLinkPlanV1({schema,state,observedAt:new Date(now).toISOString()});
  assert.notEqual(p.fingerprint,plan().fingerprint);assert.equal(REGISTRY.fingerprint,before);
});
test('operator CLI refuses write modes and disabled TLS before opening credentials',()=>{
  const cli=fileURLToPath(new URL('../../scripts/audits/japanese_existing_review_holofoil_links_v1.mjs',import.meta.url));
  const write=spawnSync(process.execPath,['--',cli,'--mode','apply'],{encoding:'utf8'});
  assert.notEqual(write.status,0);assert.match(write.stderr,/Only read-only/);
  const tls=spawnSync(process.execPath,['--',cli,'--mode','prepare','--env-file','must-not-be-opened','--output','nonexistent-tls-test-receipt'],
    {encoding:'utf8',env:{...process.env,NODE_TLS_REJECT_UNAUTHORIZED:'0'}});
  assert.notEqual(tls.status,0);assert.match(tls.stderr,/Verified TLS required/);
});

test('Holofoil source labels stay distinct from the existing physical Holo finish',()=>{
  assert.ok(REGISTRY.targets.every(t=>t.finish_key==='holo'&&t.source_subtype==='Holofoil'&&t.source_subtype_normalized==='holofoil'));
  assert.ok(fixture.source.quotes.every(q=>q.subtype_name==='Holofoil'&&q.subtype_name_normalized==='holofoil'));
  const physical=structuredClone(fixture);find(physical,'printings',target.card_printing_id).finish_key='holofoil';assert.throws(()=>facts(physical));
});

test('the150 scope and audit identity cannot reuse the333 or older programme scope',async()=>{
  const normal=await import('../../backend/pricing/japanese_existing_review_price_links_v5.mjs');
  assert.notEqual(RAW_ID,normal.RAW_ID);assert.notEqual(QUALIFICATION_PORT,normal.QUALIFICATION_PORT);assert.notEqual(QUALIFICATION_DATABASE,normal.QUALIFICATION_DATABASE);
  const older=['v1','v2'].map(v=>JSON.parse(fs.readFileSync(new URL('../../docs/catalog/japanese_reviewed_price_links_'+v+'/index.json',import.meta.url))));
  for(const registry of [normal.REGISTRY,...older]){
    const products=new Set(registry.targets.map(t=>t.product_id)),parents=new Set(registry.targets.map(t=>t.card_print_id??t.parent_id)),children=new Set(registry.targets.map(t=>t.card_printing_id??t.printing_id));
    assert.ok(REGISTRY.targets.every(t=>!products.has(t.product_id)&&!parents.has(t.card_print_id)&&!children.has(t.card_printing_id)));
  }
});

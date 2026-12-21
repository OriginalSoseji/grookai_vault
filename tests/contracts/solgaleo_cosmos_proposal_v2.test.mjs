import test from 'node:test';import assert from 'node:assert/strict';import {spawnSync} from 'node:child_process';import {fileURLToPath} from 'node:url';
import {printingManifestHash as hash} from '../../backend/catalog/printing_completeness_gate_v1.mjs';
import {VERSION,REGISTRY_SHA256,PLAN_SHA256,readRegistry,buildPlan,classify,executeProduction} from '../../backend/catalog/solgaleo_cosmos_proposal_v2.mjs';
const registry=readRegistry(),plan=buildPlan();
test('exact source-admitted one-card proposal has exactly three rows and no provider links',()=>{assert.equal(hash(registry),REGISTRY_SHA256);assert.equal(hash(plan),PLAN_SHA256);assert.deepEqual(plan.effects,{raw_imports:1,card_printings:1,card_printing_truth_reviews:1});assert.equal(plan.children.length,1);assert.equal(plan.reviews.length,1);assert.deepEqual(plan.links,[]);assert.equal(plan.children[0].id,'44d2098c-7df3-5305-a50b-adfdb646ef89');assert.equal(plan.children[0].finish_key,'cosmos');});
test('explicit timestamps and negative bigint evidence ID are stable data',()=>{assert.match(plan.audit.id,/^-\d+$/);assert.equal(typeof plan.audit.id,'string');for(const row of [plan.audit,plan.children[0],plan.reviews[0]])assert.ok(JSON.stringify(row));assert.equal(plan.audit.ingested_at,registry.evidence_time);assert.equal(plan.children[0].created_at,registry.evidence_time);assert.equal(plan.reviews[0].reviewed_at,registry.evidence_time);});
test('new child carries no copied image and review admits only Cosmos',()=>{for(const key of ['image_source','image_path','image_url','image_alt_url','image_status','image_note'])assert.equal(plan.children[0][key],null);assert.deepEqual(plan.reviews[0].expected_finish_keys,['cosmos']);assert.equal(plan.reviews[0].evidence.family_completeness,'not_assessed');assert.equal(plan.reviews[0].evidence.provider_mapping_authorized,false);assert.equal(plan.reviews[0].evidence.price_authorized,false);});
test('review algorithm cannot encode a founder decision or renew a quote',()=>{assert.equal(plan.reviews[0].reviewed_by,VERSION);assert.equal(plan.audit.payload.owner_decision_encoded,false);assert.equal(plan.boundaries.owner_approval_encoded,false);assert.equal(plan.production_execution_enabled,false);assert.equal(Object.hasOwn(plan,'market_price'),false);});
test('production invocation is refused before touching any client',async()=>{let queries=0;await assert.rejects(executeProduction({approved:true,client:{query(){queries++;}}}),/execution_authority_not_admitted/);assert.equal(queries,0);});
for(const [name,change]of[
 ['parent',r=>r.parent.id='00000000-0000-4000-a000-000000000001'],
 ['physical number',r=>r.parent.number_plain='143'],
 ['stamp',r=>r.parent.variant_key='play_pokemon_stamp'],
 ['identity key',r=>r.identity.key_hash='0'.repeat(64)],
 ['finish',r=>r.new_child.finish_key='reverse'],
 ['child ID',r=>r.new_child.id=r.retained_reverse.id],
 ['public ID',r=>r.new_child.printing_gv_id=r.parent.gv_id+'-RH'],
 ['second card',r=>r.other_parent=r.parent],
 ['source family count',r=>r.source_fact.source_count=1],
 ['source proof',r=>r.source_fact.sha256='1'.repeat(64)],
 ['provider front',r=>r.provider_identity.front_sha256='2'.repeat(64)],
 ['legacy Reverse cleanup',r=>r.retained_reverse.adjudication='delete'],
 ['price authority',r=>r.boundaries.price_writes=1],
 ['provider mapping',r=>r.boundaries.provider_mapping_writes=1],
 ['parent update',r=>r.boundaries.parent_writes=1],
 ['existing row update',r=>r.boundaries.existing_row_updates=1],
 ['image write',r=>r.boundaries.image_writes=1],
 ['whole-set claim',r=>r.boundaries.whole_set_completion=true],
 ['owner approval',r=>r.boundaries.owner_approval_encoded=true],
 ['production execution',r=>r.boundaries.production_execution_enabled=true],
 ['timestamp renewal',r=>r.evidence_time='2099-01-01T00:00:00.000Z']
])test('rejects registry expansion or drift: '+name,()=>{const r=structuredClone(registry);change(r);assert.throws(()=>buildPlan(r),/unrecognized_one_card_registry/);});
for(const [name,change]of[
 ['second child',p=>p.children.push(p.children[0])],
 ['image mutation',p=>p.children[0].image_url='https://example.invalid/image.jpg'],
 ['false reviewer',p=>p.reviews[0].reviewed_by='founder'],
 ['unexpected mapping',p=>p.links.push({external_id:'277676'})],
 ['extra SQL property',p=>p.sql='delete from public.card_printings'],
 ['enabled execution',p=>p.production_execution_enabled=true]
])test('rejects changed compiled proposal before frame inspection: '+name,()=>{const p=structuredClone(plan);change(p);assert.throws(()=>classify({},p),/proposal_changed/);});
test('fresh process reproduces the same proposal and identifiers',()=>{const url=new URL('../../backend/catalog/solgaleo_cosmos_proposal_v2.mjs',import.meta.url).href;const code=`import {PLAN_SHA256} from ${JSON.stringify(url)};process.stdout.write(PLAN_SHA256);`;const r=spawnSync(process.execPath,['--input-type=module','-e',code],{windowsHide:true,encoding:'utf8',timeout:10000});assert.equal(r.status,0);assert.equal(r.stdout,PLAN_SHA256);});

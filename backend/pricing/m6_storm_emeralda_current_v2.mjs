// Pure, bounded proposal. No connection setup, database writes or publication.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {printingCandidateId, printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';

export const VERSION = 'M6_STORM_EMERALDA_SINGLE_PRINTINGS_NEW_SOURCE_CANDIDATE_V1';
export const REGISTRY_SHA256 = '0ebb90ddac0cbaeded5443ee2c50082cabad7b19856cf4a4b7089865bd18d246';
// Timestamp of the retained identity evidence, fixed across process restarts.
const evidenceTime = '2026-12-16T07:29:47.280Z';
export const readRegistry = () => JSON.parse(readFileSync(
  new URL('../../docs/catalog/m6_storm_emeralda_current_v2/registry.json',import.meta.url), 'utf8'));
const uuid = h => [h.slice(0,8),h.slice(8,12),'5'+h.slice(13,16),'a'+h.slice(17,20),h.slice(20,32)].join('-');
function unique(rows, field) {
  assert.equal(new Set(rows.map(r => r[field])).size, rows.length, 'duplicate '+field);
}

function validateRegistry(r) {
  assert.equal(r.version, VERSION);
  assert.deepEqual([r.release,r.category,r.group], ['M6',85,24791]);
  assert.deepEqual(r.non_singles.map(x => x.product_id), [709110,709111,709327,709328,709329]);
  const cards = r.singles;
  assert.equal(cards.length,113);
  for (const key of ['parent_id','parent_gv','identity_id','identity_hash','printing_id','printing_gv',
    'quote_id','tcgdex_id','printed_number']) unique(cards,key);
  unique(cards.concat(r.non_singles),'product_id');
  const existing = cards.filter(x => x.existing_review_id);
  assert.equal(existing.length,44);
  unique(existing,'existing_review_id');
  assert.equal(cards.filter(x => x.finish === 'normal').length,60);
  for (const [i,x] of cards.entries()) {
    const n = i+1, pad = String(n).padStart(3,'0');
    assert.equal(x.number,n);
    assert.equal(x.printed_number,pad+'/076');
    assert.equal(x.tcgdex_id,'M6-'+pad);
    const pair = n >= 71 && n <= 76;
    assert.equal(x.side,pair ? (n%2 ? 'left' : 'right') : null);
    if (pair) assert.equal(x.official_id,50409+Math.floor((n-71)/2));
    assert.ok(['normal','holo'].includes(x.finish));
    assert.equal(x.subtype,x.finish === 'normal' ? 'Normal' : 'Holofoil');
    assert.equal(x.printing_gv,x.parent_gv+(x.finish === 'normal' ? '-STD' : '-HOLO'));
    assert.equal(x.printing_id,printingCandidateId({card_print_id:x.parent_id,finish_key:x.finish}));
    assert.ok(x.title_ja && x.variant_id && Number.isFinite(x.market_usd) && x.market_usd>0);
    for (const h of [x.official_sha256,x.tcgdex_sha256,x.quote_hash,x.product_hash,x.identity_hash]) {
      assert.match(h,/^[0-9a-f]{64}$/);
    }
  }
  assert.equal(hash(r),REGISTRY_SHA256,'unrecognized registry');
}

export function buildM6Plan(registry = readRegistry()) {
  validateRegistry(registry);
  const {singles,...scope} = structuredClone(registry);
  const id = -BigInt('0x'+hash({version:VERSION,registry:REGISTRY_SHA256}).slice(0,15));
  const rawId = String(id), ref = 'raw_imports:'+rawId+'|master-index:'+REGISTRY_SHA256;
  const children = [], reviews = [], links = [];
  for (const x of singles) {
    const child = x.printing_id;
    const review = x.existing_review_id ?? uuid(hash({version:VERSION,review:child}));
    if (!x.existing_review_id) {
      children.push({
        id:child,card_print_id:x.parent_id,finish_key:x.finish,created_at:evidenceTime,
        is_provisional:false,provenance_source:VERSION,provenance_ref:ref,created_by:VERSION,
        printing_gv_id:x.printing_gv,image_source:null,image_path:null,image_url:null,
        image_alt_url:null,image_status:null,image_note:null
      });
      reviews.push({
        id:review,card_printing_id:child,review_status:'verified',public_visibility:'visible',
        active:true,reason:'Exact Japanese title, printed position and identity with a TCGdex variant for this finish.',
        confidence:'high',evidence_sources_checked:['active_card_print_identity','official_jp_card_detail','tcgdex_ja_card_detail'],
        evidence_sources_for_finish:['tcgdex_ja_card_detail'],expected_finish_keys:[x.finish],
        evidence:{card_print_id:x.parent_id,finish_key:x.finish,identity_id:x.identity_id,
          identity_hash:x.identity_hash,printed_number:x.printed_number,side:x.side,title_ja:x.title_ja,
          official_id:x.official_id,official_sha256:x.official_sha256,tcgdex_id:x.tcgdex_id,
          variant_id:x.variant_id,tcgdex_sha256:x.tcgdex_sha256,raw_import_id:rawId,
          master_sha256:REGISTRY_SHA256,image_verified:false,family_completeness:'not_assessed',
          expected_finish_keys_scope:'reviewed_printing_only'},
        source_report_path:ref,reviewed_by:VERSION,reviewed_at:evidenceTime,
        created_at:evidenceTime,updated_at:evidenceTime
      });
    }
    links.push({
      id:uuid(hash({version:VERSION,child,product:x.product_id})),card_printing_id:child,
      source:'tcgplayer',external_id:String(x.product_id),active:true,synced_at:evidenceTime,
      meta:{source_category_id:scope.category,source_group_id:scope.group,source_subtype:x.subtype,
        source_product_name:x.product_name,review_id:review,raw_import_id:rawId,
        source_quote_id:x.quote_id,source_run_id:scope.source_id,registry_sha256:REGISTRY_SHA256}
    });
  }
  unique(links,'id');
  unique(links.map(x=>x.meta),'review_id');
  const audit = {id:rawId,source:VERSION,status:'processed',ingested_at:evidenceTime,processed_at:evidenceTime,
    notes:'M6 single printing evidence only. No family completeness or price publication.',
    payload:{scope,singles,registry_sha256:REGISTRY_SHA256,children_sha256:hash(children),
      reviews_sha256:hash(reviews),links_sha256:hash(links)}};
  return {audit,children,reviews,links};
}

// Digests of complete row multisets at the reviewed starting point. Preserve duplicates.
const baseline = Object.freeze({
  "generation": "5f953298b88238b8a2996e972e525fbd553c08f629b13f12283d3eb06e717e6d",
  "sets": "8a87bcb309db4e79383e90d8287e902ab85d3e9ab8b534e264fab84c5045414b",
  "peers": "f153b72374c007feb5ee36e32fcac5c4b30c6603594881976ea129d46e656e1b",
  "identities": "1cabd2b0992f2369163d82186f2b66d292c1efbf2312748e7af9078ebd9cab3f",
  "evidence": "fc34a896d2084714b379a8c39d1bd7b48b2e3a5128cf54c8039e622ba9d91a3b",
  "aliases": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "children": "3495db6b35025ee576a8b8f7aa07c91a0d0623bc83d6c015d877036c76fc5de8",
  "reviews": "ccb2d48c2d55b6a6c8b31547eea15d8a2b1d555754d9d8eb099c9e2399952c20",
  "parent_mappings": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "printing_mappings": "4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945",
  "groups": "21e16debae86a005e3007eb10ab8396c0c197ddc3aa06210808aecce9bfa330d",
  "artifacts": "4b888450276e54af3c5a11e010bc2c3cec289694bbbffd16d46c1026c8b19a40",
  "products": "974aef4c4a5bc8b944142022ecb01b56aaed36124947cacb439a69ed77c673f7",
  "quotes": "ec1debbc886ff7c3d4f35345a3dfb155660f87b34743f0643ff21568a906bc94",
  "visible": "f9b1ba065bbf50d04b730c9034272bd217c89133592157735fc5cefcc7352e13",
  "views": "8942c17efde6f55e2e653f51f1a0c7e86a83b0f9c7097165ec7645f7f2e30307"
});
const digest = arr => hash(arr.map(row=>hash(row)).sort());
export const PLAN_SHA256 = '534f5bd5fe5d08c5bacf6b02e5320030b4345d67e0a3864d20c729270f78a149';
const timestamps = new Set(['created_at','updated_at','synced_at','reviewed_at','ingested_at','processed_at']);
function normalized(row) {
  const copy = {...row};
  for (const key of Object.keys(copy)) {
    if (!timestamps.has(key)) continue;
    // Never truncate nonzero PostgreSQL microseconds, or coerce embedded evidence.
    assert.equal(typeof copy[key],'string','invalid timestamp type in '+key);
    const utc = copy[key].replace(/\+00:00$/,'Z');
    copy[key] = utc.replace(/\.(\d{1,6})Z$/,(_,digits) =>
      '.' + digits.replace(/0+$/,'').padEnd(3,'0') + 'Z');
  }
  return copy;
}

// Recovery checks every proposed effect and the original physical rows. A later
// source generation cannot authorize a new execution of the frozen plan.
export function inspectM6Effects(frame, plan = buildM6Plan()) {
  assert.equal(hash(plan),PLAN_SHA256,'different M6 plan');
  const proposed = {
    children:plan.children, reviews:plan.reviews, printing_mappings:plan.links, audits:[plan.audit]
  };
  let matched = 0;
  for (const [key,expected] of Object.entries(proposed)) {
    const ids = new Set(expected.map(x=>x.id));
    const retained = frame[key].filter(x=>!ids.has(x.id));
    assert.equal(digest(retained),baseline[key] ?? digest([]),'foreign or changed '+key);
    const added = frame[key].filter(x=>ids.has(x.id));
    if (added.length === 0) continue;
    assert.equal(digest(added.map(normalized)),digest(expected),'inexact '+key);
    matched++;
  }
  assert.ok(matched === 0 || matched === 4,'partial M6 state');
  return matched === 0 ? 'before' : 'exact';
}

export function classifyM6Frame(frame, now, plan = buildM6Plan()) {
  assert.ok(now instanceof Date && Number.isFinite(now.getTime()),'clock required');
  const age = now.getTime() - Date.parse(frame.generation[0]?.finished_at);
  assert.ok(age >= 0 && age < 36*60*60*1000,'source time outside 36-hour window');
  assert.ok(frame.artifacts.every(x=>x.http_status === 200),'unsuccessful artifact request');
  for (const [key,expected] of Object.entries(baseline)) {
    if (['children','reviews','printing_mappings'].includes(key)) continue;
    assert.equal(digest(frame[key]),expected,'M6 baseline changed in '+key);
  }
  return inspectM6Effects(frame,plan);
}

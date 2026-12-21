import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";

const files = new Map(["marketPricingReadModelV1", "enrichPublicSetCardsWithMarketPricingV1"].map(
  (name) => [name, stripTypeScriptTypes(readFileSync(new URL("./" + name + ".ts", import.meta.url), "utf8"))],
));
const hooks = registerHooks({
  resolve(id, ctx, next) {
    const key = id.startsWith("@/lib/pricing/") ? id.slice(14) : id;
    return files.has(key) ? { url: "fixture:" + key, shortCircuit: true } : next(id, ctx);
  },
  load(id, ctx, next) {
    return id.startsWith("fixture:") ? { source: files.get(id.slice(8)), format: "module", shortCircuit: true } : next(id, ctx);
  },
});
const { enrichPublicSetCardsWithMarketPricingV1: enrich } = await import("enrichPublicSetCardsWithMarketPricingV1");
hooks.deregister();
const base = {
  pricing_scope: "card_printing", card_print_id: "a", card_printing_id: "child-a",
  gv_id: "GV-A", printing_gv_id: "GV-A-HOLO", finish_key: "holo", currency: "USD",
  status: "available", source_name: "tcgplayer", source_label: "TCGPlayer Market",
  observed_at: "2026-10-01T00:00:00Z", published_at: "2026-10-02T00:00:00Z",
  freshness: "stale", market_close: 4.25, provenance_id: "fixture-only",
};
const other = { ...base, card_printing_id: "child-b", printing_gv_id: "GV-A-STD", finish_key: "normal", market_close: 2 };
const card = { id: "a", gv_id: "GV-A", name: "Fixture", printings: [
  { id: "child-a", printing_gv_id: "GV-A-HOLO", finish_key: "holo", owned_count: 3, pricing: { market_close: 999 } },
  { id: "child-b", printing_gv_id: "GV-A-STD", finish_key: "normal" },
] };
async function project(patch,extra=[]) {
  const previous = structuredClone(card);
  const [out] = await enrich({rpc:async (_, args) => {
    assert.deepEqual(args, {p_card_print_ids:null,p_card_printing_ids:["child-a","child-b"]});
    return {data:[other,{...base,...patch},...extra]};
  }}, [card]);
  assert.deepEqual(card,previous);
  assert.equal(out.printings[0].owned_count,3);
  assert.equal(out.printings[1].pricing.market_close,2);
  return out.printings[0].pricing;
}
test("a contradictory exact quote never appears under another card or finish",async()=>{
  for(const bad of [{card_print_id:"b"},{gv_id:"GV-B"},{printing_gv_id:"GV-B-HOLO"},{finish_key:"reverse"},{finish_key:7}]) {
    assert.equal(await project(bad),undefined);
  }
  // Previously enriched inputs must not supply a fallback for duplicate IDs.
  assert.equal(await project({},[{ ...base, market_close: 1 }]),undefined);
  assert.equal(await project({market_close:1},[base]),undefined);
});
test("optional fields, timestamps, exact identity and retained quote survive",async()=>{
  for(const good of [{},{gv_id:null,printing_gv_id:null,finish_key:null},{card_print_id:" A ",finish_key:" holo "}]) {
    const p=await project(good);
    assert.equal(p.pricing_scope,"card_printing");
    assert.equal(p.market_close,4.25);
    assert.equal(p.observed_at,base.observed_at);
    assert.equal(p.published_at,base.published_at);
    assert.equal(p.provenance_id,base.provenance_id);
    assert.equal(p.is_from_price,false);
  }
});

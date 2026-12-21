import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

const source = readFileSync(new URL("./marketPricingReadModelV1.ts", import.meta.url), "utf8");
const code = Buffer.from(stripTypeScriptTypes(source)).toString("base64");
const { getMarketPricingReadModelV1: read } = await import("data:text/javascript;base64," + code);

const child = {
  pricing_scope: "card_printing", card_print_id: "parent", card_printing_id: "child",
  status: "available", source_name: "tcgplayer", currency: "USD", market_close: 12.25,
  source_label: "TCGPlayer Market", observed_at: "2025-11-28T01:00:00Z",
  published_at: "2026-12-16T05:31:00Z", freshness: "stale", provenance_id: "retained",
  is_from_price: false, eligible_printing_count: 1,
};
const parent = { ...child, pricing_scope: "parent" };
const options = { cardPrintIds: ["parent"], cardPrintingIds: ["child", "other"], throwOnError: true };
const query = (data) => read({ rpc: async () => ({ data }) }, options);

test("malformed sibling cannot drop exact prices or change freshness", async () => {
  for (const freshness of ["stale", "fresh"]) {
    const good = { ...child, freshness };
    const [baseline] = await query([good]);
    assert.equal(baseline.market_close, 12.25);
    assert.equal(baseline.freshness, freshness);
    assert.equal(baseline.observed_at, child.observed_at);
    assert.equal(baseline.published_at, child.published_at);
    assert.equal(baseline.provenance_id, "retained");
    for (const key of ["card_print_id", "card_printing_id", "observed_at", "published_at", "source_label", "provenance_id"]) {
      for (const bad of [7, {}, ["invalid"]]) {
        const broken = { ...good, card_printing_id: "other", [key]: bad };
        assert.deepEqual(await query([broken, good]), [baseline]);
        assert.deepEqual(await query([good, broken]), [baseline]);
      }
    }
  }
});

test("a conflicting requested identity is isolated to its own scope", async () => {
  const neighbor = { ...child, card_printing_id: "other" };
  const [p, c, n] = await query([parent, child, neighbor]);
  assert.equal(p.pricing_scope, "parent");
  assert.equal(p.card_printing_id, c.card_printing_id);
  assert.equal(n.card_printing_id, "other");
  for (const bad of [{ provenance_id: 7 }, { market_close: 0 }, { source_label: null }, { market_close: 99 }]) {
    const duplicate = { ...child, card_printing_id: " child ", ...bad };
    assert.deepEqual(await query([parent, duplicate, child, neighbor]), [p, n]);
    assert.deepEqual(await query([parent, child, duplicate, neighbor]), [p, n]);
    assert.deepEqual(await query([parent, { ...parent, ...bad }, child, neighbor]), [c, n]);
  }
});

test("bad envelope and unrequested IDs stay out, transport errors propagate", async () => {
  assert.deepEqual(await query([null, [], 7, { ...child, card_printing_id: "unknown" }]), []);
  assert.deepEqual(await query({}), []);
  const error = new Error("offline");
  await assert.rejects(read({ rpc: async () => ({ error }) }, options), (ex) => ex === error);
  await assert.rejects(read({ rpc: async () => { throw error; } }, options), (ex) => ex === error);
});

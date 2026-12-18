import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";
import { addCardReturnPath, buildCardHref, getCardReturnContext } from "../../src/lib/navigation/cardDetailNavigation.ts";

const read = path => readFileSync(new URL("../../src/" + path, import.meta.url), "utf8");
const rail = read("components/pricing/CardPagePricingRail.tsx");
const selectors = rail.slice(rail.indexOf("function selectPricingRecord("), rail.indexOf("export default function CardPagePricingRail("));
const source = stripTypeScriptTypes(selectors) + "\nexport {selectPricingRecord, selectMarketIntelligenceRecord};";
const {selectPricingRecord, selectMarketIntelligenceRecord} =
  await import("data:text/javascript;base64," + Buffer.from(source).toString("base64"));

test("View card carries the actual copy's printing on both routes and a private return path only for its owner", () => {
  const owner = read("app/vault/gvvi/[gvvi_id]/page.tsx");
  const shared = read("app/gvvi/[gvvi_id]/page.tsx");
  for (const page of [owner, shared]) {
    const link = page.split("View card")[0].split("<Link").at(-1);
    assert.match(link, /buildCardHref\(detail\.gvId,\s*undefined,\s*detail\.cardPrintingId\)/);
    assert.equal(link.includes("managementPath"), page === owner);
    assert.doesNotMatch(link, /marketReference/);
  }
  const management = "/vault/gvvi/copy?from=%2Fvault%3Fpage%3D2";
  const href = buildCardHref("gv-1", "one,two", "rev-2");
  const url = new URL(addCardReturnPath(href, management), "https://fixture.invalid");
  assert.equal(url.searchParams.get("printing"), "rev-2");
  assert.equal(url.searchParams.get("cards"), "one,two");
  assert.equal(getCardReturnContext(url.searchParams.get("from")).href, management);
  assert.equal(buildCardHref("gv-1", undefined, null), "/card/gv-1");
});

const child = {pricing_scope:"card_printing",card_printing_id:"rev-2",printing_gv_id:"reverse",market_close:17.50};
const sibling = {...child,card_printing_id:"normal-1",printing_gv_id:"normal",market_close:8.25};
const parent = {pricing_scope:"parent",market_close:8.25,is_from_price:true};
const selection = {selectedCardPrintingId:"rev-2",selectedPrintingGvId:"reverse",fallbackPricing:parent};
test("an exact price cannot inherit the parent minimum or a sibling quote", () => {
  assert.equal(selectPricingRecord({...selection,records:[parent,sibling,child]}), child);
  assert.equal(selectPricingRecord({...selection,records:[parent,sibling]}), null);
  assert.equal(selectPricingRecord({...selection,records:[]}), null);
  assert.equal(selectPricingRecord({...selection,records:[{...child,is_from_price:true}]}), null);
  assert.equal(selectPricingRecord({records:[child,parent]}), parent);
  assert.equal(selectPricingRecord({records:[child]}), null);
});
test("unconfirmed, contradictory and duplicate child observations cannot supply exact pricing or asking prices", () => {
  for (const select of [selectPricingRecord,selectMarketIntelligenceRecord]) {
    assert.equal(select({...selection,records:[sibling,child]}), child);
    for (const records of [[sibling],[child,child],[{...child,printing_gv_id:"normal"}],[{...child,card_printing_id:"normal-1"}]]) {
      assert.equal(select({...selection,records}), null);
    }
  }
  assert.equal(selectMarketIntelligenceRecord({records:[child]}), null);
});

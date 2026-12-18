import test from "node:test";
import assert from "node:assert/strict";
import { combineSealedPreview, mixedImportCounts } from "../../apps/web/src/lib/import/collectionPreviewV3.ts";
import { parseCsv } from "../../supabase/functions/vault-import-collection-v2/source.ts";
import { resolveSealedTargets } from "../../supabase/functions/vault-import-collection-v2/sealed_targets.ts";

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const name = "Example Booster Box";
const variant = {
  variantId:id(1), familyId:id(2), name, game:"pokemon", packageForm:"booster_box",
  language:"en", region:null, edition:null, wave:null, identityFingerprint:"a".repeat(64),
  releaseId:id(3), releaseState:"frozen", memberMappingId:id(4), mappingId:id(4),
  mappingVariantId:id(1), mappingStatus:"exact_reviewed", reviewDecision:"confirmed_sealed",
  promotionAuthorized:true, sourceName:name, sourceSet:"Example",
};
const catalog = {releases:[{game:"pokemon", releaseId:id(3), state:"frozen", expectedMembers:1}], variants:[variant]};
function preview(primary, alias, enabled=true, cardCount=2) {
  const cell = text => '"' + String(text).replaceAll('"', '""') + '"';
  const csv = [
    ["Category","Set","Product Name","Card Number","Quantity","Qty","Grade","Variance","Average Cost Paid"],
    ["Pokemon","Example",name,"",primary,alias,"Ungraded","Normal","1.2345"],
    ["Pokemon","Example","Example Card","42",cardCount,"","Ungraded","Normal",""],
  ].map(row=>row.map(cell).join(",")).join("\r\n");
  const source = parseCsv(csv);
  const cards = {sourceRows:2, rows:source.map((row,index)=>({
    source:row, sourceRecords:[row], sourceIndices:[index], reason:null, quantity:index ? cardCount : null,
    selection:index ? {sourceIndices:[1],cardId:id(9),cardPrintingId:null,gvId:"EXAMPLE"} : null,
  }))};
  const before = JSON.stringify(cards);
  const view = combineSealedPreview(cards,csv,catalog,enabled,"USD");
  assert.equal(JSON.stringify(cards), before);
  assert.deepEqual(view.rows[1], cards.rows[1]);
  return {csv,view};
}

function check(primary,alias,expected) {
  const {csv,view} = preview(primary,alias);
  assert.equal(view.readyRows,2);
  const [target] = resolveSealedTargets(csv,catalog,[view.rows[0].sealedSelection],"USD");
  assert.equal(target.desiredQuantity,expected);
  assert.equal(target.acquisitionCost,1.2345);
  assert.equal(view.rows[0].quantity,target.desiredQuantity);
  assert.deepEqual(mixedImportCounts(view),{cards:2,sealed:expected});
  assert.equal(view.readyCopies,expected+2);
}
test("blank Quantity uses nonempty Qty in preview and save",()=>check("","7",7));
test("whitespace does not hide a grouped quantity",()=>check("  ","1,005",1005));
test("mixed limit counts actual sealed quantity",()=>{
  assert.throws(()=>preview("","49999"),/invalid_import_quantity/);
});
test("mixed limit includes the exact boundary",()=>check("","49998",49998));
test("primary and equivalent quantities still agree",()=>{
  check("2","",2);
  check("12","12",12);
  check("","",1);
});
test("conflicting and malformed quantities stay out of selection",()=>{
  for (const [a,b] of [["2","3"],["","1,2"],["","0"],["","8.1"]]) {
    const {view} = preview(a,b);
    assert.equal(view.rows[0].sealedSelection,null);
    assert.equal(view.readyCopies,2);
    assert.equal(view.reviewRows,1);
    assert.ok(view.rows[0].reason);
  }
});
test("disabled sealed import never adds a ready copy",()=>{
  const {view} = preview("","5",false);
  assert.equal(view.readyCopies,2);
  assert.equal(view.rows[0].sealedSelection,null);
  assert.equal(view.reviewRows,1);
});

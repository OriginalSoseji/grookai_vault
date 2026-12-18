import assert from "node:assert/strict";
import test from "node:test";
import { matchesSavedOffer } from "../../src/lib/vendorPricing/savedOffer.ts";

const offer = {instanceId:"copy-1",selection:"default",revision:3,amountMinor:1150};
const copy = {instance_id:"copy-1",mode:"default",revision:3,resolved_minor:1150,state:"ready"};
test("a Square receipt cannot follow a new price, another sale or an unchanged-price hold", () => {
  assert.ok(matchesSavedOffer(copy,offer));
  assert.ok(!matchesSavedOffer(null,offer));
  for (const change of [{instance_id:"other"},{revision:4},{resolved_minor:1900},{mode:"manual"},
    ...["held","waiting","paused","stale","fixed"].map(state => ({state}))]) {
    assert.equal(matchesSavedOffer({...copy,...change},offer), false);
  }
});
test("manual and preset receipts belong to the exact saved strategy", () => {
  const manual = {...offer,selection:"manual"};
  assert.equal(matchesSavedOffer({...copy,mode:"manual",state:"fixed"},manual), true);
  assert.equal(matchesSavedOffer({...copy,mode:"manual",state:"held"},manual), false);
  const preset = {...offer,selection:"rule-1"};
  assert.equal(matchesSavedOffer({...copy,mode:"preset",rule_id:"rule-1"},preset), true);
  assert.equal(matchesSavedOffer({...copy,mode:"preset",rule_id:"rule-2"},preset), false);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import vm from "node:vm";

const ts = createRequire(import.meta.url)("typescript");
const source = readFileSync(new URL("../../src/lib/vault/addReviewedCardToVault.ts", import.meta.url), "utf8");
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const id = "aec00000-aab0-4000-8000-000000000001";

function scenario() {
  const formData = new FormData();
  const fields = {request_id:id, card_printing_id:"reverse", quantity:"2", condition:"NM", reviewed:"on",
    total_paid:"1.01", acquired_on:"2026-01-01", acquired_at:"2026-01-01T00:00:00.000Z", acquired_utc_offset_minutes:"0"};
  for (const [key,value] of Object.entries(fields)) formData.set(key,value);
  let batch;
  const calls = [];
  const rows = ["b","a"].map(key => ({id:key,gv_vi_id:"gv-"+key,card_print_id:"parent",card_printing_id:"reverse"}));
  const admin = {
    rpc: async (name, {p_action:action,p_payload:payload,p_actor_user_id:owner}) => {
      assert.equal(name, "vault_intake_request_v1");
      assert.equal(owner, "owner");
      calls.push(action);
      const reply = result => ({data:{version:1,ok:true,operation_id:"op",result}});
      if (action === "batch.get") return batch ? reply(batch) :
        {data:{version:1,operation_id:"op",ok:false,error:{code:"not_found"}}};
      if (action === "batch.save") {
        batch = {...payload, revision:1};
        return reply(batch);
      }
      assert.equal(action, "batch.commit");
      batch.state = "saved";
      return reply({batch,saved_items:[{item_id:id,instance_ids:["a","b"]}]});
    },
    from(table) {
      assert.equal(table,"vault_item_instances");
      return {
        select(){return this;},
        eq(field,value){assert.equal(field,"user_id");assert.equal(value,"owner");return this;},
        async in(){return {data:rows};},
      };
    },
  };
  const dependencies = {
    "server-only": {},
    "./collectorAcquisitionDate": {isCollectorAcquisition:()=>true},
    "./collectorMoney": {parseCollectorMoney:()=>101,splitCollectorCost:()=>[51,50]},
    "@/lib/cards/jungleEditionResolution": {getJungleEditionResolution:async()=>null, assertJungleEditionSelection:()=>{}},
    "@/lib/vault/assertAuthenticatedVaultUser": {assertAuthenticatedVaultUser:async()=>{}},
    "@/lib/supabase/admin": {createServerAdminClient:()=>admin},
    "@/lib/cards/getPublicCardPrintingOptions": {getPublicCardPrintingOptions:async()=>[{id:"normal"},{id:"reverse"}]},
    "@/lib/contracts/execute_owner_write_v1": {executeOwnerWriteV1:({write})=>write()},
  };
  const api = {};
  vm.runInNewContext(code, {exports:api,require:key=>dependencies[key]});
  const submit = () => api.addReviewedCardToVault({client:{},userId:"owner",cardPrintId:"parent",name:"Fixture",formData});
  return {rows,formData,submit,calls};
}

test("lost responses recover the original ordered copies without another save", async () => {
  const {submit,calls,formData} = scenario();
  for (let i=0;i<2;i++) {
    const receipt = await submit();
    assert.equal(receipt.gvvi_id,"gv-a");
    assert.deepEqual([...receipt.gvvi_ids],["gv-a","gv-b"]);
  }
  assert.equal(calls.filter(action=>action==="batch.save").length,1);
  formData.set("card_printing_id","normal");
  await assert.rejects(submit,/another review/);
  assert.equal(calls.at(-1),"batch.get");
});

test("a receipt needs the exact identities, quantity and printing returned for this owner", async () => {
  for (const change of [{id:"other"},{gv_vi_id:"gv-a"},{card_print_id:"wrong"},{card_printing_id:"normal"},{gv_vi_id:null}]) {
    const {submit,rows} = scenario();
    Object.assign(rows[0],change);
    await assert.rejects(submit);
  }
});

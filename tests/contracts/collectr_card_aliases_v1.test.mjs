import test from "node:test";
import assert from "node:assert/strict";
import { normalize, parseCsv } from "../../supabase/functions/vault-import-collection-v2/source.ts";
import { createCollectionImportHandler, resolveTargets } from "../../supabase/functions/vault-import-collection-v2/handler.ts";
import { createImportHandlerV3 } from "../../supabase/functions/vault-import-collection-v2/handler_v3.ts";
import { buildCollectionPreviewV2 } from "../../apps/web/src/lib/import/collectionPreviewV2.ts";
import { verifyCollectionReadbackV2 } from "../../apps/web/src/lib/import/collectionReadbackV2.ts";
import { combineSealedPreview, mixedImportCounts } from "../../apps/web/src/lib/import/collectionPreviewV3.ts";
import { collectionImportOperation } from "../../apps/web/src/lib/import/collectionImportOperation.ts";

test("paired import previews and restored attempts never reach an older write path", () => {
  for (const aliases of ["Quantity,Qty", "Variance,Finish", '" QTY ","quantity"', "finish,VARIANCE"]) {
    const input = "Product Name,Set,Card Number," + aliases + "\nFixture,Set,1,,7";
    assert.equal(collectionImportOperation("preview", input), "preview-reviewed");
    assert.equal(collectionImportOperation("save", input), "retry-pending");
    for (const counts of [[1], [7], []]) {
      assert.equal(collectionImportOperation("save", input, counts), "save-reviewed");
    }
  }
  const single = "Product Name,Set,Card Number,Quantity,Finish\nFixture,Set,1,7,Normal";
  assert.equal(collectionImportOperation("preview", single), "preview");
  assert.equal(collectionImportOperation("save", single), "save");
  assert.equal(collectionImportOperation("save", single, [7]), "save");
});

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const set = {id:id(5), name:"Example", code:"ex", game:"pokemon"};
const card = {id:id(9), gv_id:"EXAMPLE", name:"Example Card", number:"42", set_id:set.id, set_code:set.code, sets:set};
const printing = {id:id(10), card_print_id:card.id, finish_key:"normal", finish_is_active:true};
const box = "Example Booster Box";
const catalog = {
  releases:[{game:"pokemon", releaseId:id(3), state:"frozen", expectedMembers:1}],
  variants:[{variantId:id(1), familyId:id(2), name:box, game:"pokemon", packageForm:"booster_box",
    language:"en", region:null, edition:null, wave:null, identityFingerprint:"a".repeat(64),
    releaseId:id(3), releaseState:"frozen", memberMappingId:id(4), mappingId:id(4),
    mappingVariantId:id(1), mappingStatus:"exact_reviewed", reviewDecision:"confirmed_sealed",
    promotionAuthorized:true, sourceName:box, sourceSet:set.name}],
};
const csv = (qty="7", full="", variance="", finish="Normal") => [
  "Category,Set,Product Name,Card Number,Quantity,Qty,Grade,Variance,Finish",
  "Pokemon,Example,Example Booster Box,,,2,Ungraded,Normal,",
  'Pokemon,Example,Example Card,42,"'+full+'","'+qty+'",Ungraded,'+variance+','+finish,
].join("\r\n");
const target = {sourceIndices:[1],cardId:card.id,cardPrintingId:printing.id,gvId:card.gv_id};
function fake(options = [printing]) {
  return {
    from(table) {
      let rows = {sets:[set], card_prints:[card],card_print_identity:[]}[table];
      assert.ok(rows,table);
      return {select(){return this;},in(){return this;},eq(){return this;},order(){return this;},limit(){return this;},
        gt(){rows=[];return this;},then(done){done({data:rows,error:null});}};
    },
    async rpc(name,args) {
      if(name==="get_public_card_printing_options_v1")return {data:args.p_offset ? [] : options,error:null};
      if(name==="get_collection_import_sealed_catalog_v3")return {data:catalog,error:null};
      assert.match(name,/alias/);
      return {data:[],error:null};
    },
  };
}
test("mixed Collectr file counts the populated alias on both rows", async () => {
  const raw=csv(), client=fake(), source=parseCsv(raw);
  const view=combineSealedPreview(await buildCollectionPreviewV2(client,id(51),raw),raw,catalog,true,"USD");
  assert.equal(view.rows[1].quantity,7);
  assert.equal(view.rows[0].quantity,2);
  assert.deepEqual(mixedImportCounts(view),{cards:7,sealed:2});
  assert.deepEqual(view.rows[1].selection,target);
  assert.equal((await resolveTargets(client,source,[target]))[0].desiredQuantity,7);
  assert.deepEqual(source,parseCsv(raw));
});
test("an explicit Finish cannot become the only available normal printing",async()=>{
  const raw=csv("2","","","Reverse Holofoil");
  const view=await buildCollectionPreviewV2(fake(),id(51),raw);
  assert.equal(view.rows[1].selection,null);
  await assert.rejects(resolveTargets(fake(),parseCsv(raw),[target]),/printing_identity_mismatch/);
  const reverse={...printing,id:id(11),finish_key:"reverse"};
  const correct=await buildCollectionPreviewV2(fake([printing,reverse]),id(51),raw);
  assert.equal(correct.rows[1].selection.cardPrintingId,reverse.id);
});
test("quantity and finish conflicts stay in review",()=>{
  for(const raw of [csv("3","2"),csv("1,2"),csv("1,,000"),csv("0"),csv("50,001"),csv("1","","Normal","Reverse Holofoil")]){
    assert.throws(()=>normalize(parseCsv(raw)[1]),/invalid_import_quantity|import_finish_requires_review/);
  }
  for(const [raw,n] of [[csv("",""),1],[csv("7","7"),7],[csv("1,000"),1000],[csv("50,000"),50000]])assert.equal(normalize(parseCsv(raw)[1]).quantity,n);
});

const attempt = () => ({requestId:id(50),ownerUserId:id(51),csvText:csv(),targets:[target],
  sealedTargets:[{sealedVariantId:id(1),sourceIndices:[0]}], sealedAcquisitionCurrency:"USD",reviewedCardQuantities:[7]});
const request = p => new Request("https://import.invalid/",{method:"POST",body:JSON.stringify(p)});
function gateway(version, receipt = null) {
  const calls=[], writes=[], client=fake(), rpc=client.rpc;
  client.rpc=async (name,args)=>{
    calls.push(name);
    if(name==="get_collection_import_receipt_v3")return {data:receipt,error:null};
    return rpc(name,args);
  };
  const deps={requireUser:async()=>({userId:id(51),sb:client}),createServiceRoleClient:()=>({
    from(table){
      assert.equal(table,"vault_collection_import_receipts_v2");
      const filters={};
      return {select(){return this;},eq(k,v){filters[k]=v;return this;},maybeSingle(){
        assert.deepEqual(filters,{user_id:id(51),request_id:id(50)});
        return {error:null,data:receipt};
      }};
    },
    rpc:async(name,args)=>{
      writes.push({name,args});
      const [s]=args.p_card_targets ?? args.p_targets;
      return {error:null,data:{success:true, version,requestId:args.p_request_id,sourceSha256:args.p_source_sha256,
        sourceRows:2,reviewRows:version===3?0:1, importedEntries:version===3?2:1,importedCards:s.desiredQuantity,
        targets:[{...target,instanceIds:Array.from({length:s.desiredQuantity},(_,i)=>id(80+i))}],
        importedSealed:2,sealedTargets:[{objectKind:"sealed",sourceIndices:[0],sealedVariantId:id(1),instanceIds:[id(60),id(61)]}]}};
    },
  })};
  const handle=version===3?createImportHandlerV3(deps):createCollectionImportHandler(deps);
  return {writes,calls,send:p=>handle(request(p))};
}
for (const version of [2,3]) {
  test("V"+version+" derives quantities from CSV and rejects an unreviewed change before writing",async()=>{
    const g=gateway(version);
    for(const reviewedCardQuantities of [undefined,[1],[8],["7"],[],[7,7],null]){
      const response=await g.send({...attempt(),reviewedCardQuantities});
      assert.equal(response.status,400);
      assert.equal(g.writes.length,0);
    }
    for(const raw of [csv("7","1"),csv("7","","","Reverse Holofoil"),csv("7","","Normal","Reverse Holofoil")]){
      assert.equal((await g.send({...attempt(),csvText:raw})).status,400);
      assert.equal(g.writes.length,0);
    }
    const saved=await g.send(attempt());
    assert.equal(saved.status,200);
    assert.equal(g.writes.length,1);
    const {args}=g.writes[0];
    assert.deepEqual(args.p_source_rows,parseCsv(csv()));
    const [line]=args.p_card_targets ?? args.p_targets;
    assert.equal(line.desiredQuantity,7);
    assert.equal(line.cardPrintingId,printing.id);
    if(version===3)assert.equal(args.p_sealed_targets[0].desiredQuantity,2);
    const legacy=await g.send({...attempt(),requestId:id(52),reviewedCardQuantities:undefined,csvText:csv("","7","Normal","")});
    assert.equal(legacy.status,200);
  });
}
test("V3 recovers either frozen interpretation without another import", async()=>{
  const fresh=await (await gateway(3).send(attempt())).json();
  assert.equal(fresh.importedCards,7);
  const original=structuredClone(fresh);
  original.importedCards=1;
  original.targets[0].instanceIds.length=1;
  const old={...attempt(),reviewedCardQuantities:undefined};
  for(const [input,record,expected] of [[attempt(),fresh,200],[old,original,200],[attempt(),original,503],[old,fresh,503]]){
    const recovered=gateway(3,record);
    const result=await recovered.send(input);
    assert.equal(result.status,expected);
    if(expected===200)assert.deepEqual(await result.json(),input===old?{...record,priorCardAliases:true}:record);
    assert.deepEqual(recovered.calls,["get_collection_import_receipt_v3"]);
    assert.equal(recovered.writes.length,0);
  }
});

test("legacy V2 recovers exactly the saved count and never enters the writer",async()=>{
  const old={...attempt(),reviewedCardQuantities:undefined}, fresh=await (await gateway(2).send(attempt())).json();
  const original=structuredClone(fresh);
  original.importedCards=1;
  original.targets[0].instanceIds.length=1;
  const record={user_id:id(51),request_id:id(50),status:"succeeded",result:original};
  const g=gateway(2,record);
  const result=await g.send(old);
  assert.equal(result.status,200);
  assert.deepEqual(await result.json(),{...original,priorCardAliases:true});
  assert.deepEqual(g.writes,[]);
  for(const other of [{...record,user_id:id(55)},{...record,request_id:id(55)},
    {...record,status:"failed"},{...record,result:fresh},{...record,result:{...original,sourceSha256:"a".repeat(64)}}]){
    const held=gateway(2,other);
    assert.equal((await held.send(old)).status,503);
    assert.deepEqual(held.writes,[]);
  }
  const failed=gateway(2,{...record,status:"failed",result:{success:false,requestId:id(50),error:"import_failed"}});
  assert.equal((await failed.send(old)).status,422);
  assert.equal(failed.writes.length,0);
  const wrong=gateway(2,{...record,status:"failed",result:{success:false,requestId:id(52),error:"import_failed"}});
  assert.equal((await wrong.send(old)).status,503);
  assert.equal(wrong.writes.length,0);
  const native=gateway(2);
  const paired={...attempt(),targets:undefined,reviewedTargets:[target]};
  assert.equal((await native.send(paired)).status,200);
  assert.equal(native.writes[0].args.p_targets[0].desiredQuantity,7);
  assert.equal((await native.send({...paired,targets:[target]})).status,400);
  assert.equal(native.writes.length,1);
});
test("readback ties a previous result to owner, source, immutable group and exact copy",async()=>{
  const old={...attempt(),reviewedCardQuantities:undefined};
  const saved=await (await gateway(3).send(attempt())).json();
  saved.importedCards=1;
  saved.targets[0].instanceIds.length=1;
  const original={group_key:"card",source_indices:[1],instance_ids:[id(80)],target:{...target,desiredQuantity:1}};
  const sealed={group_key:"sealed",source_indices:[0],instance_ids:[id(61),id(60)]};
  const prior={ownerUserId:old.ownerUserId,sourceSha256:saved.sourceSha256,groups:[original,sealed]};
  const db={
    from(table){
      let rows=[original,sealed];
      return {select(){return this;},order(){return this;},limit(){return this;},gt(){rows=[];return this;},
        eq(key,value){assert.equal(value,key==="user_id"?old.ownerUserId:saved.sourceSha256);return this;},
        single(){assert.equal(table,"vault_collection_import_documents_v2");return {data:{source_rows:parseCsv(old.csvText)}};},
        then(done){assert.equal(table,"vault_collection_import_groups_v2");done({data:rows});}};
    },
    rpc(name,args){
      assert.equal(name,"get_collection_import_copies_v2");
      assert.deepEqual(args.p_instance_ids,[id(80)]);
      return {data:[{id:id(80),card_print_id:card.id,card_printing_id:printing.id,is_graded:false,condition_label:"NM",acquisition_cost:null,notes:null}]};
    },
  };
  for(const verifyCurrentMetadata of [false,true]){
    const check=(priorGroups)=>verifyCollectionReadbackV2(db,old,saved,{priorGroups,verifyCurrentMetadata});
    await check(prior);
    for(const invalid of [undefined,{...prior,groups:[]},{...prior,ownerUserId:id(99)},
      {...prior,sourceSha256:"x"},{...prior,groups:[{...original,instance_ids:[id(70)]},sealed]},
      {...prior,groups:[{...original,target:{...original.target,desiredQuantity:7}},sealed]}]){
      await assert.rejects(check(invalid));
    }
  }
});

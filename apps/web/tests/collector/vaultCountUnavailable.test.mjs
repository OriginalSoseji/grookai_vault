import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
const require = createRequire(import.meta.url), ts = require('typescript'), React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const page = readFileSync(new URL('../../src/app/card/[gv_id]/page.tsx', import.meta.url), 'utf8');
const panel = readFileSync(new URL('../../src/components/cards/CardPageMarketVaultPanels.tsx', import.meta.url), 'utf8');
const start = page.indexOf('  let vaultCount = 0;');
const end = page.indexOf('  const signedInDataMs =', start);
const labelStart = page.indexOf('  const ownershipLabel =');
const labelEnd = page.indexOf('  const cardProductJsonLd =', labelStart);
assert.ok(start >= 0 && end > start && labelStart > end && labelEnd > labelStart);
const actualBlock = page.slice(start, end) + page.slice(labelStart, labelEnd);
const js = ts.transpileModule(`async function actualRead(user, resolvedCard) { ${actualBlock} return {vaultCount, ownershipUnavailable, ownedObjectSummary, conditionSnapshots, assignmentCandidatesBySnapshotId, ownedPrintingCounts, ownershipLabel}; }; exports.actualRead = actualRead;`, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const goodSummary = {totalCount:1001,rawCount:1000,slabCount:1,rawItems:[{instanceId:'raw'}],slabItems:[{instanceId:'slab'}],lines:[],removableRawInstanceId:null};
async function read(failure, signedIn=true) {
 const exp={};
 vm.runInNewContext(js, {exports:exp,Map,Object,Promise,performance:{now:()=>0},console:{error:()=>{}},
  getOwnedObjectSummaryForCard:async()=>{if(failure==='summary')throw Error('later raw page');return goodSummary;},
  getConditionSnapshotsForCard:async()=>{if(failure==='snapshots')throw Error('snapshots');return [{id:'snapshot',assignment_state:'unassigned'}]},
  getOwnedPrintingCountsByCardPrintIds:async()=>{if(failure==='printing')throw Error('printing');return new Map([['card',new Map([['printing',2]])]])},
  getAssignmentCandidatesForSnapshot:async()=>{if(failure==='assignment')throw Error('assignment');return ['candidate']}
 });
 return exp.actualRead(signedIn?{id:'owner'}:null,{id:'card'});
}
for (const failure of ['summary','snapshots','printing','assignment']) test(`${failure} failure yields unknown instead of an empty vault`,async()=>{
 const r=await read(failure);assert.equal(r.ownershipUnavailable,true);assert.equal(r.vaultCount,0);assert.equal(r.ownedPrintingCounts.size,0);assert.equal(r.ownedObjectSummary.totalCount,0);assert.equal(r.conditionSnapshots.length,0);assert.equal(Object.keys(r.assignmentCandidatesBySnapshotId).length,0);assert.equal(r.ownershipLabel,'Your Vault count is temporarily unavailable');
});
test('successful and signed-out paths preserve existing labels and counts',async()=>{const r=await read();assert.equal(r.ownershipUnavailable,false);assert.equal(r.ownershipLabel,'You own 1001 copies');assert.equal(r.ownedObjectSummary.slabCount,1);const guest=await read('',false);assert.equal(guest.ownershipUnavailable,false);assert.equal(guest.ownershipLabel,'This card can be added to your Vault');});
assert.match(page, /rawCount=\{ownershipUnavailable \? null : ownedObjectSummary\.rawCount\}/);
assert.match(page, /slabCount=\{ownershipUnavailable \? null : ownedObjectSummary\.slabCount\}/);
assert.match(page, /owned_count: ownershipUnavailable \? undefined/);
const compiled = ts.transpileModule(panel,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};
vm.runInNewContext(compiled,{exports,URLSearchParams,require(name){if(name==='react'||name==='react/jsx-runtime')return require(name);if(name==='@/lib/cards/printingSelection')return {findPrintingByReference:()=>null};if(name==='lucide-react')return {ImagePlus:()=>null};return {__esModule:true,default:()=>null};}});
function markup(label,rawCount,slabCount){return renderToStaticMarkup(React.createElement(exports.default,{addToVaultAction:async()=>{},createSlabAction:async()=>{},isAuthenticated:true,loginHref:'/login',currentPath:'/card',gvId:'GV1',cardPrintId:'card',cardName:'fixture',printings:[],pricing:null,pricingRecords:[],ownershipLabel:label,rawCount,slabCount}));}
test('actual panel displays unknown state without zero or add-eligible ownership cue',()=>{const html=markup('Your Vault count is temporarily unavailable',null,null);assert.match(html,/data-owned="unknown"/);assert.match(html,/Your Vault count is temporarily unavailable/);assert.doesNotMatch(html,/This card can be added|0 raw|0 slab/)});
test('actual panel retains known ownership and quantities',()=>{const html=markup('You own 3 copies',2,1);assert.match(html,/data-owned="true"/);assert.match(html,/2 raw/);assert.match(html,/1 slab/)});

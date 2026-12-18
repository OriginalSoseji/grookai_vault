import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

// Exercise the actual candidate callbacks, with a fake browser store and fake
// read-only seller responses. No backend, provider or real account is used.
const root = process.env.GROOKAI_SELLER_TEST_SOURCE_ROOT || process.cwd();
const require = createRequire(path.join(process.cwd(), 'package.json'));
const ts = require('typescript');
const component = fs.readFileSync(path.join(root,'apps/web/src/components/ebay/SellerWorkspace.tsx'),'utf8');
const recovery = fs.readFileSync(path.join(root,'apps/web/src/lib/ebay/sellerRecovery.ts'),'utf8');
const sf = ts.createSourceFile('SellerWorkspace.tsx',component,ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);
let owner;
function visit(node) {
  if (ts.isFunctionDeclaration(node) && node.name?.text === 'SellerWorkspace') owner=node;
  ts.forEachChild(node,visit);
}
visit(sf);
assert.ok(owner);
function initializer(name) {
  let found;
  function find(node) {
    if (ts.isVariableDeclaration(node) && node.name?.getText(sf) === name) found=node.initializer?.getText(sf);
    ts.forEachChild(node,find);
  }
  find(owner.body); assert.ok(found, 'actual component callback missing: '+name); return found;
}
function declaration(name) {
  const n=owner.body.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===name);
  assert.ok(n,'actual component function missing: '+name);return n.getText(sf);
}
const snippet=['releaseRecoveryLock','sameScope','blockRecovery','acquireRecoveryLock','readStored','persist','refresh'].map(n=>'const '+n+' = '+initializer(n)+';').join('\n')+
  '\n'+declaration('operate')+'\n'+declaration('startNewDraft')+'\ncallbacks = { sameScope, readStored, persist, refresh, operate, startNewDraft };';
const layout=owner.body.statements.find(n=>ts.isExpressionStatement(n) && ts.isCallExpression(n.expression) && n.expression.expression.getText(sf)==='useLayoutEffect');
assert.ok(layout);
const layoutJS=ts.transpileModule(layout.getText(sf),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const pageEffect=owner.body.statements.find(n=>ts.isExpressionStatement(n) && ts.isCallExpression(n.expression) && n.expression.expression.getText(sf)==='useEffect' && n.getText(sf).includes("addEventListener('pagehide'"));
assert.ok(pageEffect);
const initialEffect=owner.body.statements.find(n=>ts.isExpressionStatement(n) && ts.isCallExpression(n.expression) && n.expression.expression.getText(sf)==='useEffect' && n.getText(sf).includes('void refresh().catch'));
assert.ok(initialEffect);
const pageEffectJS=ts.transpileModule(pageEffect.getText(sf),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const compiled=ts.transpileModule(snippet+'\n'+initialEffect.getText(sf),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const recoveryJS=ts.transpileModule(recovery,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const sandbox={exports:{}};vm.runInNewContext(recoveryJS,sandbox);
const {readSellerRecovery,sellerRecoveryKey}=sandbox.exports;
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
const listing={title:'Unsent title',description:'Keep these unsaved words',categoryId:'123',priceCents:1234,locationKey:'home',
  policies:{fulfillment:'f',payment:'p',return:'r'},aspects:{Game:['Pokemon']},
  condition:{conditionId:'used',description:'See photos',descriptors:[]}};
const valid=(draft=id(3))=>({version:1,draftId:draft,input:listing,revision:0,dirty:true});
function storage(initial={}) {
  const data=new Map(Object.entries(initial)),writes=[];
  return {data,writes,deny:false,getItem(k){if(this.deny)throw new Error('denied');return data.has(k)?data.get(k):null},
    setItem(k,v){if(this.deny)throw new Error('denied');writes.push([k,v]);data.set(k,v)}};
}
function lockManager() {
  const held=new Set();return {request(name,options,callback){return Promise.resolve().then(()=>{
    if(held.has(name))return callback(null);held.add(name);
    return Promise.resolve(callback({name,mode:'exclusive'})).finally(()=>held.delete(name));
  })}};
}
function state({actor='owner-a',copy='copy-a',selected=null,store=storage(),shared,serverDraft=null,wait,token,locks}={}) {
  const scopeToken=token || {};
  const refs=shared || {scopeRef:{current:scopeToken},scopeVersion:{current:1},refreshSequence:{current:0},
    recoveryLock:{current:null},lockGeneration:{current:0},storageKey:{current:null},recoverySnapshot:{current:undefined},localRef:{current:null},startingNew:{current:false},copyIdRef:{current:copy}};
  store.lockManager ??= lockManager();
  const events={},effects=[];
  const result={...refs,scopeToken,actorId:actor,instanceId:copy,selectedDraftId:selected,localStorage:store,
    navigator:{locks:locks===undefined?store.lockManager:locks},
    useCallback:fn=>fn,readSellerRecovery,sellerRecoveryKey,
    unreadableRecovery:'Your saved eBay draft could not be read. It remains unchanged in this browser. Keep your browser data and contact grookai support for help recovering it.',
    unavailableRecovery:'Local recovery storage is unavailable. Keep this page open and restore browser storage before continuing.',
    changedRecovery:'Your saved eBay draft changed in another tab. It remains unchanged. Refresh before continuing.',
    differentRecovery:'Another saved eBay draft has unsaved changes or unfinished work. It remains unchanged in this browser. Return to eBay listings and reopen that draft before continuing.',
    lockedRecovery:'This listing is no longer editable, but your unsaved local changes remain in this browser. Contact grookai support for help recovering them.',
    pendingRecovery:'This listing has unfinished local work. It remains saved in this browser. Contact grookai support for help recovering it.',
    invalidRecovery:'This edit could not be saved to your local draft. Your previously saved draft is unchanged.',
    setLocal:v=>{result.local=v},setDraft:v=>{result.draft=v},setError:v=>{result.error=v},
    setWorkspace:v=>{result.workspace=v},setConfirmed:()=>{},setSalePrice:()=>{},setSaleConfirmed:()=>{},setNotice:()=>{},
    setMetadata:()=>{},setPhotoUrls:()=>{},setReferenceImageFailed:()=>{},setBusy:v=>{result.busy=v},setLockState:v=>{result.lockState=v},setRenderScope:v=>{result.renderScope=v},useLayoutEffect:fn=>{result.layoutSetup=fn},useEffect:fn=>{effects.push(fn)},
    salePrice:'',saleConfirmed:false,confirmed:false,events,window:{history:{replaceState:()=>{}},addEventListener:(n,f)=>{events[n]=f},removeEventListener:(n)=>{delete events[n]}},location:{pathname:'/vault/ebay'},
    crypto:{randomUUID:()=>id(99)},emptySellerListing:()=>({...listing,title:''}),
    request:async url=>{result.calls.push(url);if(wait)await wait;
      if(url.includes('draftId='))return {draft:serverDraft};
      return {copy:{id:copy},drafts:serverDraft?[{id:serverDraft.id,state:serverDraft.state}]:[],account:{accountId:'account-a'}};
    },calls:[],callbacks:null,local:null,draft:null,error:null,workspace:null};
  vm.runInNewContext(compiled,result);vm.runInNewContext(layoutJS,result);vm.runInNewContext(pageEffectJS,result);
  result.initialEffectSetup=effects[0];result.pageEffectSetup=effects[1];return result;
}
const rawFor=(actor,copy)=>sellerRecoveryKey(actor,copy);
const clone=x=>JSON.parse(JSON.stringify(x));

test('missing and valid dirty drafts retain their established behavior',async()=>{
  const empty=state();await empty.callbacks.refresh();
  assert.equal(empty.local.draftId,id(99));assert.equal(empty.local.input.title,'');
  const saved=valid();const key=rawFor('owner-a','copy-a');const store=storage({[key]:JSON.stringify(saved)});
  const h=state({store});await h.callbacks.refresh();
  assert.equal(h.local.input.description,listing.description);
  assert.equal(JSON.parse(store.data.get(key)).draftId,saved.draftId);
});
test('valid selected server draft and starting-new draft retain their established behavior',async()=>{
  const key=rawFor('owner-a','copy-a'),saved=valid(),raw=JSON.stringify(saved);
  const selected={id:id(3),instanceId:'copy-a',state:'editing',revision:7,input:{...listing,description:'Server version'}};
  const store=storage({[key]:raw}),h=state({selected:id(3),serverDraft:selected,store});
  await h.callbacks.refresh();
  assert.equal(h.local.input.description,listing.description);
  assert.equal(h.local.revision,7);
  assert.equal(JSON.parse(store.data.get(key)).draftId,id(3));
  const replacement=valid(id(8));const other=storage({[key]:JSON.stringify(replacement)});
  const n=state({selected:id(3),serverDraft:{...selected,state:'ended'},store:other});n.startingNew.current=true;
  await n.callbacks.refresh();
  assert.equal(n.local.draftId,id(8));
  assert.equal(n.calls.some(url=>url.includes('draftId=')),false);
});
test('malformed, empty, oversize, unknown-version and array identities remain byte-for-byte untouched',async()=>{
  const cases=['','{not json','x'.repeat(150001),JSON.stringify({...valid(),version:2}),
    JSON.stringify({...valid(),draftId:[id(3)]}),
    JSON.stringify({...valid(),pendingPhoto:{id:id(9),filename:'card.jpg',sha256:['a'.repeat(64)]}})];
  for(const raw of cases) {
    const key=rawFor('owner-a','copy-a'),store=storage({[key]:raw}),h=state({store});
    h.storageKey.current=key;h.localRef.current=valid();h.startingNew.current=true;
    await assert.rejects(h.callbacks.refresh(),/saved eBay draft could not be read/);
    assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
    assert.equal(h.storageKey.current,null);assert.equal(h.localRef.current,null);assert.equal(h.startingNew.current,false);
    assert.match(h.error,/remains unchanged.*Keep your browser data/);
  }
});
test('selected server drafts and starting-new state cannot overwrite an unreadable local record',async()=>{
  const key=rawFor('owner-a','copy-a'),raw='{unfinished';
  for(const starting of [false,true]) {
    const store=storage({[key]:raw});
    const draft={id:id(3),instanceId:'copy-a',state:'editing',revision:2,input:listing};
    const h=state({selected:id(3),serverDraft:draft,store});
    h.storageKey.current=key;h.localRef.current=valid();h.startingNew.current=starting;
    await assert.rejects(h.callbacks.refresh(),/saved eBay draft could not be read/);
    assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
    assert.equal(h.localRef.current,null);assert.equal(h.storageKey.current,null);
  }
});
test('a changed record is checked again immediately before every persist',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())}),h=state({store});
  await h.callbacks.refresh();store.writes.length=0;
  const stale=h.localRef.current,raw='{changed elsewhere';store.data.set(key,raw);
  assert.throws(()=>h.callbacks.persist(stale),/saved eBay draft could not be read/);
  assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
  assert.equal(h.localRef.current,null);assert.equal(h.storageKey.current,null);
  assert.throws(()=>h.callbacks.persist(stale),/Refresh the listing/);
});
test('unavailable browser storage blocks persistence with a recoverable error',async()=>{
  const store=storage(),h=state({store});h.storageKey.current=rawFor('owner-a','copy-a');h.localRef.current=valid();store.deny=true;
  await assert.rejects(h.callbacks.refresh(),/storage is unavailable/);
  assert.equal(store.writes.length,0);assert.equal(h.storageKey.current,null);assert.equal(h.localRef.current,null);
  assert.match(h.error,/Keep this page open/);
});


test('failed detail fetch cannot rebind newer storage to stale local draft',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())}),h=state({store});
  await h.callbacks.refresh(); const stale=h.localRef.current;
  const newer=JSON.stringify({...valid(),input:{...listing,title:'Newer valid external edit'}});
  store.data.set(key,newer);store.writes.length=0;
  h.request=async url=>{if(url.includes('draftId='))throw new Error('detail failed');return {copy:{id:'copy-a'},drafts:[{id:id(3),state:'editing'}],account:{accountId:'account-a'}}};
  await assert.rejects(h.callbacks.refresh(),/detail failed/);
  assert.throws(()=>h.callbacks.persist(stale),/Refresh the listing/);
  assert.equal(store.data.get(key),newer);assert.equal(store.writes.length,0);
});
test('a workspace without a copy invalidates old writable references',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())}),h=state({store});
  await h.callbacks.refresh();const stale=h.localRef.current;store.writes.length=0;
  h.request=async()=>({copy:null,drafts:[],account:{accountId:'account-a'}});
  await h.callbacks.refresh();assert.throws(()=>h.callbacks.persist(stale),/Refresh the listing/);
  assert.equal(store.writes.length,0);assert.equal(h.localRef.current,null);
});
test('a dirty different local draft survives selecting a server draft',async()=>{
  const key=rawFor('owner-a','copy-a'),raw=JSON.stringify(valid(id(8))),store=storage({[key]:raw});
  const serverDraft={id:id(3),instanceId:'copy-a',state:'editing',revision:1,input:listing};
  const h=state({selected:id(3),serverDraft,store});
  await assert.rejects(h.callbacks.refresh(),/Another saved eBay draft/);
  assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
});
test('a valid external edit during detail fetch is retained',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())}),h=state({store});
  let release,entered;const wait=new Promise(r=>release=r),ready=new Promise(r=>entered=r);
  h.request=async url=>{if(url.includes('draftId=')){entered();await wait;return {draft:{id:id(3),instanceId:'copy-a',state:'editing',revision:1,input:listing}}}
    return {copy:{id:'copy-a'},drafts:[{id:id(3),state:'editing'}],account:{accountId:'account-a'}}};
  const running=h.callbacks.refresh();await ready;
  const newer=JSON.stringify({...valid(),input:{...listing,title:'Newer unsaved edit'}});store.data.set(key,newer);
  release();await assert.rejects(running,/changed in another tab/);
  assert.equal(store.data.get(key),newer);assert.equal(store.writes.length,0);
});
test('older overlapping refresh cannot overwrite a later refresh',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())}),h=state({store});
  let release,entered,count=0;const wait=new Promise(r=>release=r),ready=new Promise(r=>entered=r);
  h.request=async url=>{if(url.includes('draftId=')){if(++count===1){entered();await wait}return {draft:{id:id(3),instanceId:'copy-a',state:'editing',revision:1,input:listing}}}
    return {copy:{id:'copy-a'},drafts:[{id:id(3),state:'editing'}],account:{accountId:'account-a'}}};
  const first=h.callbacks.refresh();await ready;
  const newer=JSON.stringify({...valid(),input:{...listing,title:'Newer unsaved edit'}});store.data.set(key,newer);
  await h.callbacks.refresh();const writes=store.writes.length;release();await first;
  assert.equal(JSON.parse(store.data.get(key)).input.title,'Newer unsaved edit');assert.equal(store.writes.length,writes);
});
test('invalid outgoing draft never poisons an existing valid record',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())}),h=state({store});
  await h.callbacks.refresh();const prior=store.data.get(key);store.writes.length=0;
  assert.throws(()=>h.callbacks.persist({...h.localRef.current,input:{...listing,priceCents:NaN}}),/could not be saved/);
  assert.equal(store.data.get(key),prior);assert.equal(store.writes.length,0);
});

test('committed scope switches, ABA, and unmount invalidate stale refresh callbacks',async()=>{
  const store=storage(),first=state({store});const cleanupA=first.layoutSetup();
  let release,entered;const wait=new Promise(r=>release=r),ready=new Promise(r=>entered=r);
  first.request=async()=>{entered();await wait;return {copy:{id:'copy-a'},drafts:[],account:{accountId:'account-a'}}};
  const pending=first.callbacks.refresh();await ready;
  const shared={scopeRef:first.scopeRef,scopeVersion:first.scopeVersion,refreshSequence:first.refreshSequence,recoveryLock:first.recoveryLock,lockGeneration:first.lockGeneration,
    storageKey:first.storageKey,recoverySnapshot:first.recoverySnapshot,localRef:first.localRef,startingNew:first.startingNew,copyIdRef:first.copyIdRef};
  cleanupA();const b=state({actor:'owner-b',copy:'copy-b',store,shared});const cleanupB=b.layoutSetup();await b.callbacks.refresh();
  cleanupB();const again=state({store,shared});const cleanupAgain=again.layoutSetup();await again.callbacks.refresh();
  const before=store.writes.length;release();await pending;await first.callbacks.refresh();
  assert.equal(store.writes.length,before);assert.equal(first.callbacks.sameScope(),false);
  const stale=again.localRef.current;cleanupAgain();assert.throws(()=>again.callbacks.persist(stale),/Refresh the listing/);
});

test('decimal entry dot and ordinary prices never serialize an invalid price',()=>{
  let handler;
  function find(node){
    if(ts.isJsxSelfClosingElement(node)&&node.tagName.getText(sf)==='input'){
      const attrs=node.attributes.properties;
      if(attrs.some(a=>a.name?.getText(sf)==='aria-label' && a.initializer?.text==='Asking price in USD')){
        const on=attrs.find(a=>a.name?.getText(sf)==='onChange');handler=on?.initializer?.expression?.getText(sf);
      }
    }ts.forEachChild(node,find);
  }find(sf);assert.ok(handler);
  const compiledHandler=ts.transpileModule('handler='+handler,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const events=[],ctx={handler:null,change:v=>events.push(v),setError:v=>events.push(v),invalidRecovery:'invalid'};
  vm.runInNewContext(compiledHandler,ctx);
  ctx.handler({target:{value:'.'}});ctx.handler({target:{value:'1.25'}});ctx.handler({target:{value:'999999999999999999999'}});
  assert.equal(events[0].priceCents,0);assert.equal(events[1].priceCents,125);assert.equal(events[2],'invalid');
});

test('non-editable server states preserve same-draft dirty bytes without exposing them for editing',async()=>{
  for(const serverState of ['preparing','prepared','publishing','live','withdrawn','ended','sold','sale_reported','uncertain']){
    const key=rawFor('owner-a','copy-a'),raw=JSON.stringify(valid()),store=storage({[key]:raw});
    const serverDraft={id:id(3),instanceId:'copy-a',state:serverState,revision:4,input:{...listing,title:'Reviewed server title'}};
    const h=state({selected:id(3),serverDraft,store});
    await assert.rejects(h.callbacks.refresh(),/no longer editable/);
    assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
    assert.equal(h.localRef.current,null);assert.equal(h.local,null);assert.equal(h.draft,null);
  }
});

test('explicitly confirmed abandon permits discarded view and start-new through actual handlers',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())});
  let stateName='editing';const h=state({selected:id(3),store});
  const cleanup=h.layoutSetup();
  h.request=async url=>url.includes('draftId=')?{draft:{id:id(3),instanceId:'copy-a',state:stateName,revision:1,input:{...listing,title:'Server title'},operations:[]}}
    :{copy:{id:'copy-a'},drafts:[{id:id(3),state:stateName}],account:{accountId:'account-a'}};
  h.post=async body=>{assert.equal(body.action,'abandon');stateName='abandoned';return {state:'abandoned',revision:2}};
  await h.callbacks.refresh();assert.equal(h.localRef.current.input.title,'Unsent title');
  await h.callbacks.operate('abandon');assert.equal(h.draft.state,'abandoned');
  assert.equal(h.localRef.current.input.title,'Unsent title');
  await h.callbacks.refresh();assert.equal(h.draft.state,'abandoned');
  const retained=store.data.get(key),writes=store.writes.length;
  cleanup();await new Promise(resolve=>setImmediate(resolve));
  const reopened=state({selected:id(3),store});reopened.request=h.request;
  await reopened.callbacks.refresh();assert.equal(store.data.get(key),retained);assert.equal(store.writes.length,writes);
  assert.equal(reopened.draft.state,'abandoned');assert.equal(reopened.localRef.current.input.title,'Unsent title');
  reopened.callbacks.startNewDraft();assert.equal(reopened.localRef.current.draftId,id(99));
  assert.equal(reopened.localRef.current.input.title,'Unsent title');assert.equal(reopened.startingNew.current,true);
});
test('unconfirmed abandon never authorizes replacing dirty local input',async()=>{
  for(const reject of [false,true]){
    const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())});let stateName='editing';
    const h=state({selected:id(3),store});
    h.request=async url=>url.includes('draftId=')?{draft:{id:id(3),instanceId:'copy-a',state:stateName,revision:1,input:{...listing,title:'Server title'},operations:[]}}
      :{copy:{id:'copy-a'},drafts:[{id:id(3),state:stateName}],account:{accountId:'account-a'}};
    h.post=async()=>{stateName='abandoned';if(reject)throw new Error('network interrupted');return {}};
    await h.callbacks.refresh();await assert.rejects(h.callbacks.operate('abandon'),reject?/network interrupted/:/discard result is unconfirmed/);
    assert.equal(JSON.parse(store.data.get(key)).input.title,'Unsent title');
    assert.equal(JSON.parse(store.data.get(key)).pending.action,'abandon');
    const pendingRaw=store.data.get(key);await assert.rejects(h.callbacks.refresh(),/unfinished local work/);
    assert.equal(store.data.get(key),pendingRaw);assert.equal(h.localRef.current,null);
  }
});

test('clean drafts retain pending work after interrupted or ambiguous abandon',async()=>{
  for(const reject of [false,true]){
    const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify({...valid(),dirty:false})});let stateName='editing';
    const h=state({selected:id(3),store});
    h.request=async url=>url.includes('draftId=')?{draft:{id:id(3),instanceId:'copy-a',state:stateName,revision:1,input:listing,operations:[]}}
      :{copy:{id:'copy-a'},drafts:[{id:id(3),state:stateName}],account:{accountId:'account-a'}};
    h.post=async()=>{stateName='abandoned';if(reject)throw new Error('network interrupted');return {}};
    await h.callbacks.refresh();assert.equal(h.localRef.current.dirty,false);
    await assert.rejects(h.callbacks.operate('abandon'),reject?/network interrupted/:/discard result is unconfirmed/);
    const pendingRaw=store.data.get(key);assert.equal(JSON.parse(pendingRaw).pending.action,'abandon');
    await assert.rejects(h.callbacks.refresh(),/unfinished local work/);
    assert.equal(store.data.get(key),pendingRaw);assert.equal(h.localRef.current,null);h.callbacks.startNewDraft();assert.equal(store.data.get(key),pendingRaw);
  }
});

test('start-new handles changed storage as a visible error without losing the external edit',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())});
  const serverDraft={id:id(3),instanceId:'copy-a',state:'abandoned',revision:1,input:listing,operations:[]};
  const h=state({selected:id(3),store,serverDraft});await h.callbacks.refresh();
  const newer=JSON.stringify({...valid(),input:{...listing,title:'External edit'}});store.data.set(key,newer);store.writes.length=0;
  assert.doesNotThrow(()=>h.callbacks.startNewDraft());assert.match(h.error,/changed in another tab/);
  assert.equal(store.data.get(key),newer);assert.equal(store.writes.length,0);assert.equal(h.startingNew.current,false);
});

test('terminal states retain clean pending operations and photos, but permit clean completed start-new',async()=>{
  for(const terminal of ['abandoned','withdrawn','ended']){
    const serverDraft={id:id(3),instanceId:'copy-a',state:terminal,revision:3,input:listing,operations:[]};
    for(const pending of [{pending:{action:'withdraw',requestId:id(11),revision:1}},
                          {pendingPhoto:{id:id(12),filename:'card.jpg',sha256:'a'.repeat(64)}}]){
      const key=rawFor('owner-a','copy-a'),raw=JSON.stringify({...valid(),dirty:false,...pending}),store=storage({[key]:raw});
      const h=state({selected:id(3),store,serverDraft});await assert.rejects(h.callbacks.refresh(),/unfinished local work/);
      h.callbacks.startNewDraft();assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
    }
    const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify({...valid(),dirty:false})});
    const h=state({selected:id(3),store,serverDraft});await h.callbacks.refresh();h.callbacks.startNewDraft();
    assert.equal(h.localRef.current.draftId,id(99));assert.equal(h.startingNew.current,true);
  }
});

test('render scope gates previous workspace until the new committed scope resets it',()=>{
  const visibility=ts.transpileModule('visible='+initializer('scopeVisible'),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
  const evaluate=(scopeToken,renderScope)=>{const ctx={scopeToken,renderScope};vm.runInNewContext(visibility,ctx);return ctx.visible};
  const old=state(),cleanup=old.layoutSetup();assert.equal(evaluate(old.scopeToken,old.renderScope),true);
  const shared={scopeRef:old.scopeRef,scopeVersion:old.scopeVersion,refreshSequence:old.refreshSequence,recoveryLock:old.recoveryLock,lockGeneration:old.lockGeneration,
    storageKey:old.storageKey,recoverySnapshot:old.recoverySnapshot,localRef:old.localRef,startingNew:old.startingNew,copyIdRef:old.copyIdRef};
  const next=state({actor:'owner-b',copy:'copy-b',shared});next.renderScope=old.renderScope;next.workspace={account:{username:'old owner'},copy:{id:'copy-a'}};
  assert.equal(evaluate(next.scopeToken,next.renderScope),false);
  cleanup();next.layoutSetup();assert.equal(next.workspace,null);assert.equal(evaluate(next.scopeToken,next.renderScope),true);
  const again=state({shared});again.renderScope=next.renderScope;assert.equal(evaluate(again.scopeToken,again.renderScope),false);
});

test('second same-copy tab is blocked before local hydration and can retry after lock release',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())});
  const a=state({store}),b=state({store}),close=a.layoutSetup();b.layoutSetup();await a.callbacks.refresh();store.writes.length=0;
  const initial=store.data.get(key);await b.callbacks.refresh();assert.equal(b.lockState,'blocked');assert.equal(b.localRef.current,null);
  assert.equal(store.data.get(key),initial);assert.equal(store.writes.length,0);assert.throws(()=>b.callbacks.persist(valid()),/Refresh the listing/);
  a.callbacks.persist({...a.localRef.current,input:{...listing,title:'Saved by first tab'}});const retained=store.data.get(key);
  close();await new Promise(resolve=>setImmediate(resolve));await b.callbacks.refresh();
  assert.equal(b.lockState,'held');assert.equal(b.localRef.current.input.title,'Saved by first tab');
  assert.equal(JSON.parse(retained).input.title,'Saved by first tab');
});
test('locks are independent for different actor or copy',async()=>{
  const store=storage(),a=state({store}),b=state({actor:'owner-b',store}),c=state({copy:'copy-b',store});
  await a.callbacks.refresh();await b.callbacks.refresh();await c.callbacks.refresh();
  assert.equal(a.lockState,'held');assert.equal(b.lockState,'held');assert.equal(c.lockState,'held');
});
test('missing or rejected Web Locks fails closed without touching saved bytes',async()=>{
  for(const locks of [null,{request:()=>Promise.reject(new Error('denied'))}]){
    const key=rawFor('owner-a','copy-a'),raw=JSON.stringify(valid()),store=storage({[key]:raw}),h=state({store,locks});
    await h.callbacks.refresh();assert.equal(h.lockState,'unsupported');assert.equal(h.localRef.current,null);
    assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
  }
});
test('late lock grant after scope cleanup is returned without writing',async()=>{
  let grant,ready;const entered=new Promise(r=>ready=r);
  const locks={request:(name,opts,cb)=>new Promise(resolve=>{grant=()=>Promise.resolve(cb({name,mode:'exclusive'})).then(resolve);ready()})};
  const key=rawFor('owner-a','copy-a'),raw=JSON.stringify(valid()),store=storage({[key]:raw}),h=state({store,locks});
  const cleanup=h.layoutSetup(),pending=h.callbacks.refresh();await entered;cleanup();grant();await pending;
  assert.equal(h.recoveryLock.current,null);assert.equal(store.data.get(key),raw);assert.equal(store.writes.length,0);
});
test('pagehide releases ownership and stale in-flight result cannot replace pending state',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())});let release,entered;
  const wait=new Promise(r=>release=r),ready=new Promise(r=>entered=r);
  const serverDraft={id:id(3),instanceId:'copy-a',state:'editing',revision:1,input:listing,operations:[]};
  const h=state({selected:id(3),store,serverDraft});h.layoutSetup();h.pageEffectSetup();await h.callbacks.refresh();
  h.post=async()=>{entered();await wait;return {state:'abandoned'}};
  const operation=h.callbacks.operate('abandon');await ready;const pendingRaw=store.data.get(key);
  assert.equal(JSON.parse(pendingRaw).pending.action,'abandon');h.events.pagehide();
  assert.equal(h.recoveryLock.current,null);assert.equal(h.localRef.current,null);
  release();await operation;assert.equal(store.data.get(key),pendingRaw);
  await new Promise(resolve=>setImmediate(resolve));h.events.pageshow({persisted:true});
  await new Promise(resolve=>setImmediate(resolve));assert.equal(h.lockState,'held');assert.equal(h.localRef.current.pending.action,'abandon');
});

test('selected server draft is re-read after obtaining lock before local recovery is replaced',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify({...valid(),dirty:false,revision:1})});
  let release,entered,revision=1;const ready=new Promise(r=>entered=r),wait=new Promise(r=>release=r);
  const h=state({selected:id(3),store});h.request=async url=>{
    if(url.includes('draftId='))return {draft:{id:id(3),instanceId:'copy-a',state:'editing',revision,input:{...listing,title:'Server revision '+revision},operations:[]}};
    entered();await wait;return {copy:{id:'copy-a'},drafts:[{id:id(3),state:'editing'}],account:{accountId:'account-a'}};
  };
  const pending=h.callbacks.refresh();await ready;revision=2;
  store.data.set(key,JSON.stringify({...valid(),dirty:false,revision:2,input:{...listing,title:'Server revision 2'}}));
  release();await pending;assert.equal(h.localRef.current.revision,2);assert.equal(h.localRef.current.input.title,'Server revision 2');
  assert.equal(JSON.parse(store.data.get(key)).revision,2);
});
test('unexpected rejection after a granted lock revokes all writable references',async()=>{
  let fail;const locks={request:(name,opts,cb)=>{cb({name,mode:'exclusive'});return new Promise((_,reject)=>{fail=reject})}};
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())}),h=state({store,locks});await h.callbacks.refresh();
  const old=h.localRef.current,raw=store.data.get(key);h.busy='Saving';fail(new Error('lost'));await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.lockState,'unsupported');assert.equal(h.recoveryLock.current,null);assert.equal(h.localRef.current,null);
  assert.equal(h.busy,null);
  assert.throws(()=>h.callbacks.persist(old),/Refresh the listing/);assert.equal(store.data.get(key),raw);
});
test('start-new survives pagehide and persisted pageshow without reopening the discarded draft',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage({[key]:JSON.stringify(valid())});
  const serverDraft={id:id(3),instanceId:'copy-a',state:'abandoned',revision:1,input:listing,operations:[]};
  const h=state({selected:id(3),store,serverDraft});h.layoutSetup();h.pageEffectSetup();await h.callbacks.refresh();
  h.callbacks.startNewDraft();assert.equal(h.localRef.current.draftId,id(99));const raw=store.data.get(key);
  h.events.pagehide();assert.equal(h.startingNew.current,true);await new Promise(resolve=>setImmediate(resolve));
  h.events.pageshow({persisted:true});await new Promise(resolve=>setImmediate(resolve));
  assert.equal(h.startingNew.current,true);assert.equal(h.localRef.current.draftId,id(99));assert.equal(store.data.get(key),raw);
});

test('workspace is re-read after lock before hydrating a draft saved by the previous tab',async()=>{
  const key=rawFor('owner-a','copy-a'),store=storage();let release,entered,workspaceReads=0;
  const ready=new Promise(r=>entered=r),wait=new Promise(r=>release=r),h=state({store});
  h.request=async url=>{
    if(url.includes('draftId='))return {draft:{id:id(3),instanceId:'copy-a',state:'editing',revision:1,input:{...listing,title:'Saved by previous tab'},operations:[]}};
    workspaceReads++;if(workspaceReads===1){entered();await wait;return {copy:{id:'copy-a'},drafts:[],account:{accountId:'account-a'}}}
    return {copy:{id:'copy-a'},drafts:[{id:id(3),state:'editing'}],account:{accountId:'account-a'}};
  };
  const pending=h.callbacks.refresh();await ready;
  store.data.set(key,JSON.stringify({...valid(),dirty:false,revision:1,input:{...listing,title:'Saved by previous tab'}}));
  release();await pending;assert.equal(h.localRef.current.revision,1);assert.equal(h.localRef.current.dirty,false);
  assert.equal(h.localRef.current.input.title,'Saved by previous tab');assert.equal(JSON.parse(store.data.get(key)).revision,1);
});

test('pre-pagehide initial load cannot clear a new busy operation after restore',async()=>{
  const h=state();h.layoutSetup();h.pageEffectSetup();let entered,release,reads=0;
  const ready=new Promise(r=>entered=r),wait=new Promise(r=>release=r);
  h.request=async()=>{if(++reads===1){entered();await wait}return {copy:{id:'copy-a'},drafts:[],account:{accountId:'account-a'}}};
  h.initialEffectSetup();await ready;h.events.pagehide();await new Promise(resolve=>setImmediate(resolve));
  h.events.pageshow({persisted:true});await new Promise(resolve=>setImmediate(resolve));assert.equal(h.lockState,'held');
  h.busy='Saving';release();await new Promise(resolve=>setImmediate(resolve));assert.equal(h.busy,'Saving');
});

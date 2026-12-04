import test from'node:test';import assert from'node:assert/strict';import fs from'node:fs';import vm from'node:vm';import{createRequire}from'node:module';import{webcrypto}from'node:crypto';
const require=createRequire(new URL('../../apps/web/package.json',import.meta.url)),ts=require('typescript');
function compiled(file){return ts.transpileModule(fs.readFileSync(new URL('../../apps/web/src/'+file,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;}
const proxyCode=compiled('proxy.ts'),flagCode=compiled('lib/network/localCommunityFeatureFlag.ts');
function harness(env={},preview=false){
 const calls={auth:0,config:0,fetch:0,next:0,digest:0},process={env:{NODE_ENV:'test',GROOKAI_DISABLE_TELEMETRY:'1',...env}},flags={exports:{}};
 vm.runInNewContext(flagCode,{module:flags,exports:flags.exports,process});
 class NR extends Response{static next(){calls.next++;return new NR(null,{status:200,headers:{'x-fixture-next':'1'}});}static redirect(url){return new NR(null,{status:307,headers:{location:String(url)}});}static json(data,init={}){return new NR(JSON.stringify(data),init);}static rewrite(){return NR.next();}}
 const mocks={
  'next/server':{NextResponse:NR},'./lib/stores/storeTeamSafePath':{isStoreTeamSecretUrl:()=>false},
  '@supabase/ssr':{createServerClient:()=>({auth:{getUser:async()=>{calls.auth++;return{data:{user:{id:'fixture-viewer'}}};}}})},
  './lib/auth/routeAccess':{buildLoginHref:p=>'/login?next='+encodeURIComponent(p),isProtectedRoute:p=>p.startsWith('/network'),normalizeNextPath:(p,q)=>p+q},
  './lib/supabase/config':{getSupabaseServerConfig:()=>{calls.config++;return{url:'http://127.0.0.1:1',publishableKey:'fixture-only'};}},
  './lib/collectorPreview':{collectorPreview:preview,previewRequestKind:()=> 'read'},
  './lib/visualParity/fixtureMode':{isLocalVisualParityFixtureMode:()=>false},
  './lib/binders/safePath':{isBinderSecretPath:()=>false,redactBinderSecretPath:p=>p},
  './lib/network/localCommunityFeatureFlag':flags.exports,
 };
 const module={exports:{}};vm.runInNewContext(proxyCode,{module,exports:module.exports,process,URL,Headers,Response,Request,TextEncoder,Date,Map,Set,Buffer,
  crypto:{subtle:{digest:async(...args)=>{calls.digest++;return webcrypto.subtle.digest(...args);}}},
  fetch:async()=>{calls.fetch++;throw Error('Unexpected fixture network request');},
  require:id=>{assert.ok(Object.hasOwn(mocks,id),'unexpected module: '+id);return mocks[id];},
 });
 return{calls,request:async(path,method='GET')=>{const url=new URL(path,'http://127.0.0.1:3000'),waiting=[];const response=await module.exports.proxy({nextUrl:url,url:url.href,method,headers:new Headers({'user-agent':'qualified-fixture'}),cookies:{getAll:()=>[],set:()=>{}}},{waitUntil:p=>waiting.push(p)});await Promise.all(waiting);return response;}};
}
for(const preview of[false,true])for(const[label,env]of[['default',{}],['staging',{APP_ENV:'staging'}],['preview',{VERCEL_ENV:'preview'}],['explicit false beats true',{LOCAL_COMMUNITY_FEED_V1_ENABLED:'false',NEXT_PUBLIC_LOCAL_COMMUNITY_FEED_V1_ENABLED:'true'}]])test(`disabled Nearby has an actual404before Auth/rendering: ${label},designPreview=${preview}`,async()=>{
 const h=harness(env,preview);for(const path of['/network/nearby','/network/nearby/','/network/nearby/child','/network/nearby/child.js'])for(const method of['GET','HEAD','POST']){
  const r=await h.request(path,method);assert.equal(r.status,404);assert.match(r.headers.get('cache-control'),/no-store/);assert.match(r.headers.get('x-robots-tag'),/noindex/);assert.equal(r.headers.get('x-content-type-options'),'nosniff');assert.match(r.headers.get('permissions-policy'),/geolocation=\(\)/);assert.equal(r.headers.get('location'),null);if(preview)assert.equal(r.headers.get('x-grookai-preview'),'read-only');
 }assert.equal(h.calls.auth,0);assert.equal(h.calls.config,0);assert.equal(h.calls.fetch,0);assert.equal(h.calls.next,0);if(!preview)assert.ok(h.calls.digest>0,'normal-mode abuse checks must remain before the404');
});
for(const preview of[false,true])test('explicit opt-in retains existing proxy pipeline: designPreview='+preview,async()=>{const h=harness({LOCAL_COMMUNITY_FEED_V1_ENABLED:'true'},preview);const r=await h.request('/network/nearby');assert.equal(r.status,200);assert.equal(h.calls.next,1);assert.equal(h.calls.auth,preview?0:1);assert.equal(h.calls.config,preview?0:1);assert.equal(h.calls.fetch,0);});
for(const path of['/network','/explore'])test('Nearby off preserves unrelated route '+path,async()=>{const h=harness();const r=await h.request(path);assert.equal(r.status,200);assert.equal(h.calls.auth,path==='/network'?1:0);assert.equal(h.calls.next,1);});
test('Nearby prefix lookalike retains ordinary protected routing',async()=>{const h=harness();const r=await h.request('/network/nearbyish');assert.equal(r.status,200);assert.equal(h.calls.auth,1);});
test('unrelated static assets retain the existing fast path',async()=>{const h=harness();const r=await h.request('/_next/static/app.js');assert.equal(r.status,200);assert.equal(h.calls.auth,0);assert.equal(h.calls.digest,0);});

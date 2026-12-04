import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {createRequire} from 'node:module';
const require=createRequire(new URL('../../apps/web/package.json',import.meta.url));
const ts=require('typescript'),jsx=require('react/jsx-runtime');
function load(file,env,modules={}){
 const exports={},module={exports};
 const source=fs.readFileSync(new URL('../../'+file,import.meta.url),'utf8');
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,target:ts.ScriptTarget.ES2022}}).outputText;
 const context={exports,module,process:{env:{...env}},require:name=>{
  if(name==='react/jsx-runtime')return jsx;
  if(Object.hasOwn(modules,name))return modules[name];
  throw Error('Unexpected module access: '+name);
 }};
 new vm.Script(code,{filename:file}).runInNewContext(context,{timeout:1000});return module.exports;
}
const cases=[
 ['unset',{},false],['preview',{VERCEL_ENV:'preview'},false],['staging',{APP_ENV:'staging'},false],
 ['preview and staging',{VERCEL_ENV:'preview',APP_ENV:'staging'},false],['production',{VERCEL_ENV:'production'},false],
 ['explicit server opt-in',{LOCAL_COMMUNITY_FEED_V1_ENABLED:'true'},true],
 ['explicit public opt-in',{NEXT_PUBLIC_LOCAL_COMMUNITY_FEED_V1_ENABLED:'true'},true],
 ['server off beats public on',{LOCAL_COMMUNITY_FEED_V1_ENABLED:'false',NEXT_PUBLIC_LOCAL_COMMUNITY_FEED_V1_ENABLED:'true'},false],
 ['public off beats server on',{LOCAL_COMMUNITY_FEED_V1_ENABLED:'true',NEXT_PUBLIC_LOCAL_COMMUNITY_FEED_V1_ENABLED:'false'},false],
 ['uppercase and numeric are not opt-in',{LOCAL_COMMUNITY_FEED_V1_ENABLED:'TRUE',NEXT_PUBLIC_LOCAL_COMMUNITY_FEED_V1_ENABLED:'1'},false],
 ['explicit preview opt-in',{LOCAL_COMMUNITY_FEED_V1_ENABLED:'true',VERCEL_ENV:'preview'},true],
 ['explicit staging opt-in',{NEXT_PUBLIC_LOCAL_COMMUNITY_FEED_V1_ENABLED:'true',APP_ENV:'staging'},true],
 ['explicit off in preview/staging',{LOCAL_COMMUNITY_FEED_V1_ENABLED:'false',VERCEL_ENV:'preview',APP_ENV:'staging'},false],
];
function flag(env){return load('apps/web/src/lib/network/localCommunityFeatureFlag.ts',env).isLocalCommunityFeedEnabled;}
function hrefs(node,found=[]){if(Array.isArray(node)){for(const child of node)hrefs(child,found);}else if(node?.props){if(node.props.href)found.push(node.props.href);hrefs(node.props.children,found);}return found;}
const component={__esModule:true,default:()=>null};
for(const[label,env,enabled]of cases){
 test('Nearby flag: '+label,()=>assert.equal(flag(env)(),enabled));
 test('Nearby navigation follows the actual flag: '+label,()=>{
  const nav=load('apps/web/src/components/network/NetworkSectionNav.tsx',env,{'next/link':component,'@/lib/network/localCommunityFeatureFlag':{isLocalCommunityFeedEnabled:flag(env)}}).default;
  const links=hrefs(nav({active:'cards'}));assert.ok(links.includes('/network'));assert.ok(links.includes('/network/discover'));assert.equal(links.includes('/network/nearby'),enabled);
 });
 if(!enabled)test('disabled actual Nearby route stops before Auth or feed: '+label,async()=>{
  let auth=0,feed=0;
  const route=load('apps/web/src/app/network/nearby/page.tsx',env,{
   'next/link':component,'next/navigation':{notFound:()=>{throw Error('fixture_not_found');}},
   '@/components/layout/PageIntro':component,'@/components/layout/PageSection':component,'@/components/layout/SectionHeader':component,
   '@/components/network/LocalCommunityFeedCard':component,'@/components/network/NetworkSectionNav':component,'@/components/public/PublicCollectionEmptyState':{},
   '@/lib/auth/requireServerUser':{requireServerUser:()=>{auth++;throw Error('Auth must not run');}},
   '@/lib/network/getLocalCommunityFeedRows':{getLocalCommunityFeedRows:()=>{feed++;throw Error('Feed must not run');}},
   '@/lib/network/localCommunityFeatureFlag':{isLocalCommunityFeedEnabled:flag(env)},
  }).default;
  await assert.rejects(route(),/fixture_not_found/);assert.equal(auth,0);assert.equal(feed,0);
 });
}
test('explicit opt-in retains the existing authentication boundary',async()=>{
 const env={LOCAL_COMMUNITY_FEED_V1_ENABLED:'true'};let auth=0,feed=0;
 const route=load('apps/web/src/app/network/nearby/page.tsx',env,{
  'next/link':component,'next/navigation':{notFound:()=>{throw Error('must not run');}},
  '@/components/layout/PageIntro':component,'@/components/layout/PageSection':component,'@/components/layout/SectionHeader':component,
  '@/components/network/LocalCommunityFeedCard':component,'@/components/network/NetworkSectionNav':component,'@/components/public/PublicCollectionEmptyState':{},
  '@/lib/auth/requireServerUser':{requireServerUser:()=>{auth++;throw Error('fixture_auth_required');}},
  '@/lib/network/getLocalCommunityFeedRows':{getLocalCommunityFeedRows:()=>{feed++;throw Error('Feed must not run');}},
  '@/lib/network/localCommunityFeatureFlag':{isLocalCommunityFeedEnabled:flag(env)},
 }).default;
 await assert.rejects(route(),/fixture_auth_required/);assert.equal(auth,1);assert.equal(feed,0);
});

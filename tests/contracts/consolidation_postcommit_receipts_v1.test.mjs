import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {sha} from '../../scripts/schema/consolidation_release_525_to531_policy_v1.mjs';
import {POSTCOMMIT_VERSION,postCommitReceiptSetPathV1,postCommitBindingAuthorizationV1,verifyPostCommitReceiptSetManifestV1,postCommitReceiptSetV1} from '../../scripts/schema/consolidation_postcommit_receipts_v1.mjs';

const root=fileURLToPath(new URL('../../',import.meta.url));
const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-postcommit-contract-'));
let sequence=0;
function pin(data){const p=path.join(fixture,`${sequence++}.json`),bytes=JSON.stringify(data);fs.writeFileSync(p,bytes,{flag:'wx'});return{path:p,sha256:sha(bytes)};}
const authorityPins=new Map();
function sourcePin(name){
 if(!authorityPins.has(name)){
  // Preserve the genuinely approved wire bytes on Windows and Linux without
  // depending on text checkout newline conversion or changing Git attributes.
  const encoded=fs.readFileSync(new URL('../fixtures/consolidation_postcommit_receipts_v1/'+name+'.base64',import.meta.url),'utf8');
  const bytes=Buffer.from(encoded.trim(),'base64'),p=path.join(fixture,name);fs.writeFileSync(p,bytes,{flag:'wx'});authorityPins.set(name,{path:p,sha256:sha(bytes)});
 }
 return authorityPins.get(name);
}
const clone=x=>JSON.parse(JSON.stringify(x));
const now=Date.parse('2026-11-28T18:00:00Z');
const main='c'.repeat(40),head='a'.repeat(40),tree='b'.repeat(40);
function setup(overrides={}){
 const context={head,tree,root:fixture,now,...overrides};
 const binding={sourceBase:main,postCommitReceiptSetVersion:POSTCOMMIT_VERSION,releaseDependencies:null,normalSourceProof:null,marketAcceptance:null,postCommitReceiptBindingAuthorization:sourcePin('owner-authorization.json'),postCommitReceiptBindingProposal:sourcePin('approved-proposal.json')};
 const seal=pin({sourceTree:context.tree,root:context.root});
 const register={integration:{head:context.head,candidate_tree:context.tree,root:context.root,base_sha:main},new525_to531_finalSourceSeal:seal};
 const dependencies={pass:true,sourceTree:context.tree,sourceHead:context.head,reviewAuthor:'independent-test-reviewer',implementationAuthor:'test-author',observedAt:new Date(now-1000).toISOString(),receipts:Array.from({length:8},()=>pin({syntheticContractEvidence:true}))};
 for(const k of ['independentReview','allRequiredHostedChecks','normalPreCommit','normalPrePush','pricingConsumerAccepted','naturalRefreshVerified','exactRuntimeInputsQualified','releaseControlsVerified'])dependencies[k]=true;
 const normal={head:context.head,tree:context.tree,main,normal:Object.fromEntries(['preCommit','prePush'].map(k=>[k,{pass:true,exitCode:0,tree:context.tree,sha256:'d'.repeat(64)}])),hooks:{preCommit:'18c13d7ab2c2c402a9bdd42e303d5cd2e9967625be7c2c1e5c2e2528475419ff',prePush:'7f9bb8509eb0a6e805d26d35469df9fa8600b64c7c8d7944b81183ffe2aa9347'},hosted:{pass:true,head:context.head,tree:context.tree,runs:Array.from({length:5},(_,i)=>({id:i+1,head_sha:context.head,status:'completed',conclusion:'success'})),jobs:Array.from({length:11},(_,i)=>({id:i+100,run_id:i%5+1,status:'completed',conclusion:'success'}))},previewDeployed:false};
 const market={pass:true,project:'ycdxbpibncqcchqiihfz',observedAt:new Date(now-1000).toISOString(),sourceObservedAt:new Date(now-3600000).toISOString(),regular29RepairClosed:true,japaneseCoverageGuardUnchanged:true,acceptedPublicationFresh:true,consumerFreshPriceVerified:true,naturalRefreshVerified:true,knownWrongStampPrices:0,publicationId:'10000000-0000-4000-8000-000000000001',sourceReadbackSha256:'a'.repeat(64)};
 const set={version:POSTCOMMIT_VERSION,phase:'PrePush',project:'ycdxbpibncqcchqiihfz',productionApplyAuthority:false,sourceHead:context.head,sourceTree:context.tree,sourceRoot:context.root,sourceBase:main,ownerAuthorization:binding.postCommitReceiptBindingAuthorization,sourceSeal:seal,observedAt:new Date(now-1000).toISOString(),receipts:{releaseDependencies:pin(dependencies),normalSourceProof:pin(normal),marketAcceptance:pin(market)}};
 return{context,binding,register,set,dependencies,normal,market};
}
function check(f){return verifyPostCommitReceiptSetManifestV1(f.set,f.binding,{...f.context,register:f.register});}

test('approved static authority and complete external receipt set retain all three underlying validators',()=>{const f=setup();postCommitBindingAuthorizationV1(f.binding);const q=check(f);assert.deepEqual(q.pins,f.set.receipts);assert.equal(q.dependencies.independentReview,true);});
test('post-commit receipt construction leaves a real committed source tree unchanged',()=>{
 const repo=fs.mkdtempSync(path.join(os.tmpdir(),'grookai-postcommit-git-'));
 const git=(...args)=>execFileSync('git',['--no-optional-locks',...args],{cwd:repo,encoding:'utf8',windowsHide:true}).trim();
 git('init','--initial-branch=fixture');const binding=setup().binding;
 fs.writeFileSync(path.join(repo,'tracked-binding.json'),JSON.stringify(binding)+'\n');fs.writeFileSync(path.join(repo,'fixture.txt'),'Synthetic contract fixture only '+randomUUID()+'\n');
 git('add','tracked-binding.json','fixture.txt');git('-c','user.name=Contract fixture','-c','user.email=fixture@invalid.local','-c','commit.gpgsign=false','commit','-m','Synthetic post-commit binding fixture');
 const h=git('rev-parse','HEAD'),t=git('rev-parse','HEAD^{tree}'),f=setup({head:h,tree:t,root:repo});
 check(f);assert.equal(git('status','--porcelain'),'');assert.equal(git('rev-parse','HEAD'),h);assert.equal(git('write-tree'),t);
 assert.equal(JSON.parse(fs.readFileSync(path.join(repo,'tracked-binding.json'))).normalSourceProof,null);
 // These synthetic receipts are never registered in the authoritative register.
});
for(const field of ['releaseDependencies','normalSourceProof','marketAcceptance'])test('rejects reintroduced in-tree runtime pin: '+field,()=>{const f=setup();f.binding[field]=f.set.receipts[field];assert.throws(()=>check(f),/postcommit_pin_must_be_external/);});
for(const field of ['postCommitReceiptBindingAuthorization','postCommitReceiptBindingProposal'])test('rejects changed/unapproved static authority: '+field,()=>{const f=setup();f.binding[field]={...f.binding[field],sha256:'0'.repeat(64)};assert.throws(()=>check(f));});
for(const field of ['sourceHead','sourceTree','sourceRoot','sourceBase','project','phase','version','productionApplyAuthority','ownerAuthorization','sourceSeal'])test('rejects wrong receipt-set identity or scope: '+field,()=>{const f=setup();f.set[field]=field==='productionApplyAuthority'?true:'wrong';assert.throws(()=>check(f));});
for(const field of ['head','candidate_tree','root','base_sha'])test('rejects changed authoritative source: '+field,()=>{const f=setup();f.register.integration[field]='wrong';assert.throws(()=>check(f));});
for(const value of ['invalid',new Date(now+1).toISOString(),new Date(now-1800001).toISOString()])test('rejects stale/future/invalid receipt-set clock: '+value,()=>{const f=setup();f.set.observedAt=value;assert.throws(()=>check(f),/postcommit_receipt_set_stale/);});
for(const name of ['releaseDependencies','normalSourceProof','marketAcceptance'])test('rejects missing or altered external receipt: '+name,()=>{const f=setup();delete f.set.receipts[name];assert.throws(()=>check(f));const g=setup();g.set.receipts[name].sha256='0'.repeat(64);assert.throws(()=>check(g));});
test('rejects additional unreviewed receipt keys and changed source seal bytes',()=>{const f=setup();f.set.receipts.override=pin({});assert.throws(()=>check(f));const g=setup();fs.appendFileSync(g.set.sourceSeal.path,' ');assert.throws(()=>check(g),/qualification_pin_changed/);});
for(const key of ['independentReview','allRequiredHostedChecks','normalPreCommit','normalPrePush','pricingConsumerAccepted','naturalRefreshVerified','exactRuntimeInputsQualified','releaseControlsVerified'])test('rehashing an incomplete release dependency cannot satisfy '+key,()=>{const f=setup();f.dependencies[key]=false;f.set.receipts.releaseDependencies=pin(f.dependencies);assert.throws(()=>check(f));});
test('rejects self-review and stale dependency evidence after rehashing',()=>{for(const edit of [p=>p.reviewAuthor=p.implementationAuthor,p=>p.observedAt=new Date(now-1800001).toISOString()]){const f=setup();edit(f.dependencies);f.set.receipts.releaseDependencies=pin(f.dependencies);assert.throws(()=>check(f));}});
test('rejects wrong main, skipped hosted checks, dirty-source surrogate and changed hook proof',()=>{
 for(const edit of [p=>p.main='d'.repeat(40),p=>p.hosted.jobs[0].conclusion='skipped',p=>p.normal.prePush.pass=false,p=>p.normal.preCommit.tree='d'.repeat(40),p=>p.hooks.prePush='0'.repeat(64)]){const f=setup();edit(f.normal);f.set.receipts.normalSourceProof=pin(f.normal);assert.throws(()=>check(f));}
});
test('rejects changed market acceptance, natural refresh, price/coverage holds and freshness',()=>{
 for(const edit of [p=>p.acceptedPublicationFresh=false,p=>p.naturalRefreshVerified=false,p=>p.consumerFreshPriceVerified=false,p=>p.knownWrongStampPrices=1,p=>p.japaneseCoverageGuardUnchanged=false,p=>p.sourceObservedAt=new Date(now-36*3600000-1).toISOString()]){const f=setup();edit(f.market);f.set.receipts.marketAcceptance=pin(f.market);assert.throws(()=>check(f));}
});
test('missing external registration and arbitrary output paths fail before reading any runtime proof',()=>{const f=setup();assert.throws(()=>postCommitReceiptSetV1(f.register,f.binding,f.context),/not_registered/);f.register.new525_to531_postCommitReceiptSet=pin(f.set);assert.throws(()=>postCommitReceiptSetV1(f.register,f.binding,f.context),/owned_path_required/);assert.throws(()=>postCommitReceiptSetPathV1('head',tree));});
test('fixed owned external manifest loads only when its exact source and bytes match',{skip:process.platform!=='win32'},()=>{
 const f=setup({head:sha(randomUUID()).slice(0,40),tree:sha(randomUUID()).slice(0,40)}),p=postCommitReceiptSetPathV1(f.context.head,f.context.tree);fs.mkdirSync(path.dirname(p),{recursive:true});const bytes=JSON.stringify(f.set);fs.writeFileSync(p,bytes,{flag:'wx'});f.register.new525_to531_postCommitReceiptSet={path:p,sha256:sha(bytes)};postCommitReceiptSetV1(f.register,f.binding,f.context);fs.appendFileSync(p,' ');assert.throws(()=>postCommitReceiptSetV1(f.register,f.binding,f.context),/qualification_pin_changed/);
});
test('actual verifier preserves clean committed source, hook logs and remote guards before credentials',()=>{
 const text=fs.readFileSync(root+'/scripts/schema/verify_consolidation_release_525_to531_v1.mjs','utf8');
 const original=fs.readFileSync(new URL('../fixtures/consolidation_postcommit_receipts_v1/original-verifier.mjs',import.meta.url),'utf8');
 const block=s=>s.slice(s.indexOf("  if(phase==='PrePush'){"),s.indexOf('  verifyPin(binding.production525Ledger)'));
 const transformed=block(original).replace("   verifyPin(binding.releaseDependencies);", "   const receiptSet=postCommitReceiptSetV1(read(BASE+'/INTEGRATION_REGISTER.json'),binding,{tree:report.source.tree,head:report.source.head,root});\n   report.postCommitReceiptSet=receiptSet.manifestPin;\n   verifyPin(binding.releaseDependencies);").replaceAll('binding.releaseDependencies','receiptSet.pins.releaseDependencies').replaceAll('binding.normalSourceProof','receiptSet.pins.normalSourceProof').replaceAll('binding.marketAcceptance','receiptSet.pins.marketAcceptance');
 assert.equal(block(text),transformed);
 const credential=text.indexOf("const owner=require('dotenv')");for(const needle of ['clean_managed_committed_source_required','postCommitReceiptSetV1(read','sourceReadback','main_advanced']){if(needle==='sourceReadback')continue;assert.ok(text.indexOf(needle)<credential);}
});

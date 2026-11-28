import test from 'node:test';import assert from 'node:assert/strict';
import {createBackendClient} from '../../backend/supabase_backend_client.mjs';
import {readReviewedImageObjectV1} from '../../backend/warehouse/reviewed_stamped_image_publication_v1.mjs';

async function withSdk(fetchImpl,run){
  const keys=['SUPABASE_URL','SUPABASE_SECRET_KEY','GV_USER_ACCESS_TOKEN'],previous=Object.fromEntries(keys.map(k=>[k,process.env[k]])),oldFetch=globalThis.fetch;
  process.env.SUPABASE_URL='https://storage-fixture.example.invalid';process.env.SUPABASE_SECRET_KEY='storage-fixture-only-key';delete process.env.GV_USER_ACCESS_TOKEN;
  globalThis.fetch=fetchImpl;
  try{return await run(createBackendClient());}
  finally{globalThis.fetch=oldFetch;for(const k of keys)if(previous[k]===undefined)delete process.env[k];else process.env[k]=previous[k];}
}
const path='warehouse-derived/self-hosted-images-v1/reviewed-card-plane-v1/fixture/front.jpg';
const missing=()=>new Response(JSON.stringify({statusCode:'404',error:'not_found',message:'Object not found',code:'NoSuchKey'}),
  {status:400,headers:{'content-type':'application/json'}});

test('locked SDK exposes missing download as unknown but metadata lookup preserves explicit absence',async()=>{
  const requests=[];await withSdk(async(url,options)=>{requests.push({url:String(url),method:options?.method});return missing();},async sdk=>{
    const legacy=await sdk.storage.from('user-card-images').download(path);
    assert.equal(legacy.error.name,'StorageUnknownError');assert.equal(legacy.error.originalError.status,400);
    assert.equal(legacy.error.statusCode,undefined);
    const actual=await readReviewedImageObjectV1(sdk,path);assert.deepEqual(actual,{data:null,missing:true});
  });assert.equal(requests.length,2);assert.ok(requests[1].url.includes('/object/info/user-card-images/'));
  assert.ok(requests.every(r=>r.method==='GET'));
});

for(const [status,body]of[
  [403,{statusCode:'403',message:'Forbidden'}],
  [500,{statusCode:'500',message:'Server unavailable'}],
  [500,{statusCode:'404',message:'Contradictory server response'}],
  [400,{statusCode:'400',message:'Invalid request'}],
])test(`metadata error ${status}/${body.statusCode} cannot authorize an object creation`,async()=>{
  let reads=0;await withSdk(async(_url,options)=>{reads++;assert.equal(options.method,'GET');
    return new Response(JSON.stringify(body),{status,headers:{'content-type':'application/json'}});},async sdk=>
    assert.rejects(readReviewedImageObjectV1(sdk,path),/image_storage_error_requires_reconciliation/));assert.equal(reads,1);
});

test('successful metadata lookup requires exact object download and makes no write request',async()=>{
  const bytes=Buffer.from('synthetic exact immutable bytes');let reads=0;
  await withSdk(async(url,options)=>{reads++;assert.equal(options.method,'GET');return String(url).includes('/object/info/')
    ?new Response(JSON.stringify({name:path,size:bytes.length}),{status:200,headers:{'content-type':'application/json'}})
    :new Response(bytes,{status:200,headers:{'content-type':'image/jpeg'}});},async sdk=>{
      const actual=await readReviewedImageObjectV1(sdk,path);assert.equal(actual.missing,false);assert.deepEqual(Buffer.from(await actual.data.arrayBuffer()),bytes);
    });assert.equal(reads,2);
});

test('existing object download failure is uncertainty and never absence',async()=>{
  let reads=0;await withSdk(async(url,options)=>{reads++;assert.equal(options.method,'GET');return String(url).includes('/object/info/')
    ?new Response(JSON.stringify({name:path}),{status:200,headers:{'content-type':'application/json'}})
    :missing();},async sdk=>assert.rejects(readReviewedImageObjectV1(sdk,path),/image_storage_error_requires_reconciliation/));assert.equal(reads,2);
});

test('opaque metadata response is not proof of absence',async()=>{
  await withSdk(async()=>new Response('not JSON',{status:404}),async sdk=>
    assert.rejects(readReviewedImageObjectV1(sdk,path),/image_storage_error_requires_reconciliation/));
});

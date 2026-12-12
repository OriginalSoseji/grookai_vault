import test from'node:test';import{execFileSync}from'node:child_process';import assert from'node:assert/strict';import fs from'node:fs';import path from'node:path';import vm from'node:vm';
import{fileURLToPath,pathToFileURL}from'node:url';import{performance}from'node:perf_hooks';
const D=fileURLToPath(new URL('../../',import.meta.url)),rel='backend/identity_v3/scanner_v5/run_scanner_v5_identity_service_v1.mjs';
const ocr={id:'FIXTURE_OCR',gv_id:'FIXTURE_OCR',card_id:'00000000-0000-4000-8000-000000000001',name:'Synthetic OCR'},
 visual={id:'FIXTURE_VISUAL',gv_id:'FIXTURE_VISUAL',card_id:'00000000-0000-4000-8000-000000000002',name:'Synthetic visual',distance:.1};
async function invoke(file,scenario){
 const code=fs.readFileSync(file,'utf8'),calls={OCR:0,visual:0,network:0,filesystemWrites:0};
 const context=vm.createContext({Buffer,URL,console:{log(){},warn(){},error(){}},process:{argv:[],env:{}}});
 const stub=(exports)=>new vm.SyntheticModule(Object.keys(exports),function(){for(const[k,v]of Object.entries(exports))this.setExport(k,v);},{context});
 const imports={
  '../../env.mjs':{},'node:http':{createServer(){calls.network++;throw Error('HTTP server forbidden in contract harness');}},
  'node:fs/promises':{mkdir(){calls.filesystemWrites++;throw Error('Fixture write forbidden');},writeFile(){calls.filesystemWrites++;throw Error('Fixture write forbidden');}},
  'node:path':{default:path},'node:url':{fileURLToPath},'node:perf_hooks':{performance},
  './rectify_card_still_v1.mjs':{rectifyCardStillBuffer:async()=>({png:Buffer.from('synthetic-rectified-frame'),sidecar:{confidence:1,quad_source:'fixture'}})},
  './ocr_card_number_v1.mjs':{ocrCardNumberBuffer:async()=>{calls.OCR++;if(scenario.ocrError)throw Error('Synthetic OCR unavailable');return{matches:scenario.ocr??[],ocr_available:true,ocr_confidence:1};}},
  './scanner_v5_artifact_v1.mjs':{embedAndSearchFullCard:async()=>{calls.visual++;return{candidates:scenario.visual??[],embedding_ms:1};},loadScannerV5Artifact(){throw Error('Real corpus loading forbidden');}},
 };
 // Only visibility is added; the original handler body is not transformed.
 const module=new vm.SourceTextModule(code+'\nexport { handleRequest as __contract_handleRequest };\n',{
  context,identifier:pathToFileURL(file).href,initializeImportMeta(meta){meta.url=pathToFileURL(file).href;}});
 await module.link(specifier=>{assert.ok(specifier in imports,'Unexpected dependency');return stub(imports[specifier]);});await module.evaluate();
 const req={method:'POST',url:'/scanner-v5/identify',headers:{host:'synthetic.invalid','content-type':'image/jpeg'},async*[Symbol.asyncIterator](){yield Buffer.from('synthetic-upload');}};
 const output={};const response={writeHead(status){output.status=status;},end(body){output.payload=JSON.parse(body);}};
 await module.namespace.__contract_handleRequest(req,response,{args:{saveDebugArtifacts:false,debugDir:'unused',artifactDir:'unused',model:'synthetic'},artifact:{},sequence:0});
 assert.equal(calls.network,0);assert.equal(calls.filesystemWrites,0);assert.equal(output.status,200);
 return{payload:output.payload,calls};
}

if(process.argv[2]==='--visual-authority-worker'){
const cases=[
 {name:'OCR-only evidence cannot identify without visual match',input:{ocr:[ocr],visual:[]},mode:'unreadable',first:null},
 {name:'Conflicting OCR cannot replace visual candidate',input:{ocr:[ocr],visual:[visual]},mode:'embedding_only',first:visual.gv_id},
 {name:'Unavailable OCR cannot block visual result',input:{ocrError:true,visual:[visual]},mode:'embedding_only',first:visual.gv_id},
 {name:'Visual ordering and three-result cap preserved',input:{ocr:[ocr],visual:[visual,{...visual,gv_id:'FIXTURE_SECOND'},{...visual,gv_id:'FIXTURE_THIRD'},{...visual,gv_id:'FIXTURE_FOURTH'}]},mode:'embedding_only',first:visual.gv_id},
 {name:'No visual evidence produces retake',input:{ocr:[],visual:[]},mode:'unreadable',first:null},
];const results=[];
for(const c of cases){
 const actual=await invoke(path.join(D,rel),c.input);
 assert.equal(actual.calls.OCR,0);assert.equal(actual.calls.visual,1);assert.equal(actual.payload.mode,c.mode);
 assert.equal(actual.payload.candidates[0]?.gv_id??null,c.first);assert.ok(actual.payload.candidates.length<=3);
 assert.equal(actual.payload.ocr.available,false);assert.equal(actual.payload.ocr.parser_source,'disabled_for_identity');
 assert.equal(actual.payload.latency_ms.ocr_ms,null);
 results.push({name:c.name,pass:true,mode:actual.payload.mode,OCR_calls:actual.calls.OCR,visual_calls:actual.calls.visual});
}

 console.log(JSON.stringify({pass:true,cases:results,real_model_OCR_HTTP_filesystem_or_database_operations:0}));
}else{
 test('production scanner identity remains visual when OCR is exact,conflicting or unavailable',()=>{
  const env=Object.fromEntries(Object.entries(process.env).filter(([k])=>['SYSTEMROOT','WINDIR','PATH','PATHEXT','COMSPEC','TEMP','TMP','USERPROFILE','LOCALAPPDATA','APPDATA'].includes(k.toUpperCase())));
  const result=JSON.parse(execFileSync(process.execPath,['--experimental-vm-modules',fileURLToPath(import.meta.url),'--visual-authority-worker'],{env,encoding:'utf8',windowsHide:true,timeout:30000,maxBuffer:200000}));
  assert.equal(result.pass,true);assert.equal(result.cases.length,5);assert.ok(result.cases.every(x=>x.pass&&x.OCR_calls===0&&x.visual_calls===1));
 });
}

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import * as vm from 'node:vm';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');
const target='scripts/audits/market_listing_acquisition_dry_run_plan_v1.mjs';
const source=fs.readFileSync(path.join(root,target),'utf8');
const effects={database:0,filesystem:0,child:0,provider:0,console:0};
const deny=kind=>(()=>{effects[kind]++;throw Error('Forbidden formatter-fixture side effect: '+kind);});
const processFixture={env:{},argv:['node',path.join(root,'render-only-fixture.mjs')],cwd:()=>root,exitCode:0};
const context=vm.createContext({process:processFixture,console:{log:deny('console'),error:deny('console')},URL,Buffer});
const stubs={
 '../../backend/pricing/market_pipeline_database_config_v1.mjs':{marketPipelineDatabaseConfigV1:deny('database')},
 '../../backend/pricing/mee_runtime_artifacts_v1.mjs':{meeArtifactReferenceV1:deny('filesystem'),resolveMeeAuditRootV1:()=>path.join(root,'unused-owned-artifacts'),resolveMeeRuntimePathV1:deny('filesystem'),meeArtifactReadCandidatesV1:deny('filesystem')},
 'node:child_process':{execFileSync:deny('child')},
 'node:fs':{mkdirSync:deny('filesystem'),writeFileSync:deny('filesystem')},
 'node:path':{default:path},'node:url':{fileURLToPath},
 pg:{default:{Client:class{constructor(){deny('database')();}}}},
 '../../backend/pricing/market_listing_acquisition_dry_run_plan_v1.mjs':{DEFAULT_DAILY_CALL_CEILING:100,DEFAULT_DRY_RUN_TARGET_LIMIT:1,DEFAULT_MAX_RESULTS_PER_CALL:10,buildMarketListingAcquisitionDryRunPlanV1:deny('provider')},
};
const entry=new vm.SourceTextModule(source+'\nexport { renderMarkdown };\n',{context,identifier:target,initializeImportMeta:meta=>{meta.url=pathToFileURL(path.join(root,target)).href;},importModuleDynamically:()=>{throw Error('Dynamic formatter-fixture import refused');}});
const modules=new Map();await entry.link(spec=>{assert(Object.hasOwn(stubs,spec),'Unapproved formatter import '+spec);if(!modules.has(spec)){const values=stubs[spec];modules.set(spec,new vm.SyntheticModule(Object.keys(values),function(){for(const[k,v]of Object.entries(values))this.setExport(k,v);},{context,identifier:spec}));}return modules.get(spec);});await entry.evaluate({timeout:2000});
const freeze=value=>{if(value&&typeof value==='object'){Object.freeze(value);for(const child of Object.values(value))freeze(child);}return value;};
const inputs=[
 ['plain','Pikachu','Pikachu'],['pipe','Pikachu | Promo',String.raw`Pikachu \| Promo`],
 ['backslash',String.raw`path\card`,String.raw`path\\card`],
 ['backslash-pipe',String.raw`set\|foil`,String.raw`set\\\|foil`],
 ['two-backslashes-pipe',String.raw`set\\|foil`,String.raw`set\\\\\|foil`],
 ['trailing-backslash','card\\','card\\\\'],['leading-backslash','\\card','\\\\card'],
 ['adjacent-pipes','a||b',String.raw`a\|\|b`],
 ['unicode',String.raw`ピカチュウ\|雷`,String.raw`ピカチュウ\\\|雷`],
 ['apostrophe',"Farfetch'd","Farfetch'd"],['quotes','"Card"','"Card"'],['empty','',''],
 ['ordinary-punctuation','alpha-123 + [card]','alpha-123 + [card]'],
 ['mixed',String.raw`C:\cards\|Rare|`,String.raw`C:\\cards\\\|Rare\|`],
];
const cases=[];
for(const[name,input,expected]of inputs){
 const report=freeze({package_id:'synthetic-render-only',ready_for_acquisition_approval:false,package_fingerprint_sha256:'a'.repeat(64),request_manifest_hash_sha256:'b'.repeat(64),schema_migration_hash_sha256:'c'.repeat(64),summary:{planned_target_count:1,acquisition_request_count:1,planned_call_count:1,daily_call_ceiling:100,max_results_per_call:10,estimated_max_listing_envelope:10,estimated_day_count_at_ceiling:1,priority_counts:{synthetic:1},strategy_counts:{lookup:1}},acquisition_requests:[{ordinal:1,gv_id:'gv-fixture',strategy:'lookup',query_text:input}],findings:[]});
 const before=JSON.stringify(report);const rendered=entry.namespace.renderMarkdown(report);assert.equal(JSON.stringify(report),before,'Report JSON and fingerprint mutation');assert(rendered.includes(report.package_fingerprint_sha256)&&rendered.includes(report.request_manifest_hash_sha256)&&rendered.includes(report.schema_migration_hash_sha256));
 const actual=rendered.split('\n').find(line=>line.startsWith('| 1 | gv-fixture | lookup | '));const wanted=`| 1 | gv-fixture | lookup | ${expected} |`;cases.push({name,pass:actual===wanted,...(actual===wanted?{}:{actual,expected:wanted})});
}
assert.deepEqual(effects,{database:0,filesystem:0,child:0,provider:0,console:0});
const result={pass:cases.every(x=>x.pass),cases,source_sha256:createHash('sha256').update(source).digest('hex'),complete_actual_script_evaluated:true,test_only_export_adaptation:true,report_JSON_and_three_fingerprint_fields_unchanged:true,side_effects:effects,production_or_provider_operations:0};console.log(JSON.stringify(result));if(!result.pass)process.exitCode=1;

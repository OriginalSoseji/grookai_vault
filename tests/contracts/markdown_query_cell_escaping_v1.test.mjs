import assert from 'node:assert/strict';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import test from 'node:test';

test('actual acquisition report escapes backslashes and pipes without operations or fingerprint changes',()=>{
 const helper=fileURLToPath(new URL('../helpers/markdown_query_cell_vm_v1.mjs',import.meta.url));
 const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>['SYSTEMROOT','WINDIR','TEMP','TMP'].includes(name.toUpperCase())));
 const child=spawnSync(process.execPath,['--experimental-vm-modules','--no-warnings',helper],{cwd:path.dirname(helper),env,encoding:'utf8',timeout:15000,maxBuffer:1024*1024});
 assert.equal(child.status,0,child.stderr||child.stdout);const result=JSON.parse(child.stdout);assert.equal(result.pass,true);assert.equal(result.cases.length,14);assert(result.cases.every(row=>row.pass));assert.equal(result.complete_actual_script_evaluated,true);assert.equal(result.report_JSON_and_three_fingerprint_fields_unchanged,true);assert.deepEqual(result.side_effects,{database:0,filesystem:0,child:0,provider:0,console:0});
});

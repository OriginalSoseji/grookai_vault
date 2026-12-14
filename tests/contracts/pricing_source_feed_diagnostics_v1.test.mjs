import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../',import.meta.url));
test('source-feed publisher retains trust/status/lock authority and emits only finite safe failure diagnostics',()=>{
  const candidates=process.platform==='win32'
    ?[['python3',[]],['python',[]],['py',['-3']]]:[['python3',[]]];
  if(process.platform==='win32'&&process.env.LOCALAPPDATA)candidates.push([path.join(process.env.LOCALAPPDATA,'Programs','Python','Python313','python.exe'),[]]);
  const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>['PATH','SYSTEMROOT','WINDIR','PATHEXT','COMSPEC','USERPROFILE','LOCALAPPDATA','TEMP','TMP'].includes(key.toUpperCase())));
  let runtime;
  for(const [command,prefix] of candidates){
    const probe=spawnSync(command,[...prefix,'-I','-B','-c','import sys;assert sys.version_info>=(3,10)'],{env,cwd:root,encoding:'utf8',windowsHide:true,timeout:10000});
    if(probe.status===0){runtime=[command,prefix];break;}
  }
  assert.ok(runtime,'Python3.10+ is required;the privileged source-feed diagnostic tests must not be skipped.');
  const [command,prefix]=runtime;
  const result=spawnSync(command,[...prefix,'-I','-B',path.join(root,'tests/contracts/pricing_source_feed_diagnostics_test.py')],{env,cwd:root,encoding:'utf8',windowsHide:true,timeout:30000});
  assert.ifError(result.error);
  assert.equal(result.status,0,result.stderr);
  assert.match(result.stderr,/Ran 15 tests/);
  assert.match(result.stderr,/test_mutating_exception_args_cannot_turn_an_allowed_guard_into_secret_output/);
  assert.match(result.stderr,/test_historical_identifier_view_never_changes_literals_comments_or_other_names/);
  assert.match(result.stderr,/\nOK\s*$/);
});

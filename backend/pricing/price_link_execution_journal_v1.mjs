import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
const journals=new WeakSet();
export function assertPriceLinkExecutionJournalV1(journal){assert.ok(journals.has(journal),'Durable operator journal required');}

// Resolve existing ancestors before creating an attempt: a lexical outside path
// can enter released source through a symlink or Windows junction.
export function priceLinkExecutionOutputDirectoryV1(file,{repo}) {
  assert.ok(typeof file==='string'&&file.length>0,'Output directory required');
  const requested=path.resolve(file),lexical=path.relative(path.resolve(repo),requested);
  assert.ok(lexical==='..'||lexical.startsWith('..'+path.sep)||path.isAbsolute(lexical),'Keep execution artifacts outside released source');
  const source=fs.realpathSync.native(repo);
  const parent=fs.realpathSync.native(path.dirname(requested));
  assert.ok(fs.statSync(source).isDirectory()&&fs.statSync(parent).isDirectory(),'Source and output parent must be directories');
  const output=path.join(parent,path.basename(requested));
  const relative=path.relative(path.toNamespacedPath(source),path.toNamespacedPath(output));
  assert.ok(relative==='..'||relative.startsWith('..'+path.sep)||path.isAbsolute(relative),'Keep execution artifacts outside released source');
  // lstat also refuses a dangling final link; existsSync would miss it.
  let existing=false;
  try{fs.lstatSync(output);existing=true;}catch(error){if(error.code!=='ENOENT')throw error;}
  assert.ok(!existing,'Execution output must be a new directory');
  return output;
}

export function priceLinkExecutionErrorV1(error,secrets=[]) {
  let detail=String(error?.message??error);
  for(const secret of secrets.filter(v=>typeof v==='string'&&v.length>0).sort((a,b)=>b.length-a.length))detail=detail.split(secret).join('[redacted]');
  detail=detail.replace(/postgres(?:ql)?:\/\/[^\s"']+/gi,'[redacted database route]')
    .replace(/\b(?:sb_secret_|eyJhbGci)[A-Za-z0-9._-]+/g,'[redacted credential]');
  return {error_code:String(error?.code??'EXECUTION_FAILED').slice(0,80),error_detail:detail.slice(0,4000)};
}

// Operator-local SQLite persistence adds no canonical DB write or sequence call.
// Each run owns a new journal. Events cannot be updated/deleted through SQL.
export function createPriceLinkExecutionJournalV1(file,{runId,binding}) {
  assert.match(runId,/^[a-f0-9-]{36}$/);
  assert.ok(binding&&typeof binding==='object');
  const resolved=path.resolve(file);fs.mkdirSync(path.dirname(resolved),{recursive:true});
  const fd=fs.openSync(resolved,'wx',0o600);fs.closeSync(fd);
  const db=new DatabaseSync(resolved);
  db.exec(`pragma synchronous=FULL; pragma journal_mode=DELETE; pragma busy_timeout=5000;
    create table events(seq integer primary key,run_id text not null,event text not null,at text not null,
      data text not null,previous_hash text,event_hash text not null unique);
    create trigger no_event_update before update on events begin select raise(abort,'append_only_execution_journal'); end;
    create trigger no_event_delete before delete on events begin select raise(abort,'append_only_execution_journal'); end;`);
  const insert=db.prepare('insert into events(seq,run_id,event,at,data,previous_hash,event_hash)values(?,?,?,?,?,?,?)');
  let previous=null,sequence=0,closed=false,terminal=false;
  const append=(event,data={})=>{
    assert.ok(!closed&&!terminal,'Journal already closed/terminal');
    assert.match(event,/^[a-z][a-z0-9_]{0,63}$/);
    const body={seq:sequence+1,run_id:runId,event,at:new Date().toISOString(),data,previous_hash:previous};
    const digest=hash(body);insert.run(body.seq,runId,event,body.at,JSON.stringify(data),previous,digest);
    sequence++;previous=digest;return digest;
  };
  append('started',binding);
  const journal={
    file:resolved,runId,append,
    finish(outcome,data={}) {
      assert.ok(['success','failure','uncertain'].includes(outcome));
      const digest=append(outcome,data);terminal=true;return digest;
    },
    close(){if(!closed){db.close();closed=true;}},
  };
  Object.freeze(journal);journals.add(journal);return journal;
}

export function readPriceLinkExecutionJournalV1(file) {
  const db=new DatabaseSync(file,{readOnly:true});
  try {
    const rows=db.prepare('select *from events order by seq').all();let previous=null;
    assert.ok(rows.length&&rows[0].event==='started','Missing journal start');
    for(let i=0;i<rows.length;i++) {
      const r=rows[i],body={seq:r.seq,run_id:r.run_id,event:r.event,at:r.at,data:JSON.parse(r.data),previous_hash:r.previous_hash};
      assert.equal(r.seq,i+1);assert.equal(r.previous_hash,previous);assert.equal(hash(body),r.event_hash,'Journal checksum mismatch');previous=r.event_hash;
      assert.equal(r.run_id,rows[0].run_id,'Mixed journal runs');
      if(i<rows.length-1)assert.ok(!['success','failure','uncertain'].includes(r.event),'Event after terminal outcome');
    }
    return {events:rows.map(r=>({...r,data:JSON.parse(r.data)})),last_hash:previous,
      terminal:rows.length>0&&['success','failure','uncertain'].includes(rows.at(-1).event)};
  }finally{db.close();}
}

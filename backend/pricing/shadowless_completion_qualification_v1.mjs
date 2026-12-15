import assert from 'node:assert/strict';import fs from 'node:fs';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {SHADOWLESS_COMPLETION_REGISTRY_V1 as R,proposeShadowlessCompletionRowsV1,
  freezeShadowlessCompletionCandidateV1,assertShadowlessSourcePairV1} from './shadowless_completion_v1.mjs';
import {readShadowlessCompletionStateV1,SHADOWLESS_COMPLETION_AUDIT_ID_V1 as auditId} from './shadowless_completion_state_v1.mjs';
import {readWcdCompletionSchemaV1} from './wcd_completion_schema_v1.mjs';
import {assertExecuteCanonWriteV1} from '../lib/contracts/execute_canon_write_v1.mjs';

export const SHADOWLESS_COMPLETION_QUALIFICATION_DATABASE_V1='grookai_shadowless_completion_qualification_v1';
const version='SHADOWLESS_COMPLETION_QUALIFICATION_V1',draft=proposeShadowlessCompletionRowsV1();
const schema=JSON.parse(fs.readFileSync(new URL('../../docs/catalog/wcd_completion_v1/schema525.json',import.meta.url)));
const sorted=a=>[...a].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
const project=(r,keys)=>Object.fromEntries(keys.map(k=>[k,r[k]]));
const identityKeys=Object.keys(draft.identities[0]),mappingKeys=Object.keys(draft.mappings[0]);
const identityIds=new Set(draft.identities.map(i=>i.id)),mappingIds=new Set(draft.mappings.map(m=>String(m.id)));
async function ownedIdle(c){
  assert.equal(c.connectionParameters?.host,'127.0.0.1','SHADOWLESS_LITERAL_LOOPBACK_REQUIRED');
  assert.equal(c.connectionParameters?.database,SHADOWLESS_COMPLETION_QUALIFICATION_DATABASE_V1,'SHADOWLESS_OWNED_DATABASE_REQUIRED');
  assert.ok(c.connection&&typeof c.connection.once==='function','SHADOWLESS_NATIVE_PG_REQUIRED');let status;const ready=m=>{status=m.status;};c.connection.once('readyForQuery',ready);
  try{await c.query('select 1 as shadowless_idle_probe');}finally{c.connection.removeListener('readyForQuery',ready);}
  assert.equal(status,'I','SHADOWLESS_CONNECTION_MUST_BE_IDLE');assert.equal((await c.query('select count(*)::int n from auth.users')).rows[0].n,0);
}
function audit(p){return {id:auditId,source:version,status:'processed',notes:'Owned qualification only:100 existing Shadowless identities and100 exact parent-provider links. No existing card,printing,review,image,owner or price mutation.',payload:{version,qualification_only:true,registry_fingerprint:R.fingerprint,candidate_fingerprint:p.fingerprint,identity_inserts:100,mapping_inserts:100,production_execution_supported:false}};}
function inserted(s){return {identities:sorted(s.identities),mappings:sorted(s.mapping_id_collisions),audit:s.audit};}
function assertFresh(s){for(const t of R.targets){const p=s.source_products.find(p=>p.product_id===t.product_id),q=s.source_quotes.find(q=>q.product_id===t.product_id&&q.subtype_name===t.source_subtype);assertShadowlessSourcePairV1(p,q,s.source_run,s.source_artifacts.find(a=>a.id===q.source_artifact_id),{now:Date.now()});}}
function assertAfter(s,p,expectedAfter){
  assert.equal(s.identities.length,100);assert.equal(s.mapping_id_collisions.length,100);assert.equal(s.audit.length,1);
  assert.deepEqual(sorted(s.identities.map(r=>project(r,identityKeys))),sorted(draft.identities),'SHADOWLESS_EXACT_IDENTITIES_REQUIRED');
  assert.deepEqual(sorted(s.mapping_id_collisions.map(r=>project(r,mappingKeys))),sorted(draft.mappings),'SHADOWLESS_EXACT_MAPPINGS_REQUIRED');
  assert.deepEqual(project(s.audit[0],Object.keys(audit(p))),audit(p),'SHADOWLESS_EXACT_RAW_AUDIT_REQUIRED');
  // Reconstruct only our201 inserted rows. Every other before fact stays bound.
  const before={...s};for(const k of ['identities','identity_uuid_collisions','global_identity_hash_matches'])before[k]=s[k].filter(i=>!identityIds.has(i.id));
  for(const k of ['mapping_id_collisions','active_source_mappings','prior_provider_mappings'])before[k]=s[k].filter(m=>!mappingIds.has(String(m.id)));
  before.audit=s.audit.filter(a=>a.id!==auditId);
  assert.equal(freezeShadowlessCompletionCandidateV1(before,{observedAt:p.observed_at}).fingerprint,p.fingerprint,'SHADOWLESS_FROZEN_BEFORE_CHANGED');
  if(expectedAfter)assert.deepEqual(inserted(s),expectedAfter,'SHADOWLESS_INSERTED_FULL_ROWS_CHANGED');return inserted(s);
}
async function checkSchema(c){assert.deepEqual(await readWcdCompletionSchemaV1(c),schema,'SHADOWLESS_SCHEMA_OR_SECURITY_CHANGED');}

// Only the explicitly named owned loopback laboratory is executable here.
// Production and authenticated founder execution remain unsupported.
export async function qualifyShadowlessCompletionTransactionV1(c,{mode='rollback',independentClient=null,frozenBefore=null,expectedAfter=null,beforeCommit=async()=>{}}={}){
  assert.ok(['rollback','commit','readback'].includes(mode));await ownedIdle(c);
  if(mode==='commit')assert.ok(independentClient,'SHADOWLESS_INDEPENDENT_READBACK_REQUIRED');
  if(independentClient){assert.notEqual(independentClient,c,'SHADOWLESS_INDEPENDENT_READBACK_REQUIRED');await ownedIdle(independentClient);}
  const r={version,mode,qualification_only:true,production_writes:0,production_execution_supported:false,automatic_retry_allowed:false,commit_attempted:false,committed:false,commit_uncertain:false};let begun=false;
  try{await c.query('begin isolation level serializable'+(mode==='readback'?' read only':''));begun=true;await c.query("set local lock_timeout='5s'");
    if(mode!=='readback')await c.query('lock table public.raw_imports,public.card_print_identity,public.external_mappings in share row exclusive mode');
    await checkSchema(c);const initial=await readShadowlessCompletionStateV1(c);assertFresh(initial);
    const before=initial.identities.length===0&&initial.mapping_id_collisions.length===0&&initial.audit.length===0;r.before=before?'before':'exact';
    let p;if(before){assert.notEqual(mode,'readback','SHADOWLESS_DURABLE_OUTCOME_ABSENT');p=freezeShadowlessCompletionCandidateV1(initial,{observedAt:frozenBefore?.observed_at??new Date().toISOString()});if(frozenBefore)assert.deepEqual(p,frozenBefore,'SHADOWLESS_PLAN_CHANGED');}
    else{assert.ok(frozenBefore&&expectedAfter,'SHADOWLESS_ORIGINAL_PLAN_AND_FULL_AFTER_REQUIRED');p=frozenBefore;const {fingerprint,...body}=p;assert.equal(hash(body),fingerprint);assertAfter(initial,p,expectedAfter);}
    r.frozen_before=p;
    if(before){const a=audit(p);await assertExecuteCanonWriteV1({execution_name:'shadowless_completion_qualification_v1',payload_snapshot:{registry_fingerprint:R.fingerprint,candidate_fingerprint:p.fingerprint},contract_assertions:[],write_target:c,audit_target:c,ledger_target:c,transaction_control:'external',source_worker:version,
      proofs:[{contract_name:'SHADOWLESS_COMPLETION_CANDIDATES_V1',async run(client){await checkSchema(client);assertAfter(await readShadowlessCompletionStateV1(client),p);return {ok:true};}}],
      async write(client){try{
        const counts={};counts.raw_imports=(await client.query('insert into public.raw_imports(id,source,status,notes,payload)values($1::bigint,$2,$3,$4,$5::jsonb)',[a.id,a.source,a.status,a.notes,JSON.stringify(a.payload)])).rowCount;
        for(const [table,records,keys]of [['card_print_identity',draft.identities,identityKeys],['external_mappings',draft.mappings,mappingKeys]]){const cols=keys.join(',');counts[table]=(await client.query('insert into public.'+table+'('+cols+')select '+cols+' from jsonb_populate_recordset(null::public.'+table+',$1::jsonb)',[JSON.stringify(records)])).rowCount;}
        assert.deepEqual(counts,{raw_imports:1,card_print_identity:100,external_mappings:100});r.local_writes=counts;
      }catch(e){r.primary_write_error={code:e.code,message:String(e.message).split('\n')[0]};throw e;}}});
    }else r.local_writes={};
    r.expected_after=assertAfter(await readShadowlessCompletionStateV1(c),p,expectedAfter);await beforeCommit(r);await checkSchema(c);const final=await readShadowlessCompletionStateV1(c);assertFresh(final);assertAfter(final,p,r.expected_after);
    if(mode==='commit'){r.commit_attempted=true;assert.equal((await c.query('commit')).command,'COMMIT');begun=false;r.committed=true;}
    else{assert.equal((await c.query('rollback')).command,'ROLLBACK');begun=false;r.rollback_proven=true;}
    const reader=independentClient??c;await reader.query('begin isolation level repeatable read read only');try{await checkSchema(reader);const durable=await readShadowlessCompletionStateV1(reader);
      if(mode==='commit'||!before){assertAfter(durable,p,r.expected_after);r.readback='exact';}
      else{assert.equal(durable.audit.length,0);assert.equal(freezeShadowlessCompletionCandidateV1(durable,{observedAt:p.observed_at}).fingerprint,p.fingerprint);r.readback='before';}
    }finally{await reader.query('rollback');}r.passed=true;return r;
  }catch(e){if(r.commit_attempted&&!r.committed){r.committed=null;r.commit_uncertain=true;}else if(begun){try{assert.equal((await c.query('rollback')).command,'ROLLBACK');r.rollback_proven=true;}catch{r.rollback_proven=false;}}e.qualification_result=r;throw e;}
}

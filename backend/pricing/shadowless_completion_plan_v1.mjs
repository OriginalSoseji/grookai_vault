import assert from 'node:assert/strict';import fs from 'node:fs';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {SHADOWLESS_COMPLETION_REGISTRY_V1 as R,proposeShadowlessCompletionRowsV1,freezeShadowlessCompletionCandidateV1} from './shadowless_completion_v1.mjs';
import {SHADOWLESS_COMPLETION_AUDIT_ID_V1 as auditId} from './shadowless_completion_state_v1.mjs';
export const SHADOWLESS_COMPLETION_PLAN_V1='SHADOWLESS_COMPLETION_PLAN_V1';
const schema=JSON.parse(fs.readFileSync(new URL('../../docs/catalog/wcd_completion_v1/schema525.json',import.meta.url)));
const rows=a=>[...a].sort((a,b)=>String(a.id).localeCompare(String(b.id)));
const same=(a,b,why)=>assert.equal(hash(a),hash(b),why),project=(r,keys)=>Object.fromEntries(keys.map(k=>[k,r[k]]));
const draft=proposeShadowlessCompletionRowsV1(),identityKeys=Object.keys(draft.identities[0]),mappingKeys=Object.keys(draft.mappings[0]);
export function assertShadowlessCompletionSchemaV1(value){assert.deepEqual(value,schema,'SHADOWLESS_SCHEMA_OR_SECURITY_CHANGED');}
export function freezeShadowlessCompletionPlanV1({state,schema:actualSchema,observedAt}){
  assertShadowlessCompletionSchemaV1(actualSchema);assert.equal(state.audit.length,0,'SHADOWLESS_AUDIT_COLLISION');
  const candidate=freezeShadowlessCompletionCandidateV1(state,{observedAt});
  const audit={id:auditId,source:'SHADOWLESS_COMPLETION_V1',status:'processed',notes:'100 existing verified Shadowless identity backfills and100 exact provider links. No parent,printing,review,image,owner,price or schema mutation.',payload:{version:SHADOWLESS_COMPLETION_PLAN_V1,registry_fingerprint:R.fingerprint,candidate_fingerprint:candidate.fingerprint,source_fingerprint:candidate.source_state_sha256,protected_fingerprint:candidate.protected_state_sha256,identity_inserts:100,parent_mapping_inserts:100}};
  const p={version:SHADOWLESS_COMPLETION_PLAN_V1,project_ref:R.project_ref,registry_fingerprint:R.fingerprint,observed_at:observedAt,state_before:state,schema:actualSchema,candidate,identities:draft.identities,mappings:draft.mappings,audit,expected:{identity_inserts:100,parent_mapping_inserts:100,raw_inserts:1}};
  return {...p,fingerprint:hash(p)};
}
export function assertShadowlessCompletionPlanV1(p){const{fingerprint,...body}=p;assert.equal(hash(body),fingerprint,'SHADOWLESS_FROZEN_PLAN_CHANGED');same(p,freezeShadowlessCompletionPlanV1({state:p.state_before,schema:p.schema,observedAt:p.observed_at}),'SHADOWLESS_PLAN_DERIVATION_CHANGED');return p;}
export function shadowlessCompletionAuditV1(p,authority){const a=structuredClone(p.audit);a.payload.execution_authority=structuredClone(authority);return a;}
export function classifyShadowlessCompletionStateV1(p,s,authority,{historical=false,expectedAfter=null}={}){
  assertShadowlessCompletionPlanV1(p);
  if(s.identities.length===0&&s.mapping_id_collisions.length===0&&s.audit.length===0){
    if(historical){for(const k of ['parents','printings','reviews','native_parent_projections','identity_aliases','prior_provider_mappings','prior_printing_mappings'])same(s[k],p.state_before[k],'SHADOWLESS_HISTORICAL_BEFORE_DRIFT:'+k);}
    else same(freezeShadowlessCompletionCandidateV1(s,{observedAt:p.observed_at}),p.candidate,'SHADOWLESS_FROZEN_BEFORE_DRIFT');
    return 'before';
  }
  assert.equal(s.identities.length,100);assert.equal(s.mapping_id_collisions.length,100);assert.equal(s.audit.length,1);
  same(rows(s.identities.map(r=>project(r,identityKeys))),rows(p.identities),'SHADOWLESS_INSERTED_IDENTITIES_CHANGED');
  same(rows(s.mapping_id_collisions.map(r=>project(r,mappingKeys))),rows(p.mappings),'SHADOWLESS_INSERTED_MAPPINGS_CHANGED');
  const a=shadowlessCompletionAuditV1(p,authority);same(project(s.audit[0],Object.keys(a)),a,'SHADOWLESS_EXECUTION_AUDIT_CHANGED');
  // The original table defaults use one real transaction timestamp. Do not
  // fabricate synced_at or discard database-generated fields from readback.
  const time=s.audit[0].ingested_at;assert.ok(Number.isFinite(Date.parse(time)));assert.equal(s.audit[0].processed_at,null);
  for(const i of s.identities){assert.equal(i.created_at,time);assert.equal(i.updated_at,time);}
  for(const m of s.mapping_id_collisions)assert.equal(m.synced_at,time);
  const identityIds=new Set(p.identities.map(i=>i.id)),mappingIds=new Set(p.mappings.map(m=>String(m.id))),before={...s};
  for(const k of ['identities','identity_uuid_collisions','global_identity_hash_matches'])before[k]=s[k].filter(i=>!identityIds.has(i.id));
  for(const k of ['mapping_id_collisions','active_source_mappings','prior_provider_mappings'])before[k]=s[k].filter(m=>!mappingIds.has(String(m.id)));
  before.audit=[];
  if(historical){
    for(const k of ['parents','printings','reviews','native_parent_projections','identity_aliases','prior_provider_mappings','prior_printing_mappings'])same(before[k],p.state_before[k],'SHADOWLESS_HISTORICAL_PROTECTED_DRIFT:'+k);
    for(const k of ['identities','identity_uuid_collisions','global_identity_hash_matches','mapping_id_collisions','active_source_mappings','active_printing_mappings'])assert.equal(before[k].length,0,'SHADOWLESS_HISTORICAL_COLLISION:'+k);
  }else same(freezeShadowlessCompletionCandidateV1(before,{observedAt:p.observed_at}),p.candidate,'SHADOWLESS_PROTECTED_OR_SOURCE_DRIFT');
  const full={identities:rows(s.identities),mappings:rows(s.mapping_id_collisions),audit:s.audit};if(expectedAfter)same(full,expectedAfter,'SHADOWLESS_FULL_INSERTED_ROWS_CHANGED');return 'exact';
}

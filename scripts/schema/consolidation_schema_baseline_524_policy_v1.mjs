import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';

export const VERSION='CONSOLIDATION_SCHEMA_BASELINE_524_V1';
export const BINDING_SHA256='6deb06e5595390d0733de8c4b0a731d70b781599e0d19c717a6f7d69d2d728dc';
export const PROJECT='ycdxbpibncqcchqiihfz';
export const SCHEMAS=Object.freeze(['public','grookai_square','grookai_inventory','grookai_vendor_pricing']);
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');

export function validateInvocation(args,base){
 assert.equal(args.length,2,'exact_audit_arguments_required');
 assert.equal(args[0],'AuditLinkedSchema','audit_only_no_prepush');
 assert.match(args[1],/^--out-dir=/,'bounded_output_required');
 const out=args[1].slice('--out-dir='.length).replaceAll('\\','/');
 assert.ok(out.startsWith(base+'/qualification/'),'output_outside_qualification');
 assert.match(out.slice((base+'/qualification/').length),/^baseline-524-gate-[a-z0-9-]{1,60}$/,'bounded_new_output_required');
 assert.equal(fs.existsSync(out),false,'output_must_be_new');return out;
}
export function verifyPin(pin){
 assert.equal(fs.lstatSync(pin.path).isFile(),true,'regular_pinned_file_required');
 assert.equal(sha256(fs.readFileSync(pin.path)),pin.sha256,'changed_proof:'+pin.path);
}
export function validateHistory(actual,expected){
 assert.equal(Object.keys(expected).length,524,'binding_requires_exact524');
 assert.deepEqual(Object.keys(actual).sort(),Object.keys(expected).sort(),'history_extra_or_missing');
 assert.deepEqual(actual,expected,'historical_source_changed');
 assert.equal(new Set(Object.keys(expected).map(n=>n.match(/^\d+/)[0])).size,524,'duplicate_history_id');
}
export function validateLedger(rows,history){
 assert.deepEqual(rows.map(r=>r.version),Object.keys(history).sort().map(n=>n.match(/^\d+/)[0]),'ledger_not_exact524');
}
export function validateSession(session,tlsAuthorized){
 assert.equal(tlsAuthorized,true,'verified_tls_required');assert.equal(session.database,'postgres','wrong_database');
 assert.equal(session.read_only,'on','transaction_not_read_only');assert.equal(session.default_read_only,'on','default_not_read_only');
}
export function validateRoute(owner){
 assert.equal(owner.SUPABASE_URL,'https://'+PROJECT+'.supabase.co','wrong_project');
 const u=new URL(owner.SUPABASE_DB_URL);assert.ok(['postgres:','postgresql:'].includes(u.protocol));
 assert.equal(u.hostname,'db.'+PROJECT+'.supabase.co','wrong_database_project');
 assert.ok(!u.port||u.port==='5432');assert.equal(u.pathname,'/postgres');assert.equal(u.search,'','connection_overrides_forbidden');assert.equal(u.hash,'');
 assert.equal(decodeURIComponent(u.username),'postgres');assert.ok(u.password,'managed_password_required');return u;
}
export function validateEnvironment(env){
 assert.notEqual(env.NODE_TLS_REJECT_UNAUTHORIZED,'0','insecure_tls_environment');
 for(const k of ['SUPABASE_DB_URL','SUPABASE_DB_PASSWORD','DATABASE_URL','POSTGRES_URL','PGHOST','PGPORT','PGPASSWORD','PGSERVICE','PGOPTIONS','PGSSLMODE','PGSSLROOTCERT'])assert.equal(env[k],undefined,'target_or_credential_override:'+k);
}
export function validateLab(db,network,relay,binding){
 assert.equal(db.Id,binding.database.id,'different_lab_id');assert.equal(db.Image,binding.database.image_id,'different_lab_image');
 assert.equal(db.Created,binding.database.created,'different_lab_creation');assert.equal(db.State.Running,true,'lab_not_running');
 assert.deepEqual(Object.keys(db.NetworkSettings.Networks),[binding.projectName],'lab_network_changed');
 assert.equal(network.Internal,true,'internal_network_required');assert.equal(network.Name,binding.projectName);assert.equal(network.Labels['grookai.consolidation.owner'],binding.projectName,'unowned_network');
 for(const bindings of Object.values(relay.NetworkSettings.Ports))for(const port of bindings)assert.equal(port.HostIp,'127.0.0.1','nonloopback_relay');
 assert.deepEqual(db.Mounts.map(m=>({type:m.Type,name:m.Name??null,source:m.Source,destination:m.Destination})),binding.database.mounts.map(m=>({type:m.type,name:m.name??null,source:m.source,destination:m.destination})),'lab_mounts_changed');
}
export function validateLocalState(state,binding){
 for(const [k,v] of Object.entries(binding.expectedLocalState))assert.equal(state[k],v,'local_state_changed:'+k);
 validateLedger(state.ledger.map(version=>({version})),binding.history);
}
export function requireParity(diffs,securityLocal,securityRemote){
 assert.deepEqual(Object.keys(diffs).sort(),[...SCHEMAS].sort(),'four_schema_scope_required');
 for(const [schema,sql] of Object.entries(diffs))assert.equal(sql.trim(),'','schema_difference:'+schema);
 assert.deepEqual(securityLocal,securityRemote,'security_difference');
}
export function validateOriginalGate(text,expected){
 const restored=text.replace(/^  \[switch\]\$ConsolidationSchemaBaseline524V1,\r?\n/m,'').replace(/# BEGIN CONSOLIDATION_SCHEMA_BASELINE_524_V1\r?\n[\s\S]*?# END CONSOLIDATION_SCHEMA_BASELINE_524_V1\r?\n\r?\n/,'');
 assert.equal(sha256(restored),expected,'existing_gate_behavior_changed');
}

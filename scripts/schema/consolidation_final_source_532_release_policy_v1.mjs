import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as prior from './consolidation_release_525_to531_policy_v1.mjs';
export {PROJECT,BASE,SCHEMAS,READONLY_STARTUP_OPTIONS,sha,verifyPin,ledger,localQualification,cliEnvironment,cliArguments,cliTransport,validateRoute,validateSession} from './consolidation_release_525_to531_policy_v1.mjs';

export const VERSION='CONSOLIDATION_FINAL_SOURCE_532_RELEASE_V1';
export const SCOPE_ID='CONSOLIDATION_FINAL_532_PREPUSH_ADMISSION_AND_READONLY_QUALIFICATION_SCOPE_REVIEW_V1';
export const AUTH_SHA='3fa78889ab884b1b619c3d0831006fa570e1f16f8a1eeca9ced730b90fca1b63';
export const SCOPE_SHA='f919a00ed397e34628b728d4f6a57120e1322b178b457262f80bcbeb2f8bbf56';
export const REVIEW_SHA='8f11622c54d374748d7524fb75e710495588d10cf2d933a1e36e70364226529f';
export const WALL_FILE='20261202195500_wall_private_section_read_boundary_v1.sql';
export const WALL_SHA='6f0055a88d99e7fdc599b26d48a6f4afc374f8a874312496902455859de4ff90';
export const RETAINED_QUARANTINE=Object.freeze({'20260323221422_remote_schema.sql':'a5c2ff839ef05292abaef8b186aa2881d28b281142a5d1ed7eca6fc9e6aee537','20261005150000_vendor_receipt_delivery_v1.sql':'b23a47b9892a5a2ccfc65f9fb81b350496ba560baaaab0ac8cd961d6eb2da84d'});
export const EXACT_IDS=Object.freeze([...prior.EXACT_IDS,'20261202195500']);
export const ATTEMPT_DIR=prior.BASE+'/qualification/final532-prepush-release-20261203-v1/approved-single-use-attempt-v1';
export const SOURCE_PATHS=Object.freeze(['scripts/migration_preflight_final532_release_strict.ps1','scripts/schema/consolidation_final_source_532_release_policy_v1.mjs','scripts/schema/verify_consolidation_final_source_532_release_v1.mjs','scripts/schema/consolidation_final_source_532_release_v1.json','tests/contracts/consolidation_final_source_532_release_v1.test.mjs','docs/contracts/CONSOLIDATION_FINAL_SOURCE_532_RELEASE_V1.md','docs/GROOKAI_RULEBOOK.md','docs/CONTRACT_INDEX.md']);
export const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
export function pinned(p){prior.verifyPin(p);return read(p.path);}
export function invocation(args){
 assert.equal(args[0],'PrePush','prepush_only_no_audit_or_apply');assert.equal(args.length,3,'exact_three_arguments_required');
 const value=(args[1]??'').replaceAll('\\','/');
 assert.match(value,new RegExp('^--out-dir='+prior.BASE+'/qualification/final532-release-prepush-gate-[a-z0-9-]{1,60}$'),'fixed_new_output_required');
 assert.equal(args[2],'--expected-ids='+EXACT_IDS.join(','),'exact_seven_expected_ids_required');
 const out=value.slice(10);assert.equal(fs.existsSync(out),false,'output_must_be_new');return{phase:args[0],out};
}
export function validateEnvironment(env){
 prior.validateEnvironment(env);
 for(const k of ['NODE_OPTIONS','NODE_EXTRA_CA_CERTS','SUPABASE_ACCESS_TOKEN','PGDATABASE','PGUSER','PGSSLCERT','PGSSLKEY','PGSERVICEFILE','PGPASSFILE'])assert.equal(env[k],undefined,'runtime_or_target_override:'+k);
}
export function scopeAuthorization(binding){
 assert.equal(binding.ownerAuthorization.sha256,AUTH_SHA,'different_owner_authorization');const auth=pinned(binding.ownerAuthorization);
 assert.equal(auth.approved,true);assert.equal(auth.id,SCOPE_ID);assert.equal(auth.approved_review.sha256,REVIEW_SHA);prior.verifyPin(auth.approved_review);
 assert.equal(binding.proposal.sha256,SCOPE_SHA);const scope=pinned(binding.proposal);assert.deepEqual(auth.approved_scope,binding.proposal);assert.equal(scope.id,SCOPE_ID);assert.equal(scope.canonical_project,prior.PROJECT);
 assert.equal(scope.qualified_source_base,'4979bc10c7e93e887d834b2f5f3c0d66fb8875b6');assert.equal(scope.qualified_source_tree,'cfcdcef1a84000e4b6a27fd7b733a3a8c2fdce1c');
 assert.deepEqual(scope.permitted_new_source_paths,[...SOURCE_PATHS].slice(0,6));assert.deepEqual(scope.bounded_existing_document_additions,['docs/GROOKAI_RULEBOOK.md: one named release entry','docs/CONTRACT_INDEX.md: one versioned release contract entry']);
 assert.equal(scope.all_customer_code_all532_migrations_original_default_524_531_532_and_current_final_readonly_gates_and_all_consumed_receipts_unchanged,true);assert.equal(scope.existing_hooks_unchanged_normal_shipcheck_and_LFS_enforcement_retained,true);assert.equal(scope.existing_current_audit_is_consumed_not_reusable,true);
 const payload=pinned(auth.approved_payload);assert.equal(payload.source_commit,scope.qualified_source_base);assert.equal(payload.source_tree,scope.qualified_source_tree);assert.deepEqual(payload.approved_scope,binding.proposal);
 assert.equal(Object.keys(payload.baseline_history_receipt).length,525);assert.equal(Object.keys(payload.all532_migration_hashes).length,532);assert.deepEqual(Object.keys(payload.pending_exact_seven).map(n=>n.match(/^\d+/)[0]),EXACT_IDS);assert.deepEqual(payload.pending_exact_seven,scope.exact_pending_seven);
 assert.deepEqual(binding.pending,payload.pending_exact_seven);assert.deepEqual(binding.baselineMigrations,payload.baseline_history_receipt);assert.deepEqual(binding.frozenProductSource,{head:scope.qualified_source_base,tree:scope.qualified_source_tree});assert.deepEqual(binding.priorGateInputs,payload.prior_gate_inputs);
 assert.equal(payload.historical_successful_readonly_scope_and_consumed_attempt.is_consumed,true);assert.notEqual(payload.historical_readonly_authorization.sha256,AUTH_SHA);
 assert.equal(auth.production_writes_or_application_or_activation_or_deployment_or_remote_control_authority,false);assert.equal(auth.source_publication_or_final_owner_review_or_mobile_authority,false);
 assert.deepEqual(auth.limits,scope.conditional_readonly_limits);assert.equal(auth.limits.phase,'PrePush only with exact seven expected IDs;no apply');assert.equal(auth.limits.overall_attempts_maximum,1);assert.equal(auth.limits.node_metadata_connections_maximum,1);assert.equal(auth.limits.official_CLI_dry_run_invocations_maximum,1);assert.equal(auth.limits.dedicated_TLS_probes,0);assert.equal(auth.limits.implicit_retries,0);return{auth,scope};
}
export function inventory(actual,binding,old){
 assert.equal(binding.version,VERSION);assert.equal(binding.project,prior.PROJECT);assert.equal(binding.baseline,525);assert.equal(binding.target,532);
 assert.equal(binding.productionApplyAuthority,false);assert.equal(binding.prePushAdmitted,true);assert.equal(binding.releaseQualified,false);
 assert.deepEqual(Object.keys(binding.pending).map(n=>n.match(/^\d+/)[0]),EXACT_IDS);assert.equal(binding.pending[WALL_FILE],WALL_SHA);
 assert.deepEqual(binding.baselineMigrations,{...old.history,...old.price});
 assert.deepEqual(binding.pending,{...old.pending,[WALL_FILE]:WALL_SHA});
 const rest={...actual};assert.equal(rest[WALL_FILE],WALL_SHA,'wall_payload_changed_or_missing');delete rest[WALL_FILE];
 const baseline=prior.inventory(rest,old);assert.equal(Object.keys(actual).length,532);assert.deepEqual(actual,{...baseline,...binding.pending});return baseline;
}
export function directoryInventory(directory,binding){
 assert.deepEqual(binding.retainedQuarantine,RETAINED_QUARANTINE,'retained_quarantine_binding_changed');
 const names=Object.keys({...binding.baselineMigrations,...binding.pending}).sort();
 assert.deepEqual(fs.readdirSync(directory).sort(),[...names,'_quarantine'].sort(),'unknown_or_missing_migration_directory_entry');
 const actual={};for(const name of names){const f=path.join(directory,name),s=fs.lstatSync(f);assert.ok(s.isFile()&&!s.isSymbolicLink(),'regular_migration_file_required');actual[name]=prior.sha(fs.readFileSync(f));}
 const dir=path.join(directory,'_quarantine'),s=fs.lstatSync(dir);assert.ok(s.isDirectory()&&!s.isSymbolicLink(),'retained_quarantine_directory_required');
 assert.deepEqual(fs.readdirSync(dir).sort(),Object.keys(RETAINED_QUARANTINE).sort(),'unknown_or_missing_quarantine_entry');
 for(const[name,sha256]of Object.entries(RETAINED_QUARANTINE))prior.verifyPin({path:path.join(dir,name),sha256});
 return actual;
}
export function protectedInputs(binding,root){
 const {auth}=scopeAuthorization(binding);const payload=pinned(auth.approved_payload);
 assert.deepEqual(binding.priorGateInputs,payload.prior_gate_inputs);assert.ok(binding.priorGateInputs.length>=20);for(const p of binding.priorGateInputs)prior.verifyPin({path:root+'/'+p.path,sha256:p.sha256});
 const expected=payload.original_ten_protected_inputs.map(p=>({path:p.path.replaceAll('\\','/').slice(payload.source_root.replaceAll('\\','/').length+1),sha256:p.sha256}));
 assert.equal(expected.length,10);assert.deepEqual(binding.protectedInputs,expected);
 for(const p of expected)prior.verifyPin({path:root+'/'+p.path,sha256:p.sha256});
 assert.equal(binding.originalBinding.path,'scripts/schema/consolidation_release_525_to531_v1.json');
 prior.verifyPin({path:root+'/'+binding.originalBinding.path,sha256:binding.originalBinding.sha256});
 prior.originalGate(fs.readFileSync(root+'/scripts/migration_preflight_strict.ps1'));
 return read(root+'/'+binding.originalBinding.path);
}
export function wallFacts({fresh,http,data,parity,orders}){
 for(const name of ['pass','localOnly','original531LedgerRowsExact','allRetainedSyntheticRowsExact','officialDryRunExactOne','officialApplyAndNoop','freshEmptyPrefixReset','originalTwoPrerequisites'])assert.equal(fresh[name],true,'fresh_proof_missing:'+name);
 assert.equal(fresh.labMigrationCount,532);assert.equal(fresh.productionConnections,0);assert.equal(fresh.includeAllUsed,false);
 assert.equal(http.acceptance_pass,true);assert.equal(http.real_gotrue_sessions,2);assert.equal(http.checks,32);assert.equal(http.cases.length,32);assert.ok(http.cases.every(c=>c.pass===true));assert.deepEqual(http.findings,[]);
 assert.equal(data.pass,true);assert.equal(data.before.relations.length,457);assert.equal(data.original531ledger_rows_exact,true);assert.equal(data.target_ledger,532);assert.equal(data.official_cli_upgrade_and_noop,true);
 assert.equal(parity.pass,true);assert.equal(parity.fullFourSchemaZeroDiff,true);assert.equal(parity.fullSecurityExact,true);assert.equal(parity.productionConnections,0);
 assert.equal(orders.pass,true);assert.equal(orders.allFourSchemaZeroDiff,true);assert.equal(orders.fullRaw2659SecurityRecordsExact,true);assert.equal(orders.productionOperations,0);
 for(const q of [parity,orders]){assert.deepEqual(Object.keys(q.schemaDiffs).sort(),[...prior.SCHEMAS].sort());for(const p of Object.values(q.schemaDiffs)){assert.equal(p.bytes,0);prior.verifyPin(p.file);assert.equal(fs.readFileSync(p.file.path).length,0);}}
}
export function local532Qualification(binding,old){
 const q=pinned(binding.local532Qualification);assert.equal(q.pass,true);assert.equal(q.project,'consol-wall532-20261202-v1');assert.equal(q.productionConnections,0);assert.equal(q.noResetsReapplicationsOrNormalizations,true);
 assert.deepEqual(q.migrationHashes,{...binding.baselineMigrations,...binding.pending});assert.deepEqual(q.ownerAuthorization,binding.ownerAuthorization);
 assert.deepEqual(q.prior531Qualification,old.localQualification);prior.localQualification(pinned(q.prior531Qualification),old);
 const component=pinned(q.WallComponent);assert.equal(component.pass_local_component,true);assert.equal(component.protected_relation_count,457);
 for(const name of ['official_fresh_replay_reset_apply_noop','official_read_export','genuine_second_replay531_baseline','raw_baseline_security_exact_before_Auth','real_two_Auth_sessions_and32checks_after_official_upgrade','protected_data_and_exact_ledger_append','four_schema_zero_diff_and2659_security_exact'])prior.verifyPin(component[name]);
 assert.deepEqual(q.officialReplay,component.official_fresh_replay_reset_apply_noop);assert.deepEqual(q.officialExport,component.official_read_export);
 const exported=pinned(q.officialExport);assert.equal(exported.pass,true);assert.equal(exported.externalLocalCandidateLedger,532);assert.equal(exported.productionConnections,0);assert.equal(exported.generatedSqlExecuted,false);assert.equal(exported.historyRepairRequested,false);assert.equal(exported.allRetainedRowsAndLedgerUnchanged,true);
 assert.deepEqual(q.realAuthUpgrade,component.real_two_Auth_sessions_and32checks_after_official_upgrade);assert.deepEqual(q.protectedData,component.protected_data_and_exact_ledger_append);assert.deepEqual(q.schemaParity,component.four_schema_zero_diff_and2659_security_exact);
 const replay=pinned(q.officialReplay);assert.equal(replay.pass_official_local_replay,true);for(const s of replay.steps){assert.equal(s.exit_code,0);assert.equal(s.stop,null);prior.verifyPin(s.log);}
 wallFacts({fresh:pinned(replay.official_proof),http:pinned(q.realAuthUpgrade),data:pinned(q.protectedData),parity:pinned(q.schemaParity),orders:pinned(q.bothOrders)});
 for(const name of ['databaseBinding','currentLocalState','final532Catalog','final532Security'])prior.verifyPin(q[name]);
 assert.equal(read(q.final532Security.path).objects.length,2659,'full_raw_security_record_count');return q;
}
export function ownedLab(db,net,q){
 const expected=pinned(q.databaseBinding);assert.equal(db.Id,expected.id);assert.equal(db.Image,expected.image);assert.equal(db.Created,expected.created);assert.equal(db.State.Running,true);
 assert.deepEqual(Object.keys(db.NetworkSettings.Networks),[q.project]);assert.equal(net.Name,q.project);assert.equal(net.Internal,true);assert.equal(net.Labels['grookai.consolidation.owner'],q.project);
 assert.deepEqual(db.Mounts.map(m=>({type:m.Type,name:m.Name??null,source:m.Source,destination:m.Destination})),expected.mounts);
}
export function localState(state,actual,q){
 assert.equal(state.database,'postgres');assert.equal(state.users,0);assert.equal(state.copies,0);assert.equal(state.workers,'0');assert.equal(state.cards,1316);assert.equal(state.admission,false);assert.equal(state.system_identifier,q.systemIdentifier);
 assert.deepEqual(state.ledger,Object.keys(actual).sort().map(n=>n.match(/^\d+/)[0]));assert.deepEqual(state,pinned(q.currentLocalState));
}
export function sourceSeal(register,source,root){
 const seal=pinned(register.final532_release_final_source_seal);assert.equal(seal.version,VERSION);assert.equal(seal.root,root);assert.equal(seal.sourceHead,source.head);assert.equal(seal.sourceTree,source.tree);
 assert.equal(register.integration.head,source.head);assert.equal(register.integration.candidate_tree,source.tree);assert.equal(seal.ownerAuthorization.sha256,AUTH_SHA);
 const binding=read(root+'/scripts/schema/consolidation_final_source_532_release_v1.json');
 const expected=[...binding.protectedInputs.map(p=>root+'/'+p.path),...SOURCE_PATHS.map(p=>root+'/'+p)].sort();assert.equal(expected.length,18);assert.deepEqual(seal.files.map(p=>p.path.replaceAll('\\','/')).sort(),expected);
 assert.equal(new Set(seal.files.map(p=>p.path)).size,18);for(const p of seal.files)prior.verifyPin(p);
 const q=pinned(seal.normalQualification);assert.equal(q.pass,true);assert.equal(q.normal_hooks_bypassed,false);assert.equal(q.normal_managed_commit,true);assert.equal(q.source_commit,source.head);assert.equal(q.source_tree,source.tree);
 const managed=pinned(q.managed_result);assert.equal(managed.pass,true);assert.equal(managed.normalManagedPreCommit,true);assert.equal(managed.sourceCommit,source.head);assert.equal(managed.sourceTree,source.tree);
 assert.equal(managed.postCommitWebsite.sourceCommit,source.head);assert.equal(managed.postCommitWebsite.sourceTree,source.tree);assert.equal(managed.postCommitWebsite.anonymousLocalSmoke.find(r=>r.path==='/network/nearby')?.status,404);
 const log=path.join(path.dirname(q.managed_result.path),'normal-git-commit.private.log');assert.equal(prior.sha(fs.readFileSync(log)),managed.normalPreCommitLogSha256);assert.match(fs.readFileSync(log,'utf8'),/Running Grookai pre-commit shipcheck/);assert.match(fs.readFileSync(log,'utf8'),/All tests passed!/);assert.doesNotMatch(fs.readFileSync(log,'utf8'),/^not ok /m);
 assert.deepEqual(seal.hooks.map(p=>path.basename(p.path)).sort(),['post-checkout','post-commit','post-merge','pre-commit','pre-push','pre-push.grookai-local'].sort());for(const p of seal.hooks)prior.verifyPin(p);prior.verifyPin(seal.githubReadback);const remote=read(seal.githubReadback.path);assert.equal(remote.pass,true);assert.equal(remote.main,seal.githubMain);assert.equal(remote.main,binding.sourceBase,'github_main_advanced');assert.equal(remote.branchHead,seal.githubBranchHead);
 assert.ok(Date.now()-Date.parse(remote.at)>=0&&Date.now()-Date.parse(remote.at)<=1800000,'fresh_github_identity_readback_required');return seal;
}
export function dryRunPlan(log,code,pending){
 assert.deepEqual(Object.keys(pending).map(n=>n.match(/^\d+/)[0]),EXACT_IDS);assert.equal(code,0,'official_cli_dryrun_failed');assert.match(log,/DRY RUN: migrations will \*not\* be pushed/);assert.match(log,/Would push these migrations:/);
 assert.doesNotMatch(log,/Applying migration|Would seed|Would create custom roles|Do you want|Repair migration/i);
 const names=[...log.matchAll(/(?:•|\*)\s+(\d{14}_[a-z0-9_]+\.sql)/g)].map(m=>m[1]);assert.deepEqual(names,Object.keys(pending),'dryrun_not_exact_seven_or_duplicate');return names;
}
export function requireParity(diffs,local,remote){for(const sql of Object.values(diffs))assert.equal(sql,'','schema_diff_must_be_zero_bytes');prior.requireParity(diffs,local,remote);}
export function attemptFacts(register,record,source,out,now=Date.now()){
 const a=register.final532_release_prepush_attempt;assert.equal(a.maximum_overall_attempts,1);assert.equal(a.overall_attempts_reserved,1);assert.equal(a.is_consumed,true);assert.equal(a.dedicated_tls_probes_allowed,0);
 assert.equal(record.version,VERSION);assert.equal(record.authorization.sha256,AUTH_SHA);assert.equal(record.sourceHead,source.head);assert.equal(record.sourceTree,source.tree);assert.equal(record.out,out);assert.deepEqual(record.sourceSeal,register.final532_release_final_source_seal);
 const age=now-Date.parse(record.at);assert.ok(Number.isFinite(age)&&age>=0&&age<=1800000,'attempt_reservation_stale');
}
export function claimOnce(file,record){fs.writeFileSync(file,JSON.stringify(record,null,2)+'\n',{flag:'wx',mode:0o600});}
export function beginAttempt(register,source,out){
 const p=register.final532_release_prepush_attempt.reservation;assert.equal(p.path.replaceAll('\\','/'),ATTEMPT_DIR+'/overall-attempt-reservation.json');const record=pinned(p);attemptFacts(register,record,source,out);
 claimOnce(ATTEMPT_DIR+'/execution-started.claim.json',{at:new Date().toISOString(),version:VERSION,source,reservation:p});return record;
}
export function claimOperation(kind,source){assert.ok(['node-metadata-connection','official-cli-dryrun'].includes(kind));claimOnce(ATTEMPT_DIR+'/'+kind+'.claim.json',{at:new Date().toISOString(),version:VERSION,source,operation:kind,maximum:1});}


export function sourceContinuity(facts,binding){
 assert.deepEqual(binding.frozenProductSource,{head:'4979bc10c7e93e887d834b2f5f3c0d66fb8875b6',tree:'cfcdcef1a84000e4b6a27fd7b733a3a8c2fdce1c'});
 assert.equal(facts.frozenHead,binding.frozenProductSource.head);assert.equal(facts.frozenTree,binding.frozenProductSource.tree);assert.equal(facts.isAncestor,true,'frozen_product_source_must_be_ancestor');
 assert.match(facts.finalHead,/^[a-f0-9]{40}$/);assert.notEqual(facts.finalHead,facts.frozenHead,'new_admission_source_required');
 const expected=[...SOURCE_PATHS].slice(0,6).map(p=>['A',p]).concat([...SOURCE_PATHS].slice(6).map(p=>['M',p])).sort((a,b)=>a[1].localeCompare(b[1]));
 assert.deepEqual(facts.changedPaths.toSorted((a,b)=>a[1].localeCompare(b[1])),expected,'only_six_new_admission_paths_and_two_document_additions');
 assert.deepEqual(facts.documents.map(d=>d.path).sort(),Object.keys(DOCUMENT_PREFIXES).sort());
 for(const d of facts.documents){assert.match(d.originalSha256,/^[a-f0-9]{64}$/);assert.equal(d.hasExactPrefix,true,'exact_bounded_document_addition_required');assert.equal(d.prefixSha256,prior.sha(DOCUMENT_PREFIXES[d.path]));assert.equal(d.remainderSha256,d.originalSha256,'original_document_body_changed');}return facts;
}

export const DOCUMENT_PREFIXES=Object.freeze({"docs/GROOKAI_RULEBOOK.md":"[CONSOLIDATION_FINAL_SOURCE_532_RELEASE_V1](contracts/CONSOLIDATION_FINAL_SOURCE_532_RELEASE_V1.md) is the separately owner-approved exact532 PrePush-only admission under qualification. Require the exact seven expected IDs and unchanged complete local,normal,source,transport,ledger,four-schema and raw-security proofs. All previous gates/scopes remain unchanged and consumed attempts remain consumed. This read-only qualification grants no application,publication,deployment or commercial release authority.\n\n","docs/CONTRACT_INDEX.md":"| CONSOLIDATION_FINAL_SOURCE_532_RELEASE_V1 | Active | [Exact532 PrePush-only qualification](contracts/CONSOLIDATION_FINAL_SOURCE_532_RELEASE_V1.md): separately approved one-use read-only PrePush; preserve old gates/hooks/payloads/receipts; no application,publication or release authority. |\n\n"});

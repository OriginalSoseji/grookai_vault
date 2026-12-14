import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
export {validateRoute,validateSession,validateEnvironment,requireParity,SCHEMAS} from './consolidation_schema_baseline_524_policy_v1.mjs';
export const VERSION='CONSOLIDATION_RELEASE_525_TO_531_V1';
export const PROJECT='ycdxbpibncqcchqiihfz';
export const BASE='C:/grookai_vault_operator_artifacts/final_integration_release_20261125';
export const OLD_GATE_SHA='621b4dd5c6b382fc11611916151a5292137345883e7d05d5348e598dec705bf0';
export const READONLY_STARTUP_OPTIONS='-c default_transaction_read_only=on -c statement_timeout=90000 -c lock_timeout=3000';
export const EXACT_IDS=Object.freeze(['20261124230000','20261124231000','20261124232000','20261124233000','20261124234000','20261124235000']);
export const sha=x=>createHash('sha256').update(x).digest('hex');
export function verifyPin(p){assert.ok(p&&typeof p.path==='string'&&/^[a-f0-9]{64}$/.test(p.sha256),'required_qualification_pin_missing');assert.equal(fs.lstatSync(p.path).isFile(),true);assert.equal(sha(fs.readFileSync(p.path)),p.sha256,'qualification_pin_changed:'+p.path);}
export function invocation(args){
 const phase=args[0];assert.ok(['AuditLinkedSchema','PrePush'].includes(phase),'invalid_phase');assert.equal(args.length,phase==='PrePush'?3:2,'extra_or_missing_arguments');
 const output=(args[1]??'').replaceAll('\\','/');assert.match(output,new RegExp('^--out-dir='+BASE+'/qualification/release525-to531-gate-[a-z0-9-]{1,60}$'),'fixed_new_output_required');
 const out=output.slice(10);assert.equal(fs.existsSync(out),false,'output_must_be_new');
 if(phase==='PrePush')assert.equal(args[2],'--expected-ids='+EXACT_IDS.join(','),'exact_six_required');return{phase,out};
}
export function originalGate(bytes){
 const s=bytes.toString();const restored=s.replace(/^  \[switch\]\$ConsolidationRelease525To531V1,\r?\n/m,'').replace(/# BEGIN CONSOLIDATION_RELEASE_525_TO_531_V1\r?\n[\s\S]*?# END CONSOLIDATION_RELEASE_525_TO_531_V1\r?\n\r?\n/,'');
 assert.notEqual(restored,s,'new_scope_markers_missing');assert.equal(sha(restored.includes('\r\n')?restored:restored.replaceAll('\n','\r\n')),OLD_GATE_SHA,'existing_gate_source_changed');return restored;
}
export function inventory(actual,binding){
 assert.equal(binding.version,VERSION);assert.equal(binding.project,PROJECT);assert.equal(binding.baseline,525);assert.equal(binding.target,531);
 assert.equal(Object.keys(binding.history).length,524);assert.deepEqual(Object.keys(binding.pending).map(n=>n.match(/^\d+/)[0]),EXACT_IDS);
 const price='20261126193000_jungle_scoped_price_lineage_recovery_v1.sql';assert.equal(binding.price[price],'d9a47669b66d38d34df9735e3bb92a4dd86b1115f89d357af1d39ac65e131c81');assert.equal(Object.keys(binding.price).length,1);
 assert.deepEqual(actual,{...binding.history,...binding.price,...binding.pending},'migration_history_or_pending_changed');assert.equal(Object.keys(actual).length,531);
 const baseline={...binding.history,...binding.price};assert.equal(new Set(Object.keys(actual).map(n=>n.match(/^\d+/)[0])).size,531,'duplicate_id');return baseline;
}
export function ledger(actual,expected,baseline){
 const ids=Object.keys(baseline).sort().map(n=>n.match(/^\d+/)[0]);assert.deepEqual(actual.map(r=>r.version),ids,'fresh_ledger_not525');
 assert.equal(expected.length,525);assert.deepEqual(actual,expected,'full_name_statement_history_changed');
}
export function localQualification(q,binding){
 assert.ok(q&&q.pass===true,'genuine_owned_price_first_qualification_required');
 assert.equal(q.project,'consol-525-531-20261127-r1');assert.equal(q.productionConnections,0);
 for(const k of ['emptyPrefixReset','bothOriginalSyntheticPrerequisites','official524Replay','officialPriceFirst525Upgrade','officialOlderSix531Upgrade','official531Noop','allProtectedRelationsUnchanged','chronological531SchemaSecurityEqual'])assert.equal(q[k],true,'missing_local_proof:'+k);
 assert.equal(q.authUsers,0);assert.equal(q.vaultCopies,0);assert.equal(q.workersDisabled,true);assert.equal(q.admissionEnabled,false);assert.ok(q.protectedRelations>=426);
 assert.equal(q.installedPriceFunctionSha256,'78ae38b7cd79b44ae65a75d320f723f5d8bc6501eabc79c0f3159afaddfd45ea');
 assert.deepEqual(q.migrationHashes,{...binding.history,...binding.price,...binding.pending});
 assert.ok(q.receipts?.length>=10,'complete_command_lineage_required');for(const p of q.receipts)verifyPin(p);
 for(const name of ['baseline525Catalog','baseline525Security','final531Catalog','final531Security','full525Ledger','full531Ledger','databaseBinding'])verifyPin(q[name]);
}
export function ownedLab(db,net,q){
 const expected=JSON.parse(fs.readFileSync(q.databaseBinding.path,'utf8'));
 assert.equal(db.Id,expected.id);assert.equal(db.Image,expected.image);assert.equal(db.Created,expected.created);assert.equal(db.State.Running,true);
 assert.deepEqual(Object.keys(db.NetworkSettings.Networks),[q.project]);assert.equal(net.Name,q.project);assert.equal(net.Internal,true);assert.equal(net.Labels['grookai.consolidation.owner'],q.project);
 assert.deepEqual(db.Mounts.map(m=>({type:m.Type,name:m.Name,source:m.Source,destination:m.Destination})),expected.mounts);
}
export function dryRunPlan(log,code,pending){
 assert.equal(code,0,'official_cli_dryrun_failed');assert.match(log,/DRY RUN: migrations will \*not\* be pushed/);assert.match(log,/Would push these migrations:/);
 assert.doesNotMatch(log,/Applying migration|Would seed|Would create custom roles|Do you want|Repair migration/i);
 const names=[...log.matchAll(/(?:•|\*)\s+(\d{14}_[a-z0-9_]+\.sql)/g)].map(m=>m[1]);assert.deepEqual(names,Object.keys(pending),'dryrun_not_exact_six_or_duplicate');return names;
}
export function cliEnvironment(baseEnv,ca){
 const env=Object.fromEntries(Object.entries(baseEnv).filter(([k])=>['SYSTEMROOT','WINDIR','PATH','PATHEXT','COMSPEC','USERPROFILE','LOCALAPPDATA','APPDATA','TEMP','TMP','HOMEDRIVE','HOMEPATH'].includes(k.toUpperCase())));
 return {...env,DO_NOT_TRACK:'1',SUPABASE_TELEMETRY_DISABLED:'true',PGOPTIONS:READONLY_STARTUP_OPTIONS,PGSSLMODE:'verify-full',PGSSLROOTCERT:ca,PGCONNECT_TIMEOUT:'10',CI:'true',NO_COLOR:'1'};
}
export function cliArguments(url,packet){
 const u=new URL(url);assert.equal(u.hostname,'db.'+PROJECT+'.supabase.co');assert.equal(u.pathname,'/postgres');assert.equal(u.search,'');assert.equal(u.hash,'');
 // The pinned CLI does not reliably carry PGOPTIONS from its environment.
 // Append only this internal fixed startup value after rejecting caller URL options.
 u.searchParams.set('options',READONLY_STARTUP_OPTIONS);
 return ['db','push','--dry-run','--include-all','--db-url',u.href,'--workdir',packet];
}
export function cliTransport(p){
 assert.ok(p&&p.pass,'verified_cli_tls_and_startup_readonly_qualification_required');
 for(const name of ['exactCliHash','actualStartupReadOnlyCaptured','verifyFullTrustedCaAccepted','wrongCaRefusedBeforeAuthentication','wrongHostnameRefusedBeforeAuthentication','plaintextRefused','noExternalTarget'])assert.equal(p[name],true,'cli_transport_boundary_unproven:'+name);
 assert.equal(p.productionConnections,0);assert.ok(p.receipts?.length>=6);for(const pin of p.receipts)verifyPin(pin);
 assert.equal(p.cli.sha256,'31c2a25bd590a36ad803a7c669cf76a62eac3cd5aa7112eeb2e1c5f308c8b39c');
 const records=p.receipts.map(pin=>JSON.parse(fs.readFileSync(pin.path,'utf8'))),positive=records.filter(r=>r.expectedPositive===true),negative=records.filter(r=>r.expectedNegative===true);
 assert.equal(positive.length,1);assert.equal(positive[0].exitCode,0);assert.equal(positive[0].startup.length,1);assert.equal(positive[0].startup[0].readonly,true);assert.equal(positive[0].startup[0].options,READONLY_STARTUP_OPTIONS);
 assert.equal(negative.length,4);assert.ok(negative.every(r=>r.exitCode!==0&&r.upstreamConnections===0),'negative_transport_case_reached_database');
}
export function sourceSeal(register,tree,root){
 const pin=register.new525_to531_finalSourceSeal;verifyPin(pin);const seal=JSON.parse(fs.readFileSync(pin.path,'utf8'));
 assert.equal(seal.sourceTree,tree,'source_tree_changed');assert.equal(register.integration.candidate_tree,tree);assert.equal(seal.root,root);
 assert.ok(seal.files.length>=7);for(const p of seal.files)verifyPin(p);return seal;
}
export function releaseDependencies(proof,{tree,head,now=Date.now()}){
 assert.equal(proof.sourceTree,tree);assert.equal(proof.sourceHead,head);assert.equal(proof.pass,true);
 for(const k of ['independentReview','allRequiredHostedChecks','normalPreCommit','normalPrePush','pricingConsumerAccepted','naturalRefreshVerified','exactRuntimeInputsQualified','releaseControlsVerified'])assert.equal(proof[k],true,'release_dependency_missing:'+k);
 assert.notEqual(proof.reviewAuthor,proof.implementationAuthor,'independent_review_required');assert.ok(proof.reviewAuthor&&proof.implementationAuthor);
 const age=now-Date.parse(proof.observedAt);assert.ok(Number.isFinite(age)&&age>=0&&age<=1800000,'dependency_receipt_stale');assert.ok(proof.receipts.length>=8);for(const p of proof.receipts)verifyPin(p);
}

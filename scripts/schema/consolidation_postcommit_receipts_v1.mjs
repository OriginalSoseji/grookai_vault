// Owner-approved post-commit binding only. This module neither writes receipts
// nor grants production application, publication, deployment or control authority.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {BASE,PROJECT,verifyPin,releaseDependencies} from './consolidation_release_525_to531_policy_v1.mjs';
import {assertSquareReleaseSourceV1,assertSquareReleaseMarketV1} from './verify_square_price_batch_release_v1.mjs';

export const POSTCOMMIT_VERSION='CONSOLIDATION_POSTCOMMIT_RECEIPT_SET_V1';
export const POSTCOMMIT_APPROVAL_SHA='fd741799410dc3db249b1303b97ce53f1ce10b75cc792a1f75ee88c6fdfaf5ca';
export const POSTCOMMIT_PROPOSAL_SHA='101c58e0bfc98a4a7e6959f4fd412948278a8ed39667246c19c12de2637c765e';
const receiptNames=['marketAcceptance','normalSourceProof','releaseDependencies'];
const normalize=p=>path.resolve(p).replaceAll('\\','/');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));

export function postCommitReceiptSetPathV1(head,tree){
 assert.match(head,/^[a-f0-9]{40}$/);assert.match(tree,/^[a-f0-9]{40}$/);
 return BASE+'/qualification/postcommit-receipt-sets/'+head+'-'+tree+'/receipt-set-v1.json';
}

export function postCommitBindingAuthorizationV1(binding){
 assert.equal(binding.postCommitReceiptSetVersion,POSTCOMMIT_VERSION);
 // Runtime receipt hashes must never be placed back into the tree they attest.
 for(const name of receiptNames)assert.equal(binding[name],null,'postcommit_pin_must_be_external:'+name);
 const auth=binding.postCommitReceiptBindingAuthorization,proposal=binding.postCommitReceiptBindingProposal;
 assert.equal(auth?.sha256,POSTCOMMIT_APPROVAL_SHA,'postcommit_exact_owner_approval_required');
 assert.equal(proposal?.sha256,POSTCOMMIT_PROPOSAL_SHA,'postcommit_exact_proposal_required');
 verifyPin(auth);verifyPin(proposal);
 const a=read(auth.path),p=read(proposal.path);
 assert.equal(a.approved,true);assert.equal(a.guards_waived,false);
 assert.equal(a.proposalVersion,'CONSOLIDATION_POSTCOMMIT_RECEIPT_BINDING_REVIEW_V1');
 assert.equal(a.proposalSha256,proposal.sha256);
 assert.equal(a.startingTree,'eef64d6b498e0970bb05aa36096808051d8bf268');
 assert.equal(a.production_application_activation_deployment_remote_control_authority,false);
 assert.equal(a.new_feature_scope,false);assert.equal(p.version,a.proposalVersion);
 return auth;
}

export function verifyPostCommitReceiptSetManifestV1(set,binding,{register,head,tree,root,now=Date.now()}){
 const auth=postCommitBindingAuthorizationV1(binding),integration=register.integration;
 assert.match(head,/^[a-f0-9]{40}$/);assert.match(tree,/^[a-f0-9]{40}$/);
 assert.equal(path.isAbsolute(root),true);assert.equal(path.isAbsolute(integration.root),true);
 assert.equal(path.isAbsolute(set.sourceRoot),true,'postcommit_absolute_source_root_required');
 assert.equal(integration.candidate_tree,tree,'postcommit_register_tree_changed');
 assert.equal(integration.head,head,'postcommit_register_head_changed');
 assert.equal(integration.base_sha,binding.sourceBase,'postcommit_register_main_changed');
 assert.equal(normalize(integration.root),normalize(root),'postcommit_register_root_changed');
 assert.equal(set.version,POSTCOMMIT_VERSION);assert.equal(set.phase,'PrePush');
 assert.equal(set.project,PROJECT);assert.equal(set.productionApplyAuthority,false);
 assert.equal(set.sourceHead,head);assert.equal(set.sourceTree,tree);
 assert.equal(set.sourceBase,binding.sourceBase);assert.equal(normalize(set.sourceRoot),normalize(root));
 assert.deepEqual(set.ownerAuthorization,auth,'postcommit_owner_binding_changed');
 assert.deepEqual(set.sourceSeal,register.new525_to531_finalSourceSeal,'postcommit_source_seal_changed');
 verifyPin(set.sourceSeal);const seal=read(set.sourceSeal.path);
 assert.equal(seal.sourceTree,tree);assert.equal(normalize(seal.root),normalize(root));
 const age=now-Date.parse(set.observedAt);
 assert.ok(Number.isFinite(age)&&age>=0&&age<=1800000,'postcommit_receipt_set_stale');
 assert.deepEqual(Object.keys(set.receipts).sort(),receiptNames,'postcommit_receipt_set_incomplete');
 for(const name of receiptNames){assert.equal(path.isAbsolute(set.receipts[name].path),true);verifyPin(set.receipts[name]);}
 // Reuse every existing acceptance assertion. A source-bound envelope is not
 // acceptance of missing, stale, skipped or non-independent underlying proof.
 const dependencies=read(set.receipts.releaseDependencies.path);
 releaseDependencies(dependencies,{head,tree,now});
 const normalSource=read(set.receipts.normalSourceProof.path);
 assertSquareReleaseSourceV1(normalSource,{head,tree,main:binding.sourceBase});
 const market=read(set.receipts.marketAcceptance.path);
 assertSquareReleaseMarketV1(market,{now});
 return {pins:set.receipts,dependencies,normalSource,market};
}

export function postCommitReceiptSetV1(register,binding,context){
 const pin=register.new525_to531_postCommitReceiptSet;
 assert.ok(pin,'postcommit_receipt_set_not_registered');
 const expected=normalize(postCommitReceiptSetPathV1(context.head,context.tree));
 assert.equal(normalize(pin.path),expected,'postcommit_receipt_set_owned_path_required');
 verifyPin(pin);
 assert.equal(normalize(fs.realpathSync(pin.path)),expected,'postcommit_receipt_set_link_forbidden');
 const verified=verifyPostCommitReceiptSetManifestV1(read(pin.path),binding,{...context,register});
 return {...verified,manifestPin:pin};
}

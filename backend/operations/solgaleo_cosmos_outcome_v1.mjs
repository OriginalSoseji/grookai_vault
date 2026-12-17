import assert from 'node:assert/strict';
import {gzipSync,gunzipSync} from 'node:zlib';
import {printingManifestHash as hash} from '../catalog/printing_completeness_gate_v1.mjs';
import {assertSolgaleoCosmosExecutionPlanV1} from '../catalog/solgaleo_cosmos_execution_v1.mjs';
import {SOLGALEO_COSMOS_WORKFLOW_V1,SOLGALEO_COSMOS_STAGES_V1} from './solgaleo_cosmos_command_v1.mjs';
import {buildFounderOutcomeStageV1,buildFounderOutcomeWorkflowPlanV1,validateFounderOutcomeWorkflowPlanV1,FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1} from './founder_outcome_workflow_v1.mjs';

export function encodeSolgaleoCosmosExecutionPlanV1(plan){assertSolgaleoCosmosExecutionPlanV1(plan);return gzipSync(Buffer.from(JSON.stringify(plan)),{level:9}).toString('base64');}
export function decodeSolgaleoCosmosExecutionPlanV1(encoded){
 assert.equal(typeof encoded,'string');assert.ok(encoded.length<8*1024*1024);const bytes=Buffer.from(encoded,'base64');assert.equal(bytes.toString('base64'),encoded);return assertSolgaleoCosmosExecutionPlanV1(JSON.parse(gunzipSync(bytes,{maxOutputLength:24*1024*1024})));
}
export function buildSolgaleoCosmosOutcomeWorkflowV1(plan){
 assertSolgaleoCosmosExecutionPlanV1(plan);const common={execution_plan_fingerprint:plan.fingerprint};
 const effects=[{...common,frozen_plan_gzip_base64:encodeSolgaleoCosmosExecutionPlanV1(plan),domain_writes:0},{...common,whole_transaction_rollback:true,durable_domain_writes:0},{...common,...plan.expected,independent_readback:true}];
 return buildFounderOutcomeWorkflowPlanV1({workflowKey:SOLGALEO_COSMOS_WORKFLOW_V1,automaticTransientRetry:false,stages:SOLGALEO_COSMOS_STAGES_V1.map((key,index)=>buildFounderOutcomeStageV1({stageKey:key,handlerKey:key,mode:index?'canonical_write':'read_only',maxAttempts:1,expectedEffects:effects[index],exclusions:['No existing row edits or deletes','No owners, identities, images, mappings or prices','No sequence calls','No automatic write retries']})),terminalOutcome:{summary:'Qualification-only exact Solgaleo Cosmos rollback, apply and independent readback.',execution_plan_fingerprint:plan.fingerprint,qualification_only:true}});
}
export function validateSolgaleoCosmosOutcomeWorkflowV1(workflow,{headSha=null}={}){
 validateFounderOutcomeWorkflowPlanV1(workflow,{registry:FOUNDER_OUTCOME_WORKFLOW_RECIPE_REGISTRY_V1});assert.equal(workflow.workflow_key,SOLGALEO_COSMOS_WORKFLOW_V1);const plan=decodeSolgaleoCosmosExecutionPlanV1(workflow.stages[0]?.expected_effects?.frozen_plan_gzip_base64);if(headSha)assert.equal(plan.source_commit_sha,headSha);assert.equal(hash(workflow),hash(buildSolgaleoCosmosOutcomeWorkflowV1(plan)),'SOLGALEO_OUTCOME_SCOPE_CHANGED');return plan;
}
export function buildSolgaleoCosmosProductionWorkItemV1(){throw Error('SOLGALEO_PRODUCTION_FRAME_AND_RELEASE_NOT_ADMITTED');}

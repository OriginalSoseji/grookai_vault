import {readFileSync} from "node:fs";
import {marketPipelineDatabaseConfigV1} from "../../backend/pricing/market_pipeline_database_config_v1.mjs";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import path from "node:path";
import os from "node:os";
import {fileURLToPath} from "node:url";
import test from "node:test";
import {classifySameDayListingIngestReuseV1} from "../../backend/pricing/mee_same_day_listing_ingest_reuse_v1.mjs";

test("MEE consolidated worker preserves plans, gates and consumed-acquisition refusals",()=>{
 const helper=fileURLToPath(new URL("../helpers/mee_consolidation_recovery_vm_v1.mjs",import.meta.url));
 const allowed={PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,TEMP:os.tmpdir(),TMP:os.tmpdir()};
 const env=Object.fromEntries(Object.entries(allowed).filter(([,v])=>typeof v==="string"));
 const result=spawnSync(process.execPath,["--experimental-vm-modules",helper],{cwd:path.resolve(path.dirname(helper),"../.."),env,encoding:"utf8",timeout:30000,maxBuffer:1024*1024,windowsHide:true});
 assert.equal(result.status,0,result.stderr);
 const proof=JSON.parse(result.stdout.trim());
 assert.equal(proof.pass,true);assert.equal(proof.cases,32);assert.equal(proof.whole_worker_fixture_cases,16);assert.equal(proof.actual_external_calls,0);
});

test("MEE same-day reuse rejects malformed, incomplete and future receipts",()=>{
 const base={id:"synthetic-phase",pipeline:"mee_nightly",phase:"listing_ingest",run_key:"synthetic-parent",status:"succeeded",failed_count:0,started_at:"2026-08-31T15:37:29.794Z",finished_at:"2026-08-31T15:37:34.114Z",payload:{child_report:{package_id:"MARKET-LISTING-NIGHTLY-PIPELINE-V2",outcome:"completed_no_results",provider_phase_count:1,source_acquisition_run:{id:"synthetic-source",run_key:"synthetic-source-key"},boundary:{public_pricing_writes:false,app_visible_pricing_writes:false,canonical_identity_writes:false,vault_writes:false,deletes:false}}}};
 const at="2026-08-31T20:41:07Z";
 assert.equal(classifySameDayListingIngestReuseV1(base,at).reusable,true);
 for(const change of [r=>delete r.failed_count,r=>r.failed_count="invalid",r=>delete r.finished_at,r=>r.finished_at="2026-08-31T14:00:00Z",r=>{r.started_at="2026-08-31T22:00:00Z";r.finished_at="2026-08-31T22:01:00Z";},r=>delete r.id,r=>r.payload.child_report.source_acquisition_run.id={},r=>r.payload.child_report.provider_phase_count=1.5,r=>r.payload.child_report.source_acquisition_run.run_key={}]){
  const row=structuredClone(base);change(row);const result=classifySameDayListingIngestReuseV1(row,at);assert.equal(result.reusable,false);assert.equal(result.evidence,null);
 }
});

test("MEE CLI database clients keep canonical verified TLS and reject overrides",()=>{
 const sourceFiles=["scripts/audits/market_listing_nightly_ingest_run_v1.mjs", "scripts/audits/market_listing_acquisition_dry_run_plan_v1.mjs", "scripts/audits/market_listing_acquisition_daily_batch_backfill_apply_v1.mjs", "scripts/audits/market_listing_card_candidate_rollup_plan_v1.mjs", "scripts/audits/market_listing_nightly_ingest_readback_v1.mjs", "scripts/lib/market_evidence_db_query_v1.mjs", "scripts/audits/market_evidence_lifecycle_backfill_batch_apply_v1.mjs"];
 for(const rel of sourceFiles){const source=readFileSync(new URL("../../"+rel,import.meta.url),"utf8");assert.match(source,/marketPipelineDatabaseConfigV1/);assert.doesNotMatch(source,/rejectUnauthorized\s*:\s*false|pgSslConfig/);}
 const route="postgresql://db.ycdxbpibncqcchqiihfz.supabase.co:5432/postgres";
 const config=marketPipelineDatabaseConfigV1(route,{}, {readOnly:true});assert.equal(config.ssl.rejectUnauthorized,true);assert.equal(config.ssl.servername,"db.ycdxbpibncqcchqiihfz.supabase.co");assert.match(config.options,/default_transaction_read_only=on/);
 for(const bad of [route+"?sslmode=disable",route+"?sslmode=no-verify",route.replace("ycdxbpibncqcchqiihfz","wrongproject"),"postgresql://localhost.evil.invalid/postgres"]){assert.throws(()=>marketPipelineDatabaseConfigV1(bad,{}));}
 assert.throws(()=>marketPipelineDatabaseConfigV1(route,{NODE_TLS_REJECT_UNAUTHORIZED:"0"}));
});

import test from "node:test";
import assert from "node:assert/strict";
import {
  TCGPLAYER_MARKET_OPERATIONS_POLICY_V1,
  classifyMarketPipelineFailureV1,
} from "../../backend/pricing/tcgplayer_market_operations_policy_v1.mjs";

const command = "Command failed: node scripts/workers/tcgplayer_market_publication_worker_v1.mjs --mode=production --run-key=fixture --database-timeout-minutes=180";
const stack = "    at wrappedFn (node:internal/errors:537:14)\n    at ChildProcess.emit (node:events:519:28)";
const classify = (errorText, failedPhase = "publication") =>
  classifyMarketPipelineFailureV1({ failedPhase, errorText });

test("activation coverage refusals remain non-retryable inside actual child-process wrappers", () => {
  const guard = "[tcgplayer-market-publication] Error: cross_tcg_market_activation_blocked:japanese_pokemon_material_coverage_loss";
  for (const errorText of [guard, `${command}\n${guard}\n${stack}`, `${command}\n${guard}\nHTTP 503`]) {
    assert.deepEqual(classify(errorText), {
      classification: "non_retryable_invariant_failure",
      retryable: false,
    });
  }
  assert.equal(TCGPLAYER_MARKET_OPERATIONS_POLICY_V1, "TCGPLAYER_MARKET_OPERATIONS_POLICY_V1_1");
});

test("command option names and values cannot manufacture transport failure evidence", () => {
  for (const options of ["--database-timeout-minutes=180", "--timeout=180 --network=none --request-ceiling=503"]) {
    assert.deepEqual(classify(`Command failed: node worker.mjs ${options}\n[publication] required source evidence is unavailable`), {
      classification: "non_retryable_publication_failure",
      retryable: false,
    });
  }
});

test("Node stack frame line numbers are not HTTP transport status evidence", () => {
  assert.deepEqual(classify(`[publication] required source evidence is unavailable\n${stack}\n    at run (/source/worker.mjs:503:11)`), {
    classification: "non_retryable_publication_failure",
    retryable: false,
  });
});

test("actual transient errors still retry when wrapped in the same process metadata", () => {
  for (const errorText of [
    "read ECONNRESET", "connect ECONNREFUSED", "getaddrinfo ENOTFOUND",
    "getaddrinfo EAI_AGAIN", "socket hang up", "HTTP 503 Service Unavailable",
    "HTTP 429 Too Many Requests", "network error", "request timed out",
    "canceling statement due to statement timeout", "Connection terminated unexpectedly",
  ]) {
    assert.deepEqual(classify(`${command}\n[publication] ${errorText}\n${stack}`), {
      classification: "retryable_source_or_transport_failure",
      retryable: true,
    }, errorText);
  }
});

test("source blocking, reconciliation, health and expected source-lock behavior stay intact", () => {
  assert.deepEqual(classify("TCGCSV_SOURCE_BLOCKED HTTP 403 application blocked", "warehouse_current_sync"), {
    classification: "blocked_external_source", retryable: false,
  });
  assert.deepEqual(classify("snapshot_trace_reconciliation_mismatch HTTP 503"), {
    classification: "non_retryable_invariant_failure", retryable: false,
  });
  assert.deepEqual(classify("network error HTTP 503", "health"), {
    classification: "non_retryable_health_gate_failure", retryable: false,
  });
  assert.deepEqual(classify("TCGCSV_CURRENT_SOURCE_LOCKED"), {
    classification: "retryable_source_or_transport_failure", retryable: true,
  });
});

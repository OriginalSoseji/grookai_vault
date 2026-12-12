import {performance} from 'node:perf_hooks';

// Observe the existing promise-based executor; never alter arguments, results,
// thrown errors, connection configuration, query order or retry behavior.
const QUERY_PHASES = new Map([
  ["select current_setting('default_transaction_read_only') as startup_read_only, current_setting('transaction_read_only') as transaction_read_only, current_database() as database, current_user as role", 'startup_readonly'],
  ['begin isolation level repeatable read read only', 'begin_readonly'],
  ["select current_setting('transaction_read_only') as transaction_read_only, (select ssl from pg_stat_ssl where pid = pg_backend_pid()) as tls", 'transaction_readonly_tls'],
  ['select (select count(*) from public.card_prints)::text as card_prints, (select count(*) from public.sets)::text as sets, (select count(*) from public.card_print_traits)::text as card_print_traits', 'canonical_maturity'],
  ['rollback', 'rollback'],
]);

export function observeContractsDriftPhasesV1(client, auditSql, report = event => console.log(JSON.stringify(event))) {
  const wrappers = new Map();
  function emit(phase, status, start, error) {
    const elapsed = performance.now() - start;
    const event = {event:'contracts_drift_phase_v1', phase, status,
      elapsed_ms:Number.isFinite(elapsed) ? Math.max(0, Math.round(elapsed)) : null};
    if (status === 'failed') {
      event.code = 'UNEXPECTED_ERROR';
      try { const code = error?.code; if (typeof code === 'string' && /^[A-Z0-9_]{1,64}$/.test(code)) event.code = code; } catch {}
    }
    // Diagnostics must not replace an executor failure or turn success into failure.
    try { report(Object.freeze(event)); } catch {}
  }
  return new Proxy(client, {get(target, property) {
    if (!['connect','query','end'].includes(property)) return Reflect.get(target, property, target);
    if (!wrappers.has(property)) wrappers.set(property, async (...args) => {
      const phase = property === 'query'
        ? (args[0] === auditSql ? 'contracts_drift_audit' : QUERY_PHASES.get(args[0]) ?? 'other_query')
        : property;
      const start = performance.now(); emit(phase, 'started', start);
      try {
        const result = await Reflect.apply(Reflect.get(target, property, target), target, args);
        emit(phase, 'completed', start); return result;
      } catch (error) { emit(phase, 'failed', start, error); throw error; }
    });
    return wrappers.get(property);
  }});
}

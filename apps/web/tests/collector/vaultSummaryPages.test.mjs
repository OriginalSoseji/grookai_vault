// Exercise the actual card-detail reader and finish formatter against synthetic
// rows. The read-only fixture implements inclusive ranges and the 1,000-row cap.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const ts = createRequire(import.meta.url)("typescript");
function source(fileName) {
  const result = ts.transpileModule(readFileSync(new URL("../../src/lib/" + fileName, import.meta.url), "utf8"), {
    fileName, reportDiagnostics: true,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  assert.equal(result.diagnostics.length, 0);
  return result.outputText;
}
const implementation = source("vault/getOwnedObjectSummaryForCard.ts");
const display = {};
vm.runInNewContext(source("cards/displayDiscriminator.ts"), { exports: display });

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const owner = id(1), another = id(2), parent = id(3), otherCard = id(4);
const date = "2026-12-01T00:00:00Z";
const raw = (n, attrs = {}) => ({
  id: id(10000 + n), user_id: owner, card_print_id: parent, slab_cert_id: null,
  condition_label: "NM", card_printing_id: null, created_at: date,
  gv_vi_id: "GVVI-FIXTUR-" + String(n).padStart(6, "0"), archived_at: null, ...attrs,
});
const cert = (n, attrs = {}) => ({
  id: id(30000 + n), card_print_id: parent, grader: "PSA", grade: 9, cert_number: "fixture-" + n, ...attrs,
});
const slab = (n, attrs = {}) => raw(n + 10000, { card_print_id: null, slab_cert_id: cert(n).id, ...attrs });
const series = (count, make) => Array.from({ length: count }, (_, i) => make(i + 1));

function mount({ instances = [], certificates = [], printings = [], fault = "" } = {}) {
  const tables = { vault_item_instances: instances, slab_certs: certificates, card_printings: printings };
  const lookup = new Map(certificates.map(c => [c.id, c]));
  const calls = [], exports = {};
  const client = {
    from(table) {
      assert.ok(Object.hasOwn(tables, table));
      const order = [], filters = [], sizes = [];
      let from = 0, to = 999, nested = false;
      function run() {
        calls.push({ table, order, from, to, sizes, nested });
        assert.ok(calls.length < 40);
        const kind = nested ? "slab" : "raw";
        if (from > 0 && fault === kind) return { data: null, error: { message: "fixture page failed" } };
        if (from > 0 && fault === "shift" && table === "vault_item_instances" && !nested) {
          // After 1..1000, archive 1 and add 1002. Plain offset 1000 skips 1001.
          instances[0] = { ...instances[0], archived_at: date };
          instances.push(raw(1002));
        }
        let rows = tables[table];
        if (nested) {
          rows = rows.filter(row => lookup.has(row.slab_cert_id))
            .map(row => ({ ...row, slab_certs: lookup.get(row.slab_cert_id) }));
        }
        rows = rows.filter(row => filters.every(fn => fn(row)));
        rows.sort((a, b) => {
          for (const key of order) if (a[key] !== b[key]) return a[key] < b[key] ? -1 : 1;
          return 0;
        });
        const data = rows.slice(from, Math.min(to + 1, from + 1000));
        if (nested && data.length && fault === "missing-cert-id") data[0] = { ...data[0], slab_cert_id: null };
        if (nested && data.length && fault === "mismatched-cert") data[0] = { ...data[0], slab_certs: { ...data[0].slab_certs, id: id(999) } };
        if (nested && data.length && fault === "invalid-cert-id") data[0] = { ...data[0], slab_cert_id: "oops", slab_certs: { ...data[0].slab_certs, id: "oops" } };
        if (from > 0 && fault === "repeat") data[data.length - 1] = rows[0];
        return { data, error: null };
      }
      return {
        select(fields) {
          nested = fields.includes("slab_certs!inner(id,grader,grade,cert_number)");
          return this;
        },
        eq(key, value) {
          filters.push(row => key.split(".").reduce((r, k) => r?.[k], row) === value);
          return this;
        },
        is(key, value) { return this.eq(key, value); },
        in(key, values) {
          sizes.push(values.length);
          const ids = new Set(values);
          filters.push(row => ids.has(row[key]));
          return this;
        },
        order(key, options) { assert.equal(options.ascending, true); order.push(key); return this; },
        range(first, last) { from = first; to = last; return this; },
        then(resolve, reject) { return Promise.resolve().then(run).then(resolve, reject); },
      };
    },
  };
  vm.runInNewContext(implementation, {
    exports,
    require(name) {
      if (name === "server-only") return {};
      if (name === "@/lib/cards/displayDiscriminator") return display;
      if (name === "@/lib/supabase/admin") return { createServerAdminClient: () => client };
      throw Error("Unexpected dependency " + name);
    },
  });
  return { calls, read: (who = owner, what = parent) => exports.getOwnedObjectSummaryForCard(who, what) };
}

test("card detail keeps every raw copy across the API cap", async () => {
  const instances = series(1001, raw);
  const { read, calls } = mount({ instances: [...instances].reverse() });
  const result = await read();
  assert.equal(result.rawCount, 1001);
  assert.equal(result.totalCount, 1001);
  assert.equal(result.removableRawInstanceId, null);
  assert.deepEqual(Array.from(result.rawItems, item => item.gvviId), instances.map(row => row.gv_vi_id));
  const pages = calls.filter(c => c.table === "vault_item_instances" && !c.nested);
  assert.deepEqual(pages.map(p => [p.from, p.to]), [[0, 999], [999, 1998]]);
  assert.ok(pages.every(p => p.order.join() === "created_at,id"));
});

test("unowned certificates cannot hide an owned slab", async () => {
  const { read } = mount({ instances: [slab(1001)], certificates: series(1001, cert) });
  const result = await read();
  assert.equal(result.slabCount, 1);
  assert.equal(result.slabItems[0].certNumber, "fixture-1001");
  assert.equal(result.slabItems[0].instanceId, slab(1001).id);
});

test("all owned slabs count towards the exact grade group", async () => {
  const { read } = mount({ instances: series(1001, slab).reverse(), certificates: series(1001, cert) });
  const result = await read();
  assert.equal(result.slabCount, 1001);
  assert.equal(result.lines[0].count, 1001);
  assert.equal(result.lines[0].label, "PSA 9");
  assert.deepEqual(Array.from(result.slabItems, item => item.slabCertId), series(1001, n => cert(n).id));
});

test("later raw page errors do not publish partial totals", async () => {
  const { read } = mount({ instances: series(1001, raw), fault: "raw" });
  await assert.rejects(read(), /raw instance summary query failed: fixture page failed/);
});

test("later slab page errors do not publish partial totals", async () => {
  const { read } = mount({ instances: series(1001, slab), certificates: series(1001, cert), fault: "slab" });
  await assert.rejects(read(), /slab instance summary query failed: fixture page failed/);
});

test("a repeated instance cannot inflate a changing page", async () => {
  const { read } = mount({ instances: series(1001, raw), fault: "repeat" });
  await assert.rejects(read(), /Inconsistent instance summary page/);
});

test("finish lookups preserve every selected printing with bounded filters", async () => {
  const printings = series(81, n => ({ id: id(40000 + n), finish_key: "holo", finish_keys: null }));
  const instances = printings.map((p, i) => raw(i + 1, { card_printing_id: p.id }));
  const { read, calls } = mount({ instances, printings });
  const result = await read();
  assert.deepEqual(calls.filter(c => c.table === "card_printings").flatMap(c => c.sizes), [80, 1]);
  assert.ok(result.rawItems.every((item, i) => item.finishLabel === "Holo" && item.cardPrintingId === printings[i].id));
});

test("an archive plus a new copy shifting the page boundary must reject the read", async () => {
  const instances = series(1001, raw);
  const { read } = mount({ instances, fault: "shift" });
  await assert.rejects(read(), /Instance summary changed between pages/);
  assert.equal(instances[0].archived_at, date);
  assert.equal(instances.at(-1).id, raw(1002).id);
});

test("a malformed instance ID cannot become the next anchor", async () => {
  const instances = series(999, raw);
  instances.push(raw(1000, { id: "malformed" }));
  const { read } = mount({ instances });
  await assert.rejects(read(), /Inconsistent instance summary page/);
});

test("three ordered ranges preserve chronological order and tied timestamps", async () => {
  const instances = series(2000, raw);
  instances[0].created_at = "2026-12-01T00:00:01Z";
  instances[1999].created_at = "2026-11-30T23:59:59Z";
  const expected = [instances[1999], ...instances.slice(1, 1999), instances[0]];
  const { read, calls } = mount({ instances: [...instances].reverse() });
  const result = await read();
  assert.equal(result.rawCount, 2000);
  assert.deepEqual(Array.from(result.rawItems, row => row.instanceId), expected.map(row => row.id));
  const pages = calls.filter(p => p.table === "vault_item_instances" && !p.nested);
  assert.deepEqual(pages.map(p => p.from), [0, 999, 1998]);
});

test("active owner and card filters hold for both kinds of copy", async () => {
  const { read } = mount({
    instances: [raw(1), raw(2, { user_id: another }), raw(3, { archived_at: date }),
      raw(4, { card_print_id: otherCard }), slab(1), slab(2, { user_id: another }),
      slab(3, { archived_at: date }), slab(4)],
    certificates: [cert(1), cert(2), cert(3), cert(4, { card_print_id: otherCard })],
  });
  const result = await read();
  assert.equal(result.totalCount, 2);
  assert.equal(result.rawCount, 1);
  assert.equal(result.slabCount, 1);
  assert.equal(result.removableRawInstanceId, raw(1).id);
  assert.equal(result.rawItems[0].gvviId, raw(1).gv_vi_id);
  assert.equal(result.slabItems[0].instanceId, slab(1).id);
  assert.equal((await read(another)).removableRawInstanceId, raw(2).id);
  assert.equal((await read(owner, otherCard)).slabItems[0].instanceId, slab(4).id);
});

test("empty identity never launches a query", async () => {
  const { read, calls } = mount();
  assert.equal((await read(" ")).totalCount, 0);
  assert.equal((await read(owner, "")).totalCount, 0);
  assert.equal(calls.length, 0);
});

test("a full page preserves the exact total", async () => {
  const { read } = mount({ instances: series(1000, raw) });
  const result = await read();
  assert.equal(result.rawCount, 1000);
  assert.equal(result.totalCount, 1000);
  assert.equal(result.lines[0].count, 1000);
});

test("malformed joined certificate identities never produce a partial total", async () => {
  for (const fault of ["missing-cert-id", "mismatched-cert", "invalid-cert-id"]) {
    const { read } = mount({ instances: [slab(1)], certificates: [cert(1)], fault });
    await assert.rejects(read(), /Inconsistent slab certificate/);
  }
});

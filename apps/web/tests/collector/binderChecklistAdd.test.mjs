// Run the actual checklist component against synthetic card-option responses.
// No service, browser, account or Binder mutation is required.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const ts = createRequire(import.meta.url)("typescript");
const source = readFileSync(new URL("../../src/components/binders/CustomBinderSlotEditor.tsx", import.meta.url), "utf8");
const { outputText, diagnostics } = ts.transpileModule(source, {
  fileName: "CustomBinderSlotEditor.tsx",
  reportDiagnostics: true,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
assert.equal(diagnostics.length, 0);
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const target = id(2001);
const holo = { cardPrintingId: id(3001), label: "Holo" };
const reverse = { cardPrintingId: id(3002), label: "Reverse" };
const slot = (cardPrintId, requiredQuantity = 1, finish = null) => ({
  cardPrintId, requiredQuantity, cardPrintingId: finish?.cardPrintingId ?? null,
  finishLabel: finish?.label ?? null, title: "Synthetic", subtitle: null, imageUrl: null,
});
const full = () => Array.from({ length: 250 }, (_, i) => slot(id(i + 1), 100));
const sum = rows => rows.reduce((n, row) => n + row.required_quantity, 0);

function mount(initialSlots = [], deferFinishes = false) {
  const mode = initialSlots.length ? "revision" : "create";
  const inputName = mode === "revision" ? "slotsJson" : "customSlotsJson";
  const hooks = [], pending = [], exports = {};
  const hydration = [];
  let online = true;
  let cursor, effects, timer, serial = 0;
  const changed = (a, b) => !a || a.length !== b.length || b.some((v, i) => !Object.is(a[i], v));
  const react = {
    useState(initial) {
      const n = cursor++;
      if (!(n in hooks)) hooks[n] = typeof initial === "function" ? initial() : initial;
      return [hooks[n], x => { hooks[n] = typeof x === "function" ? x(hooks[n]) : x; }];
    },
    useMemo(factory, deps) {
      const n = cursor++;
      if (changed(hooks[n]?.deps, deps)) hooks[n] = { deps, value: factory() };
      return hooks[n].value;
    },
    useRef(current) {
      const n = cursor++;
      return hooks[n] ??= { current };
    },
    useEffect(fn, deps) {
      const n = cursor++;
      if (changed(hooks[n]?.deps, deps)) effects.push(() => {
        hooks[n]?.cleanup?.();
        hooks[n] = { deps, cleanup: fn() };
      });
    },
  };
  const jsx = (type, props) => ({ type, props });
  const listeners = { addEventListener() {}, removeEventListener() {} };
  vm.runInNewContext(outputText, {
    exports, AbortController, URLSearchParams,
    crypto: { randomUUID: () => id(++serial + 5000) },
    document: listeners,
    window: {
      ...listeners,
      setTimeout(fn, delay) { assert.equal(delay, 300); timer = fn; return fn; },
      clearTimeout(fn) { if (timer === fn) timer = undefined; },
    },
    fetch(url, options) {
      if (options.method === "POST") {
        assert.equal(url, "/binders/card-options");
        assert.deepEqual(JSON.parse(options.body).cardPrintIds,
          Array.from(new Set(initialSlots.map(s => s.cardPrintId))));
        if (deferFinishes) return new Promise(resolve => hydration.push({ resolve, signal: options.signal }));
        return Promise.resolve({ ok: true, json: async () => ({ ok: true, items: [] }) });
      }
      return new Promise(resolve => pending.push({ url, options, resolve }));
    },
    require(name) {
      if (name === "react") return react;
      if (name === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (name === "./BinderOfflineBanner") return { useBinderOnline: () => online };
      if (["./BinderPageArrangement", "@/components/PublicCardImage",
        "@/components/pricing/CardMarketplaceLinks", "@/components/pricing/CardEbayLinks"].includes(name)) return {};
      throw Error("Unexpected import " + name);
    },
  });

  function view() {
    cursor = 0;
    effects = [];
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props || node.props.hidden || node.type === "dialog") return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(exports.CustomBinderSlotEditor({ inputName, mode, initialSlots }));
    effects.forEach(fn => fn());
    const visible = kind => nodes.filter(n => n.type === kind).map(n => n.props);
    const inputs = visible("input");
    const confirmation = inputs.find(p => p.name === "customChecklistConfirmation");
    return {
      rows: JSON.parse(inputs.find(p => p.name === inputName).value),
      confirmed: confirmation.checked,
      confirm: () => confirmation.onChange({ target: { checked: true } }),
      showChecklist: () => visible("button").find(p => p.children === "Checklist").onClick(),
      status: visible("p").find(p => p.role === "status")?.children,
      input: inputs.find(p => p.type === "search"),
      finish: visible("select")[0],
      options: visible("option"),
      add: visible("button").find(p => p["aria-label"] === "Add Synthetic to checklist")?.onClick,
    };
  }

  function type(query) {
    view().input.onChange({ target: { value: query } });
    return view();
  }
  function request(query) {
    type(query);
    const fire = timer;
    timer = undefined;
    fire();
    const req = pending.at(-1);
    assert.equal(req.url, "/binders/card-options?" + new URLSearchParams({ q: query }));
    assert.equal(req.options.cache, "no-store");
    return async finishes => {
      const items = [{ cardPrintId: target, title: "Synthetic", subtitle: null, imageUrl: null, finishes }];
      req.resolve({ ok: true, json: async () => ({ ok: true, items }) });
      await new Promise(resolve => setImmediate(resolve));
    };
  }
  function choose(value) {
    const current = view();
    assert.ok(current.options.some(p => !p.disabled && p.value === value));
    current.finish.onChange({ target: { value } });
  }
  async function hydrate(index, finishes) {
    const items = [{ cardPrintId: target, finishes }];
    hydration[index].resolve({ ok: true, json: async () => ({ ok: true, items }) });
    await new Promise(resolve => setImmediate(resolve));
  }
  function reconnect() {
    online = false;
    view();
    assert.equal(hydration[0].signal.aborted, true);
    online = true;
    view();
  }
  return { view, request, type, choose, reconnect, hydrate };
}

test("copy 25001 cannot alter an already reviewed checklist", async () => {
  const ui = mount(full());
  await ui.request("another")([holo]);
  ui.view().confirm();
  const before = ui.view();
  assert.equal(sum(before.rows), 25000);
  before.add();
  const after = ui.view();
  assert.equal(sum(after.rows), 25000);
  assert.deepEqual(after.rows, before.rows);
  assert.equal(after.confirmed, true);
  assert.match(after.status, /25,000/);
});

test("a retired selection cannot silently become any finish", async () => {
  const ui = mount();
  await ui.request("first")([holo, reverse]);
  ui.choose(holo.cardPrintingId);
  await ui.request("updated")([reverse]);
  ui.view().add();
  const rejected = ui.view();
  assert.equal(rejected.rows.length, 0);
  assert.match(rejected.status, /no longer available/);
  assert.ok(rejected.options.some(p => p.disabled && p.value === holo.cardPrintingId));
  ui.choose("");
  ui.view().add();
  assert.deepEqual(ui.view().rows, [{ card_print_id: target, card_printing_id: null, required_quantity: 1 }]);
});

test("a retired choice cannot overlap an existing exact slot", async () => {
  const ui = mount([slot(target, 3, reverse)]);
  await ui.request("first")([holo, reverse]);
  ui.choose(holo.cardPrintingId);
  await ui.request("updated")([reverse]);
  const before = ui.view();
  before.add();
  assert.deepEqual(ui.view().rows, before.rows);
});

test("superseded results cannot bring back an unavailable finish", async () => {
  const ui = mount();
  const older = ui.request("older");
  await ui.request("newer")([reverse]);
  await older([holo]);
  assert.deepEqual(ui.view().options.map(p => p.value), ["", reverse.cardPrintingId]);
});

test("editing a query removes stale selectable cards immediately", async () => {
  const ui = mount();
  await ui.request("first")([holo]);
  assert.equal(typeof ui.view().add, "function");
  assert.equal(ui.type("next").add, undefined);
});

test("aborted revision hydration cannot restore obsolete finishes after reconnect", async () => {
  const ui = mount([slot(target)], true);
  ui.view().showChecklist();
  ui.reconnect();
  await ui.hydrate(1, [reverse]);
  await ui.hydrate(0, [holo]);
  assert.deepEqual(ui.view().options.map(p => p.value), ["", reverse.cardPrintingId]);
});

test("the last available copy is valid and requires fresh review", async () => {
  const rows = full();
  rows[0].requiredQuantity = 99;
  const ui = mount(rows);
  await ui.request("last")([reverse]);
  ui.choose(reverse.cardPrintingId);
  ui.view().confirm();
  const before = ui.view();
  assert.equal(sum(before.rows), 24999);
  assert.equal(before.confirmed, true);
  before.add();
  const next = ui.view();
  assert.equal(sum(next.rows), 25000);
  assert.equal(next.confirmed, false);
  assert.deepEqual(next.rows.at(-1), {
    card_print_id: target, card_printing_id: reverse.cardPrintingId, required_quantity: 1,
  });
});

test("distinct exact finishes remain valid, duplicates and wildcards do not", async () => {
  const ui = mount([slot(target, 2, holo)]);
  await ui.request("variant")([holo, reverse]);
  ui.view().add();
  assert.equal(ui.view().rows.length, 1);
  ui.choose(holo.cardPrintingId);
  ui.view().add();
  assert.equal(ui.view().rows.length, 1);
  ui.choose(reverse.cardPrintingId);
  ui.view().add();
  assert.deepEqual(ui.view().rows.map(row => row.card_printing_id), [holo.cardPrintingId, reverse.cardPrintingId]);
});

test("the existing 1000 slot ceiling still applies", async () => {
  const ui = mount(Array.from({ length: 1000 }, (_, i) => slot(id(i + 1))));
  await ui.request("extra")([reverse]);
  const before = ui.view();
  before.add();
  assert.deepEqual(ui.view().rows, before.rows);
});

// Drive the real desk, including its input and game handlers. No HTTP or purchase.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const ts = createRequire(import.meta.url)("typescript");
const sales = await import("../../src/lib/sales/salesDesk.mjs");
const allocation = await import("../../src/lib/sales/acquisitionAllocation.mjs");
const source = readFileSync(new URL("../../src/components/sales/InventoryAcquisitionDesk.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  fileName: "InventoryAcquisitionDesk.tsx",
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});

async function mount() {
  let cursor, timer, nextId = 0;
  const effects = [], scheduled = [];
  const pending = [], slots = [], exports = {};
  const hooks = {
    useState(initial) {
      const n = cursor++;
      if (!(n in slots)) slots[n] = initial;
      return [slots[n], x => { slots[n] = typeof x === "function" ? x(slots[n]) : x; }];
    },
    useMemo(fn) { return fn(); },
    useRef(initial) {
      const n = cursor++;
      return slots[n] ??= { current: initial };
    },
    useEffect(fn, next) {
      const n = cursor++;
      const prior = effects[n];
      if (!prior || prior.deps.length !== next.length || next.some((v, i) => !Object.is(v, prior.deps[i]))) {
        scheduled.push(() => {
          prior?.cleanup?.();
          effects[n] = { deps: next, cleanup: fn() };
        });
      }
    },
  };
  const jsx = (type, props) => ({ type, props });
  vm.runInNewContext(outputText, {
    exports, AbortController, Error,
    window: { addEventListener() {}, removeEventListener() {} },
    navigator: { locks: { request: async (key, read) => {
      assert.equal(key, "grookai.inventory-purchase.v1.synthetic");
      return read();
    } } },
    localStorage: { getItem(key) {
      assert.equal(key, "grookai.inventory-purchase.v1.synthetic");
      return null;
    } },
    crypto: { randomUUID: () => "synthetic-line-" + (++nextId) },
    setTimeout(fn, delay) { assert.equal(delay, 220); timer = fn; return fn; },
    clearTimeout(fn) { if (timer === fn) timer = undefined; },
    fetch(url, options) {
      return new Promise((resolve, reject) => pending.push({ url, options, resolve, reject }));
    },
    require(id) {
      if (id === "@/lib/supabaseClient") return {
        supabase: { auth: { onAuthStateChange(fn) {
          fn("INITIAL_SESSION", { user: { id: "synthetic" } });
          return { data: { subscription: { unsubscribe() {} } } };
        } } },
      };
      if (id === "react") return hooks;
      if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (id === "@/lib/sales/salesDesk.mjs") return sales;
      if (id === "@/lib/sales/acquisitionAllocation.mjs") return allocation;
      if (id === "@/lib/sales/salesPurchase.mjs") return {};
      if (id === "./SalesDesk.module.css") return { default: { resultBar: "status" } };
      if (["next/link", "next/image", "lucide-react"].includes(id)) return {};
      throw Error("Unexpected import " + id);
    },
  });
  // Let the real account-keyed desk restore an empty journal before querying.
  function render() {
    cursor = 0;
    const root = exports.default({ owner: "synthetic" });
    const content = typeof root.type === "function" ? root.type(root.props) : root;
    for (const run of scheduled.splice(0)) run();
    return content;
  }
  render();
  await new Promise(resolve => setImmediate(resolve));
  function view() {
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(render());
    return {
      input: nodes.find(n => n.props["aria-label"] === "Find a card to buy").props,
      click(label) {
        const button = nodes.find(n => n.type === "button" && [n.props.children].flat()
          .some(x => typeof x === "string" && x.trim() === label));
        assert.ok(button, label);
        button.props.onClick();
      },
      names: nodes.filter(n => n.type === "h3").map(n => n.props.children),
      rows: nodes.filter(n => n.type === "article").length,
      copies: nodes.filter(n => n.props["aria-label"]?.startsWith("Remove ")).length,
      removeLabels: nodes.filter(n => n.props["aria-label"]?.startsWith("Remove ")).map(n => n.props["aria-label"]),
      control(label) {
        const wrapper = nodes.find(n => n.type === "label" && [n.props.children].flat().some(x => typeof x === "string" && x.trim() === label));
        assert.ok(wrapper, label); const child = [wrapper.props.children].flat().find(x => x?.type === "input" || x?.type === "select");
        assert.ok(child, label + " control"); return child.props;
      },
      error: nodes.find(n => n.props.role === "alert")?.props.children,
      busy: nodes.find(n => n.props.className === "status").props.children === "Searching…",
    };
  }
  function type(value) { view().input.onChange({ target: { value } }); return view(); }
  function start(query, game = "pokemon") {
    const fire = timer;
    timer = undefined;
    const done = fire();
    const req = pending.at(-1);
    assert.equal(req.url, "/api/sales/desk?action=catalog&q=" + encodeURIComponent(query) + "&game=" + game);
    assert.equal(req.options.cache, "no-store");
    return {
      signal: req.options.signal,
      async finish(value) {
        const card = value && typeof value === "object" && !(value instanceof Error) ? value : { name: value, id: value, printings: [{ id: "print", printing_gv_id: "synthetic" }] };
        if (value instanceof Error) req.reject(value);
        else req.resolve({ ok: true, json: async () => ({ cards: [card] }) });
        await done;
      },
    };
  }
  return { type, start, view, close: () => effects.forEach(effect => effect.cleanup?.()) };
}

test("late result cannot replace a newer query", async () => {
  const ui = await mount();
  ui.type("old");
  const first = ui.start("old");
  ui.type("new & 1");
  const next = ui.start("new & 1");
  await next.finish("new");
  await first.finish("old");
  assert.deepEqual(ui.view().names, ["new"]);
});

test("late failure cannot replace a newer game error", async () => {
  const ui = await mount();
  ui.type("same");
  const old = ui.start("same");
  ui.view().click("Magic");
  ui.view();
  const next = ui.start("same", "mtg");
  await next.finish(Error("current error"));
  await old.finish(Error("obsolete error"));
  assert.equal(ui.view().error, "current error");
});

test("old completion cannot clear active search progress", async () => {
  const ui = await mount();
  ui.type("old");
  const old = ui.start("old");
  ui.type("new");
  const next = ui.start("new");
  await old.finish("old");
  assert.equal(ui.view().busy, true);
  await next.finish("next");
  assert.equal(ui.view().busy, false);
});

test("game switch clears selectable copies and editor but keeps batch", async () => {
  const ui = await mount();
  ui.type("same");
  await ui.start("same").finish("previous");
  ui.view().click("Choose exact copy");
  ui.view().click("Add exact copy");
  ui.view().click("Choose exact copy");
  assert.equal(ui.view().names.length, 2);
  ui.view().click("One Piece");
  const cleared = ui.view();
  assert.equal(cleared.rows, 0);
  assert.deepEqual(cleared.names, []);
  assert.equal(cleared.copies, 1);
  await ui.start("same", "one_piece").finish("fresh");
  assert.deepEqual(ui.view().names, ["fresh"]);
});

test("short query rejects late rows", async () => {
  const ui = await mount();
  ui.type("valid");
  const old = ui.start("valid");
  ui.type(" x ");
  await old.finish("obsolete");
  assert.equal(ui.view().rows, 0);
  assert.equal(ui.view().busy, false);
});

test("returning to identical text still requires fresh evidence", async () => {
  const ui = await mount();
  ui.type("first");
  await ui.start("first").finish("original");
  ui.type("other");
  ui.type("first");
  assert.deepEqual(ui.view().names, []);
  await ui.start("first").finish("refreshed");
  assert.deepEqual(ui.view().names, ["refreshed"]);
});

test("unmount aborts the in-flight request", async () => {
  const ui = await mount();
  ui.type("open");
  const active = ui.start("open");
  ui.close();
  await active.finish("late");
  assert.equal(active.signal?.aborted, true);
});

test("a current search can recover after a real error", async () => {
  const ui = await mount();
  ui.type("old");
  await ui.start("old").finish(Error("current failure"));
  assert.equal(ui.view().error, "current failure");
  ui.type("next");
  await ui.start("next").finish("fresh");
  assert.equal(ui.view().error, undefined);
  assert.deepEqual(ui.view().names, ["fresh"]);
});

test("game change preserves the exact saved draft printing, condition and manual costs", async () => {
  const ui = await mount(); ui.type("first");
  const card = {name:"First",id:"card-1",printings:[{id:"p1",printing_gv_id:"GV-P1"},{id:"p2",printing_gv_id:"GV-P2"}]};
  await ui.start("first").finish(card); ui.view().click("Choose exact copy");
  ui.view().control("Exact printing").onChange({target:{value:"p2"}});
  ui.view().control("Condition").onChange({target:{value:"LP"}}); ui.view().click("Add exact copy");
  ui.view().control("Reference value (optional)").onChange({target:{value:"23.45"}});
  ui.view().control("Allocation").onChange({target:{value:"manual"}});
  ui.view().control("Allocated COG").onChange({target:{value:"12.34"}});
  ui.view().control("Total paid (USD)").onChange({target:{value:"12.34"}});
  ui.view().click("Choose exact copy"); ui.view().click("Magic"); const v=ui.view();
  assert.equal(v.copies,1); assert.deepEqual(v.removeLabels,["Remove First · GV-P2 · LP"]);
  assert.equal(v.control("Reference value (optional)").value,"23.45");
  assert.equal(v.control("Allocated COG").value,"12.34");
  assert.equal(v.control("Total paid (USD)").value,"12.34"); assert.equal(v.control("Allocation").value,"manual");
  assert.throws(()=>v.control("Exact printing"),/Exact printing/);
});

test("unavailable printing cannot be added to the batch", async () => {
  const ui=await mount();ui.type("card"); await ui.start("card").finish({name:"Card",id:"card",printings:[{id:"p1",printing_gv_id:"GV-P1"}]});
  ui.view().click("Choose exact copy");ui.view().control("Exact printing").onChange({target:{value:"other-printing"}});
  ui.view().click("Add exact copy");assert.equal(ui.view().copies,0);assert.match(ui.view().error,/printing is no longer available/i);
});

test("purchase fields preserve typed cents and require a choice between finishes", async () => {
  const ui = await mount();
  ui.type("card");
  await ui.start("card").finish({ name: "Card", id: "card", printings: [
    { id: "base", printing_gv_id: "GV-B" }, { id: "foil", printing_gv_id: "GV-F" }
  ] });
  ui.view().click("Choose exact copy");
  ui.view().click("Add exact copy");
  assert.equal(ui.view().copies, 0);
  const change = (label, value) => ui.view().control(label).onChange({ target: { value } });
  change("Exact printing", "foil");
  ui.view().click("Add exact copy");
  change("Allocation", "manual");
  for (const label of ["Allocated COG", "Reference value (optional)"]) {
    for (const value of ["0", "0.", "0.0", "0.01", "7.", "7.0", "7.01"]) {
      change(label, value);
      assert.equal(ui.view().control(label).value, value);
    }
    change(label, "12.345");
    assert.equal(ui.view().control(label)["aria-invalid"], true);
    change(label, "7.01");
    assert.equal(ui.view().control(label)["aria-invalid"], false);
  }
  assert.deepEqual(ui.view().removeLabels, ["Remove Card · GV-F · NM"]);
  ui.close();
});

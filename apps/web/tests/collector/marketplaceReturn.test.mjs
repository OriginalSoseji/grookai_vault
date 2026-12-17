// Exercise the real resolver and chooser with deterministic effect cleanup.
// This unit fixture does not make provider calls or simulate a browser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const ts = createRequire(import.meta.url)("typescript");
const source = readFileSync(new URL("../../src/components/pricing/CardMarketplaceLinks.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  fileName: "CardMarketplaceLinks.tsx",
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});
const parent = "a36f8d8a-353f-4cca-ba89-912eb7f10c3a";
const holo = "2395183d-ab12-4f9d-9014-9abda113e7d6";
const reverse = "33333333-3333-4333-8333-333333333333";
const labels = { NM: "Near Mint", LP: "Lightly Played", MP: "Moderately Played", HP: "Heavily Played", DMG: "Damaged" };
function response(printing, id = parent) {
  const finish = printing === holo ? "Holofoil" : "Reverse Holofoil";
  const product = printing === holo ? 610758 : 610759;
  const conditions = Object.entries(labels).map(([code, label]) => ({
    code, label, url: "https://www.tcgplayer.com/product/" + product + "?" +
      new URLSearchParams({ Condition: label, Printing: finish, Language: "English" }),
  }));
  return { data: { link: { card_print_id: id, card_printing_id: printing, finish, language: "English", conditions } } };
}

function mount() {
  const pending = [], slots = [];
  let cursor, lastEffect, cleanup, schedule;
  const changed = (a, b) => !a || a.length !== b.length || b.some((v, n) => !Object.is(v, a[n]));
  const hooks = {
    useState(initial) {
      const n = cursor++;
      if (!(n in slots)) slots[n] = initial;
      return [slots[n], (value) => { slots[n] = typeof value === "function" ? value(slots[n]) : value; }];
    },
    useMemo(factory, deps) {
      const n = cursor++;
      if (changed(slots[n]?.deps, deps)) slots[n] = { deps, value: factory() };
      return slots[n].value;
    },
    useEffect(effect, deps) {
      if (changed(lastEffect, deps)) {
        lastEffect = deps;
        schedule = () => { cleanup?.(); cleanup = effect(); };
      }
    },
    useRef(initial) { return { current: initial }; },
  };
  const jsx = (type, props) => ({ type, props });
  const exports = {};
  const supabase = { functions: { invoke(name, { body }) {
    assert.equal(name, "card-marketplace-links-v1");
    return new Promise((resolve, reject) => pending.push({ body, resolve, reject }));
  } } };
  vm.runInNewContext(outputText, {
    exports,
    require(id) {
      if (id === "react") return hooks;
      if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (id === "@/components/cards/CollectorCardContext") return { default: () => null };
      if (id === "@/lib/supabaseClient") return { supabase };
      throw new Error("Unexpected dependency " + id);
    },
  });
  function render(printing) {
    cursor = 0;
    schedule = undefined;
    const element = exports.default({ cardPrintId: parent, cardPrintingId: printing, condition: "LP", identity: "Test" });
    const tree = element.type(element.props);
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node);
      visit(node.props.children);
    }
    visit(tree);
    schedule?.();
    return {
      status: element.props.status,
      disabled: nodes.find(n => n.props["aria-label"] === "TCGplayer · choose condition").props.disabled,
      retry: nodes.find(n => n.type === "button" && n.props.children === "Retry")?.props.onClick,
      hrefs: nodes.filter(n => n.type === "a").map(n => n.props.href),
    };
  }
  async function settle(index, printing, payload) {
    const entry = pending[index];
    assert.equal(entry.body.card_print_id, parent);
    assert.equal(entry.body.card_printing_id, printing);
    if (payload instanceof Error) entry.reject(payload);
    else entry.resolve(payload);
    await new Promise(resolve => setImmediate(resolve));
  }
  return { render, settle, pending };
}

function unavailable(view, status) {
  assert.equal(view.disabled, true);
  assert.deepEqual(view.hrefs, []);
  assert.equal(view.status, status);
}
function exact(view, printing) {
  assert.equal(view.disabled, false);
  assert.equal(view.status, undefined);
  assert.equal(view.hrefs.length, 6);
  const codes = ["LP", "NM", "LP", "MP", "HP", "DMG"];
  view.hrefs.forEach((href, i) => {
    const u = new URL(href);
    assert.equal(u.origin, "https://www.tcgplayer.com");
    assert.equal(u.pathname, printing === reverse ? "/product/610759" : "/product/610758");
    assert.deepEqual([...u.searchParams], [
      ["Condition", labels[codes[i]]], ["Printing", printing === reverse ? "Reverse Holofoil" : "Holofoil"],
      ["Language", "English"],
    ]);
  });
}

test("returning to A waits for new evidence after an intervening selection", async () => {
  for (const middle of [reverse, null]) {
    const { render, settle, pending } = mount();
    render(holo);
    await settle(0, holo, response(holo));
    exact(render(holo), holo);
    unavailable(render(middle), middle ? "Finding matching listings…" : "Choose a printing to view listings.");
    unavailable(render(holo), "Finding matching listings…");
    await settle(middle ? 2 : 1, holo, { data: { link: null } });
    if (middle) await settle(1, reverse, response(reverse));
    unavailable(render(holo), "No exact listing available.");
    assert.equal(pending.length, middle ? 3 : 2);
  }
});

test("late Holofoil cannot displace Reverse Holofoil", async () => {
  const { render, settle, pending } = mount();
  render(holo);
  unavailable(render(reverse), "Finding matching listings…");
  await settle(1, reverse, response(reverse));
  exact(render(reverse), reverse);
  await settle(0, holo, response(holo));
  exact(render(reverse), reverse);
  assert.equal(pending.length, 2);
});

test("wrong parent or wrong printing never exposes links", async () => {
  for (const wrong of [response(reverse, holo), response(holo)]) {
    const { render, settle } = mount();
    render(reverse);
    await settle(0, reverse, wrong);
    unavailable(render(reverse), "No exact listing available.");
  }
});

test("both transient failures retry without changing printing", async () => {
  for (const failure of [new Error("offline"), { error: true }]) {
    const { render, settle, pending } = mount();
    render(reverse);
    await settle(0, reverse, failure);
    const failed = render(reverse);
    unavailable(failed, "Listings couldn’t load.");
    failed.retry();
    unavailable(render(reverse), "Finding matching listings…");
    await settle(1, reverse, response(reverse));
    exact(render(reverse), reverse);
    assert.equal(pending.length, 2);
  }
});

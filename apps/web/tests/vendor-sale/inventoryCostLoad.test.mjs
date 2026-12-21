// Exercise the mounted inventory component with delayed synthetic reads. No writes.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import * as sales from "../../src/lib/sales/salesDesk.mjs";
import * as allocation from "../../src/lib/sales/acquisitionAllocation.mjs";

const ts = createRequire(import.meta.url)("typescript");
const source = readFileSync(new URL("../../src/components/sales/InventoryCostManager.tsx", import.meta.url), "utf8");
const { outputText } = ts.transpileModule(source, {
  fileName: "InventoryCostManager.tsx",
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
});

function mount() {
  const requests = [], slots = [], effects = [], exports = {};
  let cursor = 0;
  function cached(fn, deps) {
    const i = cursor++;
    if (!slots[i] || deps.some((value, index) => !Object.is(value, slots[i].deps[index]))) {
      slots[i] = { deps, value: fn() };
    }
    return slots[i].value;
  }
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = initial;
      return [slots[i], update => { slots[i] = typeof update === "function" ? update(slots[i]) : update; }];
    },
    useRef(value) {
      const i = cursor++;
      return slots[i] ??= { current: value };
    },
    useMemo: cached,
    useCallback(fn, deps) { return cached(() => fn, deps); },
    useEffect(fn, deps) {
      const i = cursor++;
      if (!slots[i] || deps.some((x, n) => !Object.is(x, slots[i].deps[n]))) {
        effects.push(() => { slots[i]?.close?.(); slots[i] = { deps, close: fn() }; });
      }
    },
  };
  const jsx = (type, props) => ({ type, props });
  vm.runInNewContext(outputText, {
    exports, Error, URLSearchParams,
    require(id) {
      if (id === "react") return react;
      if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (id === "@/lib/sales/acquisitionAllocation.mjs") return allocation;
      if (id === "@/lib/sales/salesDesk.mjs") return sales;
      if (id === "./SalesDesk.module.css") return { default: {} };
      if (id === "lucide-react" || id === "next/link") return {};
      throw Error("Unmocked dependency " + id);
    },
    fetch(url, options) {
      assert.equal(options?.method ?? "GET", "GET");
      const address = new URL(url, "https://inventory.invalid");
      assert.equal(address.origin, "https://inventory.invalid");
      assert.equal(address.pathname, "/api/inventory/acquisition");
      return new Promise((resolve, reject) => requests.push({ query: address.searchParams, resolve, reject }));
    },
  });
  function draw() {
    cursor = 0;
    const root = exports.default();
    effects.splice(0).forEach(fn => fn());
    function all(node) {
      if (Array.isArray(node)) return node.flatMap(all);
      return node?.props ? [node, ...all(node.props.children)] : [];
    }
    return all(root);
  }
  return { draw, requests };
}

const older = { instanceId: "a", gvviId: "GVVI-1", name: "Alpha", acquisitionDate: "2026-11-01" };
const newer = { instanceId: "b", gvviId: "GVVI-2", name: "Beta", acquisitionDate: "2026-11-03" };
for (const order of ["ordered", "late success", "late error", "current error", "current pending"]) {
  test("Inventory date filtering and selection with " + order, async () => {
    const { draw, requests } = mount();
    const date = nodes => nodes.find(n => n.props.type === "date");
    date(draw()).props.onChange({ target: { value: "2026-11-02" } });
    draw();
    assert.equal(requests.length, 4);
    async function finish(i, failure) {
      for (const request of requests.slice(i, i + 2)) {
        assert.equal(request.query.has("from"), i === 2);
        const items = i === 2 ? [newer] : [older, newer];
        const batches = items.map((item, n) => ({
          batchId: item.instanceId, purchasedAt: item.acquisitionDate,
          allocationMethod: "lot-" + item.gvviId, lineCount: 1, remainingCount: 1, soldCount: 0,
          totalPaidMinor: 100 + n, allocatedCogMinor: 100 + n, remainingCogMinor: 100 + n,
          soldRevenueMinor: 0, realizedCogMinor: 0, realizedProfitMinor: 0, remainingEstimatedValueMinor: 150,
        }));
        if (failure) request.reject(new Error(i === 2 ? "Current read failed" : "Old read failed"));
        else request.resolve({ ok: true, json: async () => request.query.has("action") ? { batches } : { items } });
      }
      await new Promise(resolve => setImmediate(resolve));
    }
    if (order === "ordered") await finish(0);
    const loading = list => list.some(n => n.props.children === "Loading exact inventory\u2026");
    const lots = list => list.filter(n => n.type === "small" && Array.isArray(n.props.children))
      .flatMap(n => [...n.props.children].filter(value => typeof value === "string" && value.startsWith("lot-")));
    const selected = list => list.filter(n => n.type === "small" && /^GVVI-/.test(String(n.props.children)))
      .map(n => n.props.children);
    if (order === "current pending") {
      await finish(0);
      const waiting = draw();
      assert.equal(loading(waiting), true);
      assert.deepEqual(lots(waiting), []);
      assert.equal(waiting.filter(n => n.props.type === "checkbox").length, 0);
    }
    await finish(2, order === "current error");
    if (order !== "ordered" && order !== "current pending") await finish(0, order === "late error");
    const nodes = draw();
    assert.equal(date(nodes).props.value, "2026-11-02");
    assert.equal(nodes.filter(n => n.props.role === "alert").length, order === "current error" ? 1 : 0);
    assert.equal(loading(nodes), false);
    if (order === "current error") assert.equal(nodes.find(n => n.props.role === "alert").props.children, "Current read failed");
    assert.deepEqual(lots(nodes), order === "current error" ? [] : ["lot-GVVI-2"]);
    const boxes = list => list.filter(n => n.props.type === "checkbox");
    assert.equal(boxes(nodes).length, order === "current error" ? 0 : 1);
    if (order !== "current error") {
      assert.ok(nodes.some(n => n.type === "strong" && n.props.children[0] === "Beta"));
      nodes.find(n => n.props.children === "Select untracked shown").props.onClick();
      assert.deepEqual(boxes(draw()).map(n => n.props.checked), [true]);
      assert.deepEqual(selected(draw()), ["GVVI-2"]);
    }
    date(draw()).props.onChange({ target: { value: "" } });
    draw();
    assert.equal(requests.length, 6);
    await finish(4);
    const cleared = draw();
    assert.equal(boxes(cleared).length, 2);
    assert.deepEqual(lots(cleared), ["lot-GVVI-1", "lot-GVVI-2"]);
    assert.deepEqual(selected(cleared), order === "current error" ? [] : ["GVVI-2"]);
    assert.deepEqual(boxes(cleared).map(n => n.props.checked), [false, order !== "current error"]);
    assert.equal(cleared.some(n => n.props.role === "alert"), false);
  });
}

// Synthetic storage and hooks exercise the transpiled workspace and money parser.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import vm from "node:vm";

const ts = createRequire(import.meta.url)("typescript");
function source(fileName) {
  return ts.transpileModule(readFileSync(new URL("../../src/" + fileName, import.meta.url), "utf8"), {
    fileName,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
}
const workspace = source("components/vault/CollectorWorkspace.tsx");
const money = {};
vm.runInNewContext(source("lib/vault/collectorMoney.ts"), { exports: money });
const valid = {
  selected: [], agreed: {}, cash: "12.50", cashDirection: "received",
  incoming: [{ key: "k1", cardPrintId: "card", gvId: "GV-test", printingId: "printing",
    name: "Synthetic", context: "Base", finish: "Holo", agreed: "4.05" }],
};
const blank = { selected: [], agreed: {}, incoming: [], cash: "", cashDirection: "none" };

function restore(raw) {
  const slots = [], effects = [], reads = [], writes = [];
  let cursor, initial = true;
  const hooks = {
    useState(initialValue) {
      const i = cursor++;
      if (!(i in slots)) slots[i] = typeof initialValue === "function" ? initialValue() : initialValue;
      return [slots[i], x => { slots[i] = typeof x === "function" ? x(slots[i]) : x; }];
    },
    useEffect(fn) { if (initial) effects.push(fn); },
    useRef(current) { return { current }; },
  };
  const jsx = (type, props, key) => ({ type, props, key });
  const exports = {};
  vm.runInNewContext(workspace, {
    exports, AbortController,
    localStorage: {
      getItem(key) { reads.push(key); return raw; },
      setItem(key, value) { writes.push([key, JSON.parse(value)]); },
    },
    require(id) {
      if (id === "react") return hooks;
      if (id === "react/jsx-runtime") return { jsx, jsxs: jsx };
      if (id === "next/navigation") return { useRouter: () => ({}) };
      if (id === "@/lib/vault/collectorMoney") return money;
      if (["next/link", "@/components/PublicCardImage", "@/lib/vault/collectorWorkspaceActions"].includes(id)) return {};
      throw Error("Unexpected dependency " + id);
    },
  });
  function render() {
    cursor = 0;
    const parent = exports.default({ ownerId: "owner-b", items: [] });
    assert.equal(parent.key, "owner-b");
    const nodes = [];
    function visit(node) {
      if (Array.isArray(node)) return node.forEach(visit);
      if (!node?.props) return;
      nodes.push(node.props);
      visit(node.props.children);
    }
    visit(parent.type(parent.props));
    return nodes;
  }
  render();
  initial = false;
  for (const effect of effects) effect();
  assert.deepEqual(reads, ["collector_trade_v1:owner-b"]);
  let nodes;
  assert.doesNotThrow(() => { nodes = render(); });
  const message = nodes.find(p => p.role === "status")?.children;
  assert.deepEqual(writes, []);
  nodes.find(p => p.children === "Trade workspace").onClick();
  render().find(p => p.children === "Save trade draft").onClick();
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], "collector_trade_v1:owner-b");
  return { message, saved: writes[0][1] };
}

function reject(draft) {
  const result = restore(JSON.stringify(draft));
  assert.equal(result.message, "The local draft could not be restored.");
  assert.deepEqual(result.saved, blank);
}

test("null incoming row cannot crash the next render", () => {
  reject({ ...valid, incoming: [valid.incoming[0], null] });
});

test("invalid nested labels cannot become React children", () => {
  reject({ ...valid, incoming: [{ ...valid.incoming[0], name: { bad: true } }] });
});

test("duplicate incoming keys cannot couple independent edits", () => {
  reject({ ...valid, incoming: [...valid.incoming, ...valid.incoming] });
});

test("invalid negotiated fields leave no partially restored state", () => {
  for (const broken of [{ cash: {} }, { agreed: { id: [] } }, { selected: [null] }, { incoming: {} }]) {
    reject({ ...valid, ...broken });
  }
});

test("valid drafts round trip under the same owner only", () => {
  const result = restore(JSON.stringify(valid));
  assert.equal(result.message, "Private draft restored.");
  assert.deepEqual(result.saved, valid);
  const legacy = { ...valid, incoming: [{ ...valid.incoming[0], gvId: null }] };
  assert.deepEqual(restore(JSON.stringify(legacy)).saved, legacy);
});

test("legacy missing optional fields and unknown amounts remain editable", () => {
  const result = restore(JSON.stringify({ incoming: [{ ...valid.incoming[0], agreed: "" }] }));
  assert.deepEqual(result.saved, { ...blank, incoming: [{ ...valid.incoming[0], agreed: "" }] });
});

test("invalid JSON still shows the existing failure message", () => {
  const result = restore("{");
  assert.equal(result.message, "The local draft could not be restored.");
  assert.deepEqual(result.saved, blank);
});

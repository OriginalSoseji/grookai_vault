import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const rootUrl = new URL("../../", import.meta.url);

function source(relativePath) {
  return readFileSync(new URL(relativePath, rootUrl), "utf8").replaceAll("\r\n", "\n");
}

function json(relativePath) {
  return JSON.parse(source(relativePath));
}

test("web runtime is pinned to the governed Next 16 and React 19 baseline", () => {
  const packageJson = json("apps/web/package.json");

  assert.equal(packageJson.dependencies.next, "16.4.6");
  assert.equal(packageJson.dependencies.react, "19.2.8");
  assert.equal(packageJson.dependencies["react-dom"], "19.2.8");
  assert.equal(packageJson.devDependencies["eslint-config-next"], "16.4.6");
  assert.equal(packageJson.devDependencies.eslint, "9.39.5");
  assert.equal(packageJson.scripts.lint, "eslint . --max-warnings=0");
});

test("web dependency overrides retain the audited transitive security floor", () => {
  const packageJson = json("apps/web/package.json");
  const packageLock = json("apps/web/package-lock.json");

  assert.equal(packageJson.overrides.postcss, "$postcss");
  assert.equal(packageJson.overrides.sharp, "0.35.5");
  assert.equal(packageLock.packages["node_modules/sharp"].version, "0.35.5");
  assert.equal(packageLock.packages["node_modules/next"].version, "16.4.6");
  assert.equal(packageJson.overrides["source-map-js"], "1.2.2");
  assert.equal(packageLock.packages["node_modules/source-map-js"].version, "1.2.2");
  assert.equal(packageJson.overrides["brace-expansion"], "5.0.12");
  assert.equal(packageLock.packages["node_modules/brace-expansion"].version, "5.0.12");
  assert.equal(packageJson.overrides.minimatch, "11.0.10");
  assert.equal(packageLock.packages["node_modules/minimatch"].version, "11.0.10");
  assert.equal(packageJson.overrides["cross-spawn"], "7.1.2");
  assert.equal(packageLock.packages["node_modules/cross-spawn"].version, "7.1.2");
  assert.equal(packageJson.overrides["zod"], "4.6.6");
  assert.equal(packageLock.packages["node_modules/zod"].version, "4.6.6");
  for (const prefix of ["", "backend/"]) {
    const manifest = json(`${prefix}package.json`);
    const lock = json(`${prefix}package-lock.json`);
    assert.equal(manifest.overrides.ws, "8.23.2");
    assert.equal(lock.packages["node_modules/ws"].version, "8.23.2");
    if (prefix === "") {
      assert.equal(manifest.overrides.zod, "4.6.6");
      assert.equal(lock.packages["node_modules/zod"].version, "4.6.6");
      assert.equal(manifest.overrides["trpc-cli"], "0.11.0");
      assert.equal(lock.packages["node_modules/trpc-cli"].version, "0.11.0");
    }
  }
  // npm may nest a different optional wasm version under its consuming package.
  // Preserve the dependency check without requiring one hoisting arrangement.
  for (const name of ["@emnapi/core", "@emnapi/runtime"]) {
    assert.ok(Object.keys(packageLock.packages).some(key =>
      key === `node_modules/${name}` || key.endsWith(`/node_modules/${name}`)), name);
  }
});

test("Next 16 request interception uses proxy and no legacy middleware entrypoint", () => {
  assert.equal(existsSync(new URL("apps/web/src/middleware.ts", rootUrl)), false);
  assert.equal(existsSync(new URL("apps/web/src/proxy.ts", rootUrl)), true);

  const proxy = source("apps/web/src/proxy.ts");
  assert.match(proxy, /export async function proxy\(/);
  assert.match(proxy, /export const config\s*=\s*\{/);
  assert.match(proxy, /matcher:/);
});

test("strict production build deliberately retains the verified webpack engine", () => {
  const buildWrapper = source("scripts/ci/run_next_build_with_system_ca.mjs");

  assert.match(buildWrapper, /"build",\s*"--webpack"/);
});


test("backend retains the patched protobuf7 recursion and wire-boundary floor", () => {
  assert.equal(json("backend/package.json").overrides.protobufjs, "7.6.6");
  assert.equal(json("backend/package-lock.json").packages["node_modules/protobufjs"].version, "7.6.6");
});

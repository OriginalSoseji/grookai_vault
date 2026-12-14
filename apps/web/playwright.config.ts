import { defineConfig } from "@playwright/test";

const configuredPort = Number.parseInt(process.env.GROOKAI_PLAYWRIGHT_PORT ?? "3100", 10);
const port = Number.isFinite(configuredPort) && configuredPort > 0 ? configuredPort : 3100;
const baseURL = `http://127.0.0.1:${port}`;
const reuseExistingServer = process.env.GROOKAI_PLAYWRIGHT_REUSE_SERVER === "1";

const webServerEnv = {
  // Playwright merges this with its parent environment; blank sensitive keys
  // explicitly so removing them here cannot restore inherited credentials.
  ...Object.fromEntries(Object.entries(process.env).map(([key, value]) =>
    [key, /SUPABASE|DATABASE_URL|POSTGRES_URL|SECRET|TOKEN|API_KEY|PASSWORD|VERCEL|BRIDGE_IMPORT|GROOKAI_COLLECTOR_RELEASE|NEXT_PUBLIC_COLLECTOR_/.test(key) ? "" : value],
  )),
  GROOKAI_COLLECTOR_RELEASE_V1: "false",
  NEXT_PUBLIC_COLLECTOR_PREVIEW_READ_ONLY: "true",
  NEXT_PUBLIC_COLLECTOR_STAGING: "false",
  NEXT_PUBLIC_COLLECTOR_FIXTURE_LAB: "false",
  NEXT_PUBLIC_COLLECTOR_HOSTED_STAGING: "false",
  GROOKAI_VISUAL_TEST_MODE: "1",
  SUPABASE_URL: "http://127.0.0.1:54321",
  SUPABASE_PUBLISHABLE_KEY: "local-visual-parity-fixture-key",
} as Record<string, string>;

export default defineConfig({
  testDir: "./tests/parity",
  // These suites use the canonical visual fixture environment. Audit recovery
  // and search suites supply different isolated environments in their configs.
  testMatch: [
    "mobile.visual.spec.ts",
    "mobile.a11y.spec.ts",
    "gvvi-vendor-qr.responsive.spec.ts",
    "release-convergence.spec.ts",
    "collector-refinement.spec.ts",
    "private-trade-owner.spec.ts",
    "binder-refinement-completion.spec.ts",
    "vault-collection.pagination.spec.ts",
    "ebay-seller-workspace.spec.ts",
    "vendor-billing-lifecycle.spec.ts",
    "sets-layout.spec.ts",
  ],
  outputDir: "./test-results/mobile-parity",
  snapshotPathTemplate:
    "{testDir}/__screenshots__/{projectName}/{arg}{ext}",
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 30_000,
  expect: {
    timeout: 8_000,
    toHaveScreenshot: {
      animations: "disabled",
      caret: "hide",
      scale: "css",
      maxDiffPixelRatio: 0.005,
    },
  },
  reporter: process.env.CI
    ? [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]]
    : [["list"], ["html", { outputFolder: "playwright-report", open: "never" }]],
  use: {
    baseURL,
    viewport: { width: 384, height: 824 },
    deviceScaleFactor: 1,
    colorScheme: "dark",
    locale: "en-US",
    timezoneId: "America/Denver",
    contextOptions: {
      reducedMotion: "reduce",
    },
    serviceWorkers: "block",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "canonical-samsung",
      use: {
        browserName: "chromium",
      },
    },
  ],
  webServer: {
    command: `npm run dev -- --webpack --hostname 127.0.0.1 --port ${port}`,
    cwd: ".",
    url: `${baseURL}/visual-fixtures/parity/pulse-empty`,
    timeout: 120_000,
    reuseExistingServer,
    env: webServerEnv,
  },
});

import { test, expect, type Page } from "@playwright/test";

const user = { id: "00000000-0000-0000-0000-000000000001", email: "fixture@example.test", aud: "authenticated", created_at: "2026-09-24T00:00:00Z" };
const session = { user, access_token: `e30.${Buffer.from(JSON.stringify({ exp: 4000000000, sub: user.id })).toString("base64url")}.fixture`,
  refresh_token: "fixture-refresh", expires_in: 3600, token_type: "bearer" };
const replacementUser = { ...user, id: "00000000-0000-0000-0000-000000000002", email: "replacement@example.test" };
const replacementAccessToken = `e30.${Buffer.from(JSON.stringify({ exp: 4000000000, sub: replacementUser.id })).toString("base64url")}.fixture`;
async function intercept(page: Page, immediate = false) {
  const requests: URL[] = [];
  await page.route(/^http:\/\/127\.0\.0\.1:(54321|54361)\//, async (route) => {
    const url = new URL(route.request().url());
    requests.push(url);
    if (url.pathname.endsWith("/signup")) return route.fulfill({ json: immediate ? session : { user, session: null } });
    if (url.pathname.endsWith("/resend")) return route.fulfill({ json: {} });
    if (url.pathname.endsWith("/token")) return route.fulfill({ json: session });
    if (url.pathname.endsWith("/user")) return route.fulfill({ json: route.request().headers().authorization === `Bearer ${replacementAccessToken}` ? replacementUser : user });
    if (url.pathname.endsWith("/logout")) return route.fulfill({ json: {} });
    return route.fulfill({ status: 400, json: { message: "Unexpected fixture request" } });
  });
  await page.route("**/api/telemetry/**", route => route.fulfill({ json: {} }));
  return requests;
}
async function signUp(page: Page) {
  await page.getByRole("button", { name: "Need an account? Sign up", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByLabel("Password", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
}

test("confirmation required explains next action and preserves account destination", async ({ page }, testInfo) => {
  const requests = await intercept(page);
  await page.goto("/login?next=%2Faccount");
  await signUp(page);
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  await expect(page).toHaveURL(/\/login\?next=%2Faccount$/);
  const redirect = new URL(requests.find(url => url.pathname.endsWith("/signup"))!.searchParams.get("redirect_to")!);
  expect(redirect.origin).toBe(new URL(page.url()).origin);
  expect(redirect.pathname).toBe("/auth/callback");
  expect(redirect.searchParams.get("next")).toBe("/account");
  expect(redirect.searchParams.get("flow")).toBe("email");
  await page.screenshot({ path: testInfo.outputPath("confirmation.png") });
  await page.getByRole("button", { name: "Return to sign in" }).click();
  await expect(page.getByLabel("Email", { exact: true })).toHaveValue(user.email);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
  await page.route("**/account", route => route.fulfill({ contentType: "text/html", body: "<h1>Fixture destination</h1>" }));
  await page.getByLabel("Password", { exact: true }).fill("fixture-password-only");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/account$/);
});

test("immediate signup still navigates without a confirmation interstitial", async ({ page }) => {
  await intercept(page, true);
  await page.route("**/account", route => route.fulfill({ contentType: "text/html", body: "<h1>Fixture destination</h1>" }));
  await page.goto("/login?next=%2Faccount");
  await signUp(page);
  await expect(page).toHaveURL(/\/account$/);
});

test("failed confirmation offers sign-in and resend with a safe destination", async ({ page }) => {
  const requests = await intercept(page);
  await page.goto("/login?error=email_confirmation_failed&next=https%3A%2F%2Fexample.invalid");
  await expect(page.locator("form").getByRole("alert")).toContainText("confirmation link");
  await page.getByRole("button", { name: "Resend confirmation email" }).click();
  await expect(page.locator("form").getByRole("alert")).toContainText("Enter your email address first");
  await page.getByLabel("Email", { exact: true }).fill(user.email);
  await page.getByRole("button", { name: "Resend confirmation email" }).click();
  await expect(page.getByRole("heading", { name: "Check your email" })).toBeVisible();
  const redirect = new URL(requests.find(url => url.pathname.endsWith("/resend"))!.searchParams.get("redirect_to")!);
  expect(redirect.searchParams.get("next")).toBe("/vault");
});

const ownerBoundaryFixture = "/visual-fixtures/session-owner-boundary";
async function openOwnerBoundary(page: Page) {
  await intercept(page, true);
  await page.goto(`/login?next=${encodeURIComponent(ownerBoundaryFixture)}`);
  await signUp(page);
  await expect(page).toHaveURL(new RegExp(`${ownerBoundaryFixture}$`));
  await expect(page.getByRole("button", { name: "Same owner session", exact: true })).toBeEnabled();
  await expect(page.getByRole("heading", { name: "Owner A private content" })).toBeVisible();
}

test("same-owner session replacement preserves the existing private draft", async ({ page }) => {
  await openOwnerBoundary(page);
  await page.getByLabel("Private draft", { exact: true }).fill("Keep this owner's draft");
  await page.getByRole("button", { name: "Same owner session", exact: true }).click();
  await expect(page.getByText("Fixture Auth complete", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Private draft", { exact: true })).toHaveValue("Keep this owner's draft");
});

for (const action of ["Replace owner session", "End owner session"]) {
  test(`${action} clears old private children before a pending document response`, async ({ page }) => {
    await openOwnerBoundary(page);
    await page.getByLabel("Private draft", { exact: true }).fill("Previous owner private draft");
    await page.evaluate(() => {
      sessionStorage.removeItem("owner-boundary-before-navigation");
      window.addEventListener("beforeunload", () => {
        sessionStorage.setItem("owner-boundary-before-navigation", JSON.stringify({
          oldHeadingPresent: Array.from(document.querySelectorAll("h1"))
            .some((heading) => heading.textContent === "Owner A private content"),
          privateDraftPresent: Array.from(document.querySelectorAll("label"))
            .some((label) => label.textContent === "Private draft"),
        }));
      }, { once: true });
    });
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    let observed!: () => void;
    const navigation = new Promise<void>((resolve) => { observed = resolve; });
    await page.route(`**${ownerBoundaryFixture}`, async (route) => {
      if (!route.request().isNavigationRequest()) return route.continue();
      observed();
      await gate;
      return route.fulfill({ contentType: "text/html", body: "<h1>Fresh session document</h1>" });
    });
    const clicking = page.getByRole("button", { name: action, exact: true }).click();
    try {
      await navigation;
    } finally { release(); }
    await clicking;
    await expect(page.getByRole("heading", { name: "Fresh session document" })).toBeVisible();
    // Read the old document's beforeunload observation after navigation. This
    // proves removal before the replacement response, without browser-driver
    // auto-waits that prevent inspecting a document during navigation.
    const beforeNavigation = await page.evaluate(() =>
      sessionStorage.getItem("owner-boundary-before-navigation"));
    expect(beforeNavigation).not.toBeNull();
    expect(JSON.parse(beforeNavigation!))
      .toEqual({ oldHeadingPresent: false, privateDraftPresent: false });
  });
}

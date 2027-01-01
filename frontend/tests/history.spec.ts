import { test, expect, type Page } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import { readFileSync } from "node:fs";

let server: ViteDevServer;
const problem = { id: 43, title: "Published Echo", description: "Echo the input line." };
const attempt = {
  id: 72, problemId: problem.id, title: problem.title, language: "cpp",
  createdAt: "2026-12-23T10:00:00Z", status: "completed", verdict: "Wrong Answer",
};
test.beforeAll(async () => {
  server = await createServer({ mode: "live", server: { host: "127.0.0.1", port: 0, hmr: false } });
  await server.listen();
});
test.afterAll(async () => { await server?.close(); });

async function login(page: Page, name = "a") {
  await page.getByLabel("Email").fill(name + "@example.test");
  await page.getByLabel("Password").fill("test-only");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByText("Open Published Echo")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/auth/login", route => {
    const { email } = route.request().postDataJSON();
    return route.fulfill({ json: { token: email, user: { email, id: email.startsWith("a") ? 1 : 2 } } });
  });
  await page.route("**/api/problems", route => route.fulfill({ json: { problems: [problem] } }));
  await page.route("**/api/problems/43", route => route.fulfill({ json: { problem } }));
  await page.goto(server.resolvedUrls!.local[0]);
  await login(page);
});

test("double click, missing reply and keyboard recovery only read status", async ({ page }) => {
  const posts: unknown[] = [];
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  page.on("dialog", async d => { errors.push(d.message()); await d.dismiss(); });
  await page.route("**/api/submissions", route => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { submissions: [attempt] } });
    posts.push(route.request().postDataJSON());
    return route.abort("failed");
  });
  await page.route("**/api/submissions/72", route => route.fulfill({
    json: { submission: { ...attempt, stderr: "diagnostic".repeat(1500), stdout: "" } },
  }));
  await page.getByText("Open Published Echo").click();
  await page.getByLabel("Editor language").selectOption("cpp");
  await expect(page.locator(".monaco-editor")).toBeVisible();
  await page.getByText("Submit solution").dblclick();
  await expect(page.getByText(/No automatic retry/)).toBeVisible();
  await page.getByText("Check saved submissions").click();
  await page.getByRole("button", { name: /#72/ }).press("Enter");
  await expect(page.getByLabel("Submission result")).toContainText("Wrong Answer");
  expect(posts).toEqual([{ problemId: 43, language: "cpp", source: readFileSync("src/echo.cpp","utf8") }]);
  expect(errors).toEqual([]);
});

test("mobile private history, logout, second login and fresh read", async ({ page }) => {
  const owner = "Bearer a@example.test";
  await page.route("**/api/submissions", route => route.fulfill({
    json: { submissions: route.request().headers().authorization === owner ? [attempt] : [] },
  }));
  await page.route("**/api/submissions/72", route => route.fulfill({
    status: 404, json: { error: { code: "NOT_FOUND" } },
  }));
  await page.setViewportSize({ width: 390, height: 844 });
  async function nav(label: string) {
    await page.getByLabel("Toggle navigation").click();
    await page.getByRole("button", { name: label, exact: true }).click();
  }
  await nav("Submissions");
  await expect(page.getByText(/#72/)).toBeVisible();
  await page.screenshot({ path: "test-results/history-phone.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await nav("Sign out");
  await login(page, "b");
  await nav("Submissions");
  await expect(page.getByText("No submissions yet.")).toBeVisible();
  await page.getByLabel("Submission ID").fill("72");
  await page.getByText("Retrieve result").click();
  await expect(page.getByRole("alert")).toContainText("unavailable for your account");
  await expect(page.getByText(/#72/)).toHaveCount(0);
  await nav("Sign out");
  await login(page);
  await nav("Submissions");
  await expect(page.getByText(/#72/)).toBeVisible();
});

test("validation preserves edited C, timeout checks the allocated ID without replay", async ({ page }) => {
  const bodies: string[] = [];
  const alerts: string[] = [];
  page.on("pageerror", e => alerts.push(e.message));
  page.on("dialog", async d => { alerts.push(d.message()); await d.dismiss(); });
  await page.route("**/api/submissions", route => {
    if (route.request().method() === "GET") return route.fulfill({ json: { submissions: [] } });
    bodies.push(route.request().postDataJSON().source);
    if (bodies.length === 1)
      return route.fulfill({ status: 422, json: { error: { code: "UNSUPPORTED_FIXTURE" } } });
    return route.fulfill({ status: 504, headers: { Location: "/api/submissions/80" },
      json: { error: { code: "EXECUTION_TIMEOUT" } } });
  });
  await page.route("**/api/submissions/80", route => route.fulfill({
    json: { submission: { id: 80, problemId: 43, language: "c", status: "pending" } },
  }));
  await page.getByText("Open Published Echo").click();
  await page.locator(".monaco-editor .view-lines").click({ position: { x: 80, y: 15 } });
  await page.keyboard.press("Control+Home");
  await page.keyboard.type("//review");
  await page.getByText("Submit solution").click();
  await expect(page.getByText(/This problem or language is unavailable/)).toBeVisible();
  await expect(page.locator(".view-lines")).toContainText("//review");
  await expect(page.getByLabel("Editor language")).toHaveValue("c");
  await page.getByText("Restore source").click();
  await page.getByText("Submit solution").click();
  await page.getByText("View saved submission #80").click();
  await expect(page.getByLabel("Submission result")).toContainText("Pending");
  const c = readFileSync("src/echo.c", "utf8");
  expect(bodies).toEqual(["//review" + c, c]);
  expect(alerts).toEqual([]);
});

test("late history authentication error cannot sign out a student after navigation", async ({ page }) => {
  let resume!: () => void;
  const gate = new Promise<void>(resolve => { resume = resolve; });
  await page.route("**/api/submissions", async route => {
    await gate;
    await route.fulfill({ status: 401, json: {} });
  });
  const reply = page.waitForResponse("**/api/submissions");
  await page.getByRole("button", { name: "Submissions", exact: true }).click();
  await expect(page.getByText("Loading history…")).toBeVisible();
  await page.getByRole("button", { name: "Problems", exact: true }).click();
  resume();
  await (await reply).finished();
  await expect(page.getByText("Open Published Echo")).toBeVisible();
});

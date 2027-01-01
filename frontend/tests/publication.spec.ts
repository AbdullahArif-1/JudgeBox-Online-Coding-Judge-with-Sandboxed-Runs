import { test, expect, type Page } from "@playwright/test";
import { createServer, type ViteDevServer } from "vite";
import AxeBuilder from "@axe-core/playwright";

let server: ViteDevServer;
let url: string;
test.beforeAll(async () => {
  server = await createServer({
    mode: "live",
    server: { host: "127.0.0.1", port: 0, hmr: false },
  });
  await server.listen();
  url = server.resolvedUrls!.local[0];
});
test.afterAll(async () => {
  await server?.close();
});

const draft = {
  title: "Echo lab",
  configuration: "echo",
  description: "Echo the input line.",
  exampleInput: "hello",
  exampleOutput: "hello",
};

async function signIn(page: Page, role = "instructor", direct = true) {
  await page.route("**/api/auth/login", (route) =>
    route.fulfill({
      json: {
        token: "test-session",
        user: { id: 7, email: "lab@example.test", role },
      },
    }),
  );
  await page.route("**/api/problems", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { problems: [] } });
    return route.fallback();
  });
  await page.goto(url + (direct ? "#/instructor/publish" : ""));
  await page.getByLabel("Email").fill("lab@example.test");
  await page.getByLabel("Password").fill("test-only");
  await page.getByRole("button", { name: "Sign in" }).click();
  if (!direct)
    await page.getByRole("navigation").getByText("Publish problem").click();
}

async function fill(page: Page) {
  await page.getByLabel("Judge configuration").selectOption("echo");
  await page.getByLabel("Problem title").fill(draft.title);
  await page.getByLabel("Example input").fill(draft.exampleInput);
  await page.getByLabel("Example output").fill(draft.exampleOutput);
}

for (const [width, height] of [
  [1366, 768],
  [768, 1024],
  [390, 844],
  [360, 800],
]) {
  test(`live publication form and keyboard validation at ${width}x${height}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await signIn(page, "instructor", width !== 1366);
    const submit = page.locator("form button");
    await submit.click();
    await expect(page.getByLabel("Problem title")).toBeFocused();
    await fill(page);
    await expect(page.getByLabel("Problem statement")).toHaveAttribute(
      "readonly",
      "",
    );
    await expect(submit).toBeEnabled();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBeTruthy();
    await page.screenshot({
      path: `artifacts/screenshots/publish-${width}.png`,
      fullPage: true,
    });
    if (width === 1366) {
      const scan = await new AxeBuilder({ page })
        .include(".publication")
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(scan.violations.map((v) => v.id)).toEqual([]);
    }
    await page.getByLabel("Example output").fill("different");
    await page.keyboard.press("Tab");
    await expect(submit).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("alert")).toContainText("must match");
    await expect(page.getByLabel("Problem title")).toHaveValue(draft.title);
  });
}

test("refresh requires login and explicit sign-out clears the instructor link", async ({
  page,
}) => {
  await signIn(page);
  await expect(page.getByLabel("Problem title")).toBeEnabled();
  await page.reload();
  await expect(page.getByLabel("Problem title")).toHaveCount(0);
  await page.getByLabel("Email").fill("lab@example.test");
  await page.getByLabel("Password").fill("test-only");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByLabel("Problem title")).toBeEnabled();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(url);
  await expect(page.getByLabel("Email")).toBeVisible();
});

test("student direct link falls back to the catalogue and has no publish action", async ({
  page,
}) => {
  await signIn(page, "student");
  await expect(
    page.getByRole("heading", { name: "Problem catalogue" }),
  ).toBeVisible();
  await expect(page.getByText("Publish problem")).toHaveCount(0);
  await expect(page).toHaveURL(url);
  await expect(page.getByText("No problems available.")).toBeVisible();
});

test("one POST while pending, public confirmation and returned workspace ID", async ({
  page,
}) => {
  let count = 0;
  let resume!: () => void;
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  await page.route("**/api/problems", async (route) => {
    count++;
    expect(route.request().postDataJSON()).toEqual(draft);
    await gate;
    await route.fulfill({
      status: 201,
      json: { problem: { id: 42, title: draft.title } },
    });
  });
  await page.route("**/api/problems/42", (route) =>
    route.fulfill({
      json: {
        problem: {
          id: 42,
          ...draft,
          inputFormat: "Line",
          outputFormat: "Line",
          constraints: "Approved source",
        },
      },
    }),
  );
  await signIn(page);
  await fill(page);
  await page.locator("form").evaluate((form) => {
    form.requestSubmit();
    form.requestSubmit();
  });
  await expect(page.getByRole("status")).toContainText("Publishing");
  await expect(page.locator("form button")).toBeDisabled();
  resume();
  await expect(page.getByRole("status")).toContainText("Published #42");
  expect(count).toBe(1);
  await page.getByText("Open published problem").click();
  await expect(page.getByRole("heading", { name: draft.title })).toBeVisible();
  await expect(page.locator(".example pre")).toHaveText(["hello", "hello"]);
});

test("network and API failures preserve entries, expiry clears the session", async ({
  page,
}) => {
  let attempt = 0;
  await page.route("**/api/problems", (route) => {
    if (++attempt === 1) return route.abort();
    return route.fulfill({
      status: attempt === 2 ? 409 : 401,
      json: { error: {} },
    });
  });
  await signIn(page);
  await fill(page);
  for (const message of ["could not be confirmed", "already exists"]) {
    await page.locator("form button").click();
    await expect(page.getByRole("alert")).toContainText(message);
    await expect(page.getByLabel("Example input")).toHaveValue("hello");
    await expect(page.getByLabel("Problem title")).toHaveValue("Echo lab");
  }
  await page.locator("form button").click();
  await expect(page.getByRole("alert")).toContainText("session expired");
  await expect(page.getByLabel("Problem title")).toHaveCount(0);
});

test("student opens live leaderboard and returns to login on expiry", async ({ page }) => {
  let expired = false;
  await page.route("**/api/leaderboard?*", (route) => {
    expect(route.request().headers().authorization).toBe("Bearer test-session");
    return expired
      ? route.fulfill({ status: 401, json: {} })
      : route.fulfill({ json: { entries: [{ rank: 1, displayName: "Lab winner", score: 2 }] } });
  });
  await signIn(page, "student");
  await page.getByRole("navigation").getByText("Leaderboard").click();
  await expect(page.getByText("Lab winner")).toBeVisible();
  expired = true;
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText(/session expired/)).toBeVisible();
  await expect(page.getByText("Lab winner")).toHaveCount(0);
});

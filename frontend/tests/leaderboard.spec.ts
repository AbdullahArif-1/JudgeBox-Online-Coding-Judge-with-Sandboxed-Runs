import { test, expect } from "@playwright/test";

test("lab page handles mobile loading, empty, retry and expired sessions", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  let requests = 0;
  let release!: () => void;
  const waiting = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/api/leaderboard?*", async route => {
    expect(route.request().headers().authorization).toBe("Bearer fixture");
    const n = ++requests;
    if (n === 1) await waiting;
    if (n === 2 || n === 4) return route.fulfill({ status: n === 2 ? 503 : 401 });
    return route.fulfill({ json: { entries: n === 1 ? [] : [
      { rank: 1, displayName: "Student B", score: 2 },
      { rank: 2, displayName: "Student A", score: 1 },
    ] } });
  });
  await page.goto("/");
  await page.evaluate(async () => {
    const path = "/src/labBoard.ts";
    const css = "/src/leaderboard.css";
    await import(css);
    const { mountLabBoard } = await import(path);
    const host = document.createElement("main");
    host.style.padding = "16px";
    document.body.replaceChildren(host);
    mountLabBoard(host, "fixture", () => { host.textContent = "Sign in again"; });
  });
  await expect(page.getByText("Loading standings…")).toBeVisible();
  release();
  await expect(page.getByText(/No solves yet/)).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await page.getByRole("button", { name: "Retry" }).click();
  await expect(page.getByRole("cell", { name: "Student B" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: "test-results/lab-phone.png" });
  await page.setViewportSize({ width: 1366, height: 768 });
  await expect(page.getByRole("table")).toBeVisible();
  await page.getByRole("button", { name: "Refresh" }).click();
  await expect(page.getByText("Sign in again")).toBeVisible();
});

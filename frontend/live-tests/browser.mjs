import { chromium, expect } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";

const phase = process.argv[2] ?? "submit";
assert.ok(["submit", "restore", "outage"].includes(phase));
const password = process.env.DEMO_PASSWORD;
if (!password) throw new Error("Run demo/prepare.sh and load .env.demo first");
const url = "http://127.0.0.1:" + (process.env.DEMO_PORT || 3180);
const browser = await chromium.launch({
  channel: process.env.JUDGEBOX_BROWSER || "chrome",
});
const dir = "artifacts/live";
await mkdir(dir, { recursive: true });
try {
  const page = await browser.newPage({
    baseURL: url,
    viewport: { width: 1440, height: 950 },
  });
  page.setDefaultTimeout(30000);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const screenshot = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: dir + "/" + name + ".png", fullPage: true });
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.stack || e.message));
  const response = (path, method) =>
    page.waitForResponse(
      (r) =>
        new URL(r.url()).pathname === "/api/" + path &&
        r.request().method() === method,
      { timeout: 145000 },
    );
  const submit = async (status) => {
    const result = response("submissions", "POST");
    await button("Submit solution").click();
    const reply = await result;
    assert.equal(reply.status(), status);
    return reply;
  };
  await page.goto("/");
  await expect(button("Sign in")).toBeVisible();
  if (phase === "submit") {
    await screenshot("login");
    for (const path of ["problems", "submissions/1"]) {
      assert.equal((await page.request.get("/api/" + path)).status(), 401);
    }
    assert.equal(
      (await page.request.post("/api/submissions", { data: {} })).status(),
      401,
    );
    await page.getByLabel("Email").fill("student@example.test");
    await page.getByLabel("Password").fill("invalid-" + password.length);
    await button("Sign in").click();
    await expect(page.locator(".inline-error[role=alert]")).toContainText("Incorrect");
  }
  await page.getByLabel("Email").fill("student@example.test");
  await page.getByLabel("Password").fill(password);
  await button("Sign in").click();
  await expect(button("Open Echo")).toBeVisible({ timeout: 15000 });
  assert.ok(
    await page.evaluate(
      () => localStorage.length === 0 && sessionStorage.length === 0,
    ),
  );
  if (phase === "restore") {
    const records = JSON.parse(await readFile(dir + "/records.json", "utf8"));
    await button("Submissions").click();
    for (const record of records) {
      await page.getByLabel("Submission ID").fill(String(record.id));
      const pending = response("submissions/" + record.id, "GET");
      await button("Retrieve result").click();
      assert.deepEqual((await (await pending).json()).submission, record);
      await expect(page.locator(".result")).toContainText("Accepted");
    }
    await screenshot("stored");
    await page.getByLabel("Submission ID").fill("0");
    await button("Retrieve result").click();
    await expect(page.locator(".inline-error[role=alert]")).toContainText("positive");
    await button("Sign out").click();
    await expect(button("Sign in")).toBeVisible();
  } else {
    if (phase === "submit") await screenshot("catalogue");
    await button("Open Echo").click();
    const lines = page.locator(".monaco-editor .view-lines").first();
    await expect(lines).toBeVisible({ timeout: 30000 });
    if (phase === "outage") {
      const reply = await submit(503);
      const path = reply.headers().location;
      assert.match(path, /^\/api\/submissions\/[1-9]\d*$/);
      await expect(page.locator(".inline-error[role=alert]")).toContainText("unavailable");
      const pending = response(path.slice(5), "GET");
      await page.getByText("View saved submission", { exact: false }).click();
      const row = (await (await pending).json()).submission;
      assert.equal(row.status, "failed");
      assert.equal(row.errorCode, "SERVICE_UNAVAILABLE");
      await expect(page.locator(".result")).toContainText(
        "SERVICE_UNAVAILABLE",
      );
      await screenshot("outage");
    } else {
      await lines.click({ position: { x: 80, y: 15 } });
      await page.keyboard.press("Control+End");
      await page.keyboard.type("// changed");
      await expect(lines).toContainText("// changed");
      await button("Submissions").click();
      await expect(page.getByLabel("Submission ID")).toBeVisible();
      await button("Workspace").click();
      await expect(lines).toContainText("// changed");
      const rejected = await submit(422);
      const expected = (await readFile("src/echo.c", "utf8")) + "// changed";
      assert.equal(rejected.request().postDataJSON().source, expected);
      await expect(page.locator(".inline-error[role=alert]")).toContainText("approved");
      await button("Restore source").click();
      const records = [];
      for (const language of ["c", "cpp"]) {
        if (language === "cpp")
          await page.getByLabel("Editor language").selectOption("cpp");
        await expect(lines).toContainText(
          language === "cpp" ? "iostream" : "stdio.h",
        );
        const reply = await submit(201);
        const row = (await reply.json()).submission;
        assert.equal(row.language, language);
        assert.equal(row.status, "completed");
        assert.equal(row.verdict, "Accepted");
        assert.equal(row.stdout, "JudgeBox\n");
        await expect(page.locator(".result")).toContainText(
          "Submission #" + row.id,
        );
        await expect(page.locator(".console pre")).toContainText("JudgeBox");
        records.push(row);
        await screenshot("accepted-" + language);
      }
      assert.notEqual(records[0].id, records[1].id);
      await writeFile(dir + "/records.json", JSON.stringify(records));
      const last = records[1];
      const pending = response("submissions/" + last.id, "GET");
      await button("View saved submission #" + last.id).click();
      assert.deepEqual((await (await pending).json()).submission, last);
      await expect(page.locator(".result")).toContainText("Accepted");
      await page.setViewportSize({ width: 390, height: 844 });
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1,
        ),
      );
      await page.reload();
      await expect(button("Sign in")).toBeVisible();
    }
  }
  assert.deepEqual(errors, []);
  console.log("PASS live browser", phase);
} finally {
  await browser.close();
}

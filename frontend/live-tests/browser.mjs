import { chromium, expect } from "@playwright/test";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import assert from "node:assert/strict";

const phase = process.argv[2] ?? "submit";
assert.ok(["submit", "restore", "outage"].includes(phase));
const password = process.env.DEMO_PASSWORD;
if (!password) throw new Error("Use demo/e2e.sh with an isolated Compose project");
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
  const login = async (alias) => {
    await page.getByLabel("Email").fill(alias + "@example.test");
    const credentials = {
      instructor: process.env.TEACHER_PASSWORD,
      "student-a": process.env.STUDENT_A_PASSWORD,
      "student-b": process.env.STUDENT_B_PASSWORD,
    };
    await page.getByLabel("Password").fill(credentials[alias]);
    const pending = response("auth/login", "POST");
    await button("Sign in").click();
    const { token } = await (await pending).json();
    assert.ok(token);
    return { Authorization: "Bearer " + token };
  };
  await page.goto("/");
  await expect(button("Sign in")).toBeVisible();
  if (phase === "submit") {
    await screenshot("login");
    await login("instructor");
    await button("Publish problem").click();
    const title = "Double a number · " + new Date().toISOString().slice(11, 19);
    await page.getByLabel("Problem title").fill(title);
    await page.getByLabel("Problem statement").fill("Read one integer and print twice its value.");
    await page.getByLabel("Example input").fill("5");
    await page.getByLabel("Example output").fill("10");
    await page.getByLabel("Hidden case count").selectOption("1");
    await page.getByLabel("Hidden input 1").fill("3927");
    await page.getByLabel("Expected output 1").fill("7854");
    await screenshot("publish");
    const publication = response("problems", "POST");
    await page.locator("form button").click();
    const published = await publication;
    assert.equal(published.status(), 201);
    const { problem } = await published.json();
    await page.getByText("Open published problem").click();
    await expect(page.getByRole("heading", { name: title })).toBeVisible();
    await button("Sign out").click();
    const headers = await login("student-a");
    const denied = await page.request.post("/api/problems", {
      headers, data: published.request().postDataJSON(),
    });
    assert.equal(denied.status(), 403);
    await button("Open " + title).press("Enter");
    await expect(page.locator(".monaco-editor").first()).toBeVisible({ timeout: 30000 });
    const scores = async () => {
      const result = await page.request.get("/api/leaderboard?labId=1", { headers });
      assert.equal(result.status(), 200);
      return (await result.json()).entries.find(e => e.displayName === "Student A")?.score ?? 0;
    };
    const before = await scores();
    const detail = await page.request.get("/api/problems/" + problem.id, { headers });
    assert.doesNotMatch(await detail.text(), /hiddenCases|3927|7854/);
    const edit = async (program) => {
      await page.locator(".monaco-editor .view-lines").first().click({position:{x:60,y:12}});
      await page.keyboard.press("Control+a");
      await page.keyboard.insertText(program);
    };
    await edit('#include <stdio.h>\nint main(){puts("10");}');
    const wrong = (await (await submit(201)).json()).submission;
    assert.equal(wrong.verdict, "Wrong Answer");
    assert.equal(wrong.stdout, "10\n");
    assert.equal(wrong.stderr, "");
    for (const [source, verdict] of [
      ["int main( {", "Compilation Error"],
      ["int main(){return 2;}", "Runtime Error"],
      ["int main(){for(;;){}}", "Time Limit Exceeded"],
      ["#include <stdlib.h>\nint main(){void *volatile p=malloc(2147483648ULL);return !p;}", "Memory Limit Exceeded"],
    ]) {
      const res = await page.request.post("/api/submissions", {
        headers, data: { source, problemId: problem.id, language: "c" },
      });
      assert.equal(res.status(), 201);
      const {submission} = await res.json();
      assert.equal(submission.verdict, verdict);
      const saved = await page.request.get("/api/submissions/" + submission.id, {headers});
      assert.deepEqual((await saved.json()).submission, submission);
    }
    assert.equal(await scores(), before);
    await edit('#include <stdio.h>\nint main(void) {\n    int n;\n    scanf("%d", &n);\n    printf("%d\\n", 2*n);\n    return 0;\n}');
    let id;
    for (let attempt = 0; attempt < 2; attempt++) {
      const reply = await submit(201);
      const { submission } = await reply.json();
      id = submission.id;
      assert.equal(submission.problemId, problem.id);
      assert.equal(submission.verdict, "Accepted");
      await expect(page.locator(".result")).toContainText("Submission #" + id);
      assert.equal(await scores(), before + 1);
    }
    await screenshot("double");
    await button("Submissions").click();
    const saved = response("submissions/" + id, "GET");
    await page.locator(".attempt").filter({ hasText: "#" + id + " " }).click();
    assert.equal((await (await saved).json()).submission.id, id);
    await button("Leaderboard").click();
    await expect(page.getByText("Student A", { exact: true })).toBeVisible();
    await button("Sign out").click();
    const other = await login("student-b");
    assert.equal((await page.request.get("/api/submissions/" + id, { headers: other })).status(), 404);
    const list = await page.request.get("/api/submissions", { headers: other });
    assert.equal(list.status(), 200);
    assert.ok((await list.json()).submissions.every(row => row.id !== id));
    await button("Sign out").click();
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
      const changed = await submit(201);
      const expected = (await readFile("src/echo.c", "utf8")) + "// changed";
      assert.equal(changed.request().postDataJSON().source, expected);
      assert.equal((await changed.json()).submission.verdict, "Accepted");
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

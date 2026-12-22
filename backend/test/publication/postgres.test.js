import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { openDatabase } from "../../db/connection.mjs";
import { migrate } from "../../db/migrate.mjs";
import { demoEmail, seed } from "../../db/seed/echo.mjs";
import { createApp } from "../../dist/app.js";
import { createPostgresRepositories } from "../../dist/repositories/postgres.js";

test("seeded student cannot insert problems or cases via Express", async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const admin = openDatabase(url.href);
  const schema = "publish_" + randomUUID().replaceAll("-", "");
  url.searchParams.set("options", "-c search_path=" + schema);
  const pool = openDatabase(url.href);
  t.after(async () => {
    await pool.end();
    try {
      await admin.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
    } finally {
      await admin.end();
    }
  });
  await admin.query("CREATE SCHEMA " + schema);
  await migrate(pool);
  const password = randomBytes(24).toString("hex");
  await seed(pool, password);
  const app = createApp(
    { key: randomBytes(32) },
    createPostgresRepositories(pool),
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/api";
  const headers = { "Content-Type": "application/json" };
  const login = await fetch(base + "/auth/login", {
    method: "POST",
    headers,
    body: JSON.stringify({ email: demoEmail, password }),
  });
  assert.equal(login.status, 200);
  const { token } = await login.json();
  const counts = async () =>
    (
      await pool.query(
        "SELECT (SELECT count(*) FROM problems) AS problems, (SELECT count(*) FROM test_cases) AS cases",
      )
    ).rows[0];
  const before = await counts();
  const response = await fetch(base + "/problems", {
    method: "POST",
    headers: { ...headers, Authorization: "Bearer " + token },
    body: JSON.stringify({
      title: "Echo lab",
      configuration: "echo",
      description: "Echo the input line.",
      exampleInput: "hello",
      exampleOutput: "hello",
    }),
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), {
    error: { code: "FORBIDDEN", message: "Access denied." },
  });
  const after = await counts();
  t.diagnostic(JSON.stringify({ before, after }));
  assert.deepEqual(after, before);
});

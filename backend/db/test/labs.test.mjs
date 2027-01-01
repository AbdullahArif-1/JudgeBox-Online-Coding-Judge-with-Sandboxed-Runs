import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { test } from "node:test";
import { openDatabase } from "../connection.mjs";
import { migrate } from "../migrate.mjs";
import { seed } from "../seed/echo.mjs";
import { seedLabs, record, echoBody } from "../seed/labs.mjs";
import { createPostgresRepositories } from "../../dist/repositories/postgres.js";
import { publication } from "../../dist/services/publication.js";
import { createApp } from "../../dist/app.js";
import express from "express";
import { authenticate, loginRouter } from "../../dist/auth/index.js";
import { leaderboardRouter } from "../../dist/routes/leaderboard.js";
import { errorHandler } from "../../dist/middleware/errors.js";
import { once } from "node:events";

test("isolated lab fixture, private history, persistence and instructor publication", async (t) => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const admin = openDatabase(url.href);
  const schema = "labs_" + randomUUID().replaceAll("-", "");
  await admin.query("CREATE SCHEMA " + schema);
  url.searchParams.set("options", "-c search_path=" + schema);
  let pool = openDatabase(url.href);
  t.after(async () => {
    await pool.end();
    try { await admin.query("DROP SCHEMA " + schema + " CASCADE"); }
    finally { await admin.end(); }
  });
  const password = randomBytes(24).toString("hex");
  const expected = [
    { rank: 1, displayName: "Student B", score: 2 },
    { rank: 2, displayName: "Student A", score: 1 },
  ];
  for (let run = 0; run < 2; run++) {
    await migrate(pool);
    await seed(pool, password);
    await seedLabs(pool, password);
    assert.deepEqual(await createPostgresRepositories(pool).getLeaderboard(1), expected);
  }
  await pool.end();
  pool = openDatabase(url.href);
  const repo = createPostgresRepositories(pool);
  assert.deepEqual(await repo.getLeaderboard(1), expected);
  t.diagnostic(JSON.stringify({ entries: await repo.getLeaderboard(1) }));
  const { a, b, teacher, second } = await seedLabs(pool, password);
  assert.deepEqual(await repo.getLeaderboard(2), [{ rank: 1, displayName: "Student A", score: 1 }]);
  assert.equal(await repo.getLeaderboard(3), null);
  // Exercise the exported router with real login and PostgreSQL, without
  // editing the release owner's shared app registration.
  const config = { key: randomBytes(32) };
  const app = express();
  app.use("/api/auth", loginRouter(config, repo));
  app.use("/api/leaderboard", authenticate(config), leaderboardRouter(repo));
  app.use(errorHandler);
  const listener = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => listener.close(resolve)));
  await once(listener, "listening");
  const base = "http://127.0.0.1:" + listener.address().port + "/api";
  const session = await fetch(base + "/auth/login", {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "student-a@example.test", password }),
  });
  assert.equal(session.status, 200);
  const bearer = (await session.json()).token;
  const standings = async () => {
    const res = await fetch(base + "/leaderboard?labId=1", {
      headers: { Authorization: "Bearer " + bearer },
    });
    assert.equal(res.status, 200);
    return res.json();
  };
  assert.deepEqual(await standings(), { entries: expected });
  const history = await repo.listOwnedSubmissions(a);
  const theirs = await repo.listOwnedSubmissions(b);
  assert.equal(history.length, 6);
  assert.equal(theirs.length, 2);
  assert.equal(new Set(history.map(x => x.createdAt)).size, 1);
  assert.ok(history.every((x, i) => !i || x.id < history[i-1].id));
  assert.deepEqual(Object.keys(history[0]).sort(),
    ["createdAt","id","language","problemId","status","title","verdict"]);
  assert.ok(history.some(x => x.status === "pending" && !("verdict" in x)));
  for (const row of theirs) {
    assert.ok(!history.some(x => x.id === row.id));
    assert.equal(await repo.findOwnedSubmission(a, row.id), null);
  }
  await record(repo, a, second, "Accepted");
  const student = await repo.findUserByEmail("student@example.test");
  await pool.query("UPDATE users SET display_name='Student C' WHERE id=$1", [student.id]);
  await record(repo, student.id, second, "Accepted");
  for (let i = 0; i < 3; i++) assert.deepEqual((await standings()).entries, [
    { rank: 1, displayName: "Student A", score: 2 },
    { rank: 1, displayName: "Student B", score: 2 },
    { rank: 3, displayName: "Student C", score: 1 },
  ]);
  t.diagnostic(JSON.stringify({ ties: await standings() }));
  await pool.query("UPDATE problems SET published=false WHERE id=$1", [second]);
  assert.ok(!(await repo.listProblems()).some(p => p.id === second));
  assert.equal(await repo.getPublicProblem(second), null);
  assert.equal(await repo.getJudgeProblem(second, "c"), null);
  await assert.rejects(repo.createSubmission({
    userId: a, problemId: second, language: "c", sourceSha256: "0".repeat(64),
  }), { code: "NOT_FOUND" });
  assert.equal((await repo.listOwnedSubmissions(a)).length, 7);
  await assert.rejects(repo.publishProblem(publication(echoBody, a)), { code: "FORBIDDEN" });

  const server = createApp({ key: randomBytes(32) }, repo).listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const post = (path, body, token) => fetch("http://127.0.0.1:" + server.address().port + "/api/" + path, {
    method: "POST", headers: { "Content-Type": "application/json", ...(token && { Authorization: "Bearer " + token }) },
    body: JSON.stringify(body),
  });
  const login = await post("auth/login", { email: "instructor@example.test", password });
  const { token, user } = await login.json();
  assert.equal(user.role, "instructor");
  assert.equal((await repo.findUserById(user.id)).role, "instructor");
  const response = await post("problems", echoBody, token);
  assert.equal(response.status, 201);
  const { problem } = await response.json();
  assert.equal((await repo.getPublicProblem(problem.id)).exampleInput, "hello");
  assert.equal((await repo.getJudgeProblem(problem.id, "cpp")).fixtureId, 2);
  assert.equal((await repo.getJudgeProblem(problem.id, "c")).fixtureId, 1);
  const counts = async () => (await pool.query(`SELECT
    (SELECT count(*) FROM problems)::int AS problems,
    (SELECT count(*) FROM test_cases)::int AS cases`)).rows[0];
  const countsBefore = await counts();
  const before = await repo.listProblems();
  await pool.query("ALTER TABLE test_cases ADD CONSTRAINT reject_new CHECK (language <> 'cpp') NOT VALID");
  await assert.rejects(repo.publishProblem(publication(echoBody, teacher)), { code: "23514" });
  assert.deepEqual(await repo.listProblems(), before);
  assert.deepEqual(await counts(), countsBefore);
  t.diagnostic(JSON.stringify({ rollback: countsBefore, after: await counts() }));
  await pool.query("UPDATE users SET role='student' WHERE id=$1", [teacher]);
  await assert.rejects(repo.publishProblem(publication(echoBody, teacher)), { code: "FORBIDDEN" });
  assert.equal((await post("problems", echoBody, token)).status, 403);
});

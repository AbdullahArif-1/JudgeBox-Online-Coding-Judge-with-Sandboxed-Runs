// Test-only composition on a disposable CI database. No production mounts.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import express from "express";
import { createApp } from "../dist/app.js";
import { authenticate } from "../dist/auth/index.js";
import { createDaemon } from "../dist/judge/daemon.js";
import { errorHandler } from "../dist/middleware/errors.js";
import { createPostgresRepositories } from "../dist/repositories/postgres.js";
import { leaderboardRouter } from "../dist/routes/leaderboard.js";
import { submissionRouter } from "../dist/routes/submissions.js";
import { openDatabase } from "./connection.mjs";
import { echoBody } from "./seed/labs.mjs";

const mode = process.argv[2];
assert.ok(["submit", "reopen"].includes(mode));
assert.ok(process.env.TEST_DATABASE_URL && process.env.DEMO_PASSWORD);
const pool = openDatabase(process.env.TEST_DATABASE_URL);
const repo = createPostgresRepositories(pool);
const config = { key: randomBytes(32) };
const dispatch = createDaemon({ socketPath: process.env.JUDGE_SOCKET });
const jobs = [];
const app = express();
app.use("/api/leaderboard", authenticate(config), leaderboardRouter(repo));
app.use(errorHandler);
app.use(createApp(config, repo, submissionRouter(repo, (id, job) => {
  jobs.push(id);
  return dispatch(id, job);
})));
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port + "/api";

async function api(path, token, body, status = 200) {
  const response = await fetch(base + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token && { Authorization: "Bearer " + token }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body && JSON.stringify(body),
  });
  assert.equal(response.status, status, path + " returned " + response.status);
  return response.json();
}

async function login(name, role) {
  const { user, token } = await api("/auth/login", null, {
    email: name + "@example.test", password: process.env.DEMO_PASSWORD,
  });
  assert.equal(user.role, role);
  assert.equal((await repo.findUserById(user.id)).role, role);
  return { id: user.id, token };
}

try {
  const a = await login("student-a", "student");
  const b = await login("student-b", "student");
  const rank = lab => api("/leaderboard?labId=" + lab, a.token);
  const tied = { entries: [
    { rank: 1, displayName: "Student A", score: 2 },
    { rank: 1, displayName: "Student B", score: 2 },
  ] };
  const title = "Live Echo verification";
  if (mode === "submit") {
    const instructor = await login("instructor", "instructor");
    const input = { ...echoBody, title };
    await api("/problems", a.token, input, 403);
    const { problem } = await api("/problems", instructor.token, input, 201);
    const problemId = problem.id;
    assert.equal((await repo.listProblems()).filter(p => p.title === title).length, 1);
    const source = await readFile(new URL("../../examples/echo.c", import.meta.url), "utf8");
    const submit = status => api("/submissions", a.token, { problemId, language: "c", source }, status);
    await pool.query("UPDATE problems SET published=false WHERE id=$1", [problemId]);
    assert.ok(!(await api("/problems", a.token)).problems.some(p => p.id === problemId));
    await api("/problems/" + problemId, a.token, undefined, 404);
    await submit(404);
    assert.deepEqual(jobs, []);
    assert.equal((await pool.query("SELECT id FROM submissions WHERE problem_id=$1", [problemId])).rowCount, 0);
    await pool.query("UPDATE problems SET published=true WHERE id=$1", [problemId]);
    const before = await rank(1);
    assert.deepEqual(before.entries.map(e => [e.displayName, e.score]), [["Student B", 2], ["Student A", 1]]);
    for (let attempt = 1; attempt <= 2; attempt++) {
      const { submission } = await submit(201);
      assert.equal(jobs.length, attempt);
      assert.equal(submission.id, jobs.at(-1));
      assert.equal(submission.problemId, problemId);
      assert.equal(submission.verdict, "Accepted");
      assert.deepEqual(await rank(1), tied);
    }
    assert.notEqual(jobs[0], jobs[1]);
    console.error(JSON.stringify({ before, afterFirst: tied, afterRepeat: await rank(1), jobs }));
  }

  const history = (await repo.listOwnedSubmissions(a.id)).filter(row => row.title === title);
  assert.equal(history.length, 2);
  assert.ok(history[0].id > history[1].id);
  assert.equal((await api("/problems/" + history[0].problemId, a.token)).problem.title, title);
  for (const row of history) {
    const path = "/submissions/" + row.id;
    const { submission } = await api(path, a.token);
    assert.equal(submission.id, row.id);
    assert.equal(submission.problemId, row.problemId);
    assert.equal(submission.verdict, "Accepted");
    await api(path, b.token, undefined, 404);
  }
  const lab1 = await rank(1);
  const lab2 = await rank(2);
  assert.deepEqual(lab1, tied);
  assert.deepEqual(lab2, { entries: [{ rank: 1, displayName: "Student A", score: 1 }] });
  if (mode === "reopen") assert.deepEqual(jobs, []);
  console.log(JSON.stringify({ lab1, lab2, history }));
} finally {
  await new Promise(resolve => server.close(resolve));
  await pool.end();
}

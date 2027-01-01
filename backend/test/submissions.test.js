import assert from "node:assert/strict";
import { test } from "node:test";
import { createDaemon } from "../dist/judge/daemon.js";
import { ApiError } from "../dist/middleware/errors.js";
import { listen, repository, sample } from "./submissions/support.js";

const complete = {
  status: "completed",
  verdict: "Accepted",
  stdout: "JudgeBox\n",
  stderr: "",
  stdoutTruncated: false,
  stderrTruncated: false,
};

test("authenticated, student source, no client judge options", async (t) => {
  const repos = repository();
  const api = await listen(t, repos, async () => complete);
  const body = sample();
  assert.equal((await api.post(body, "invalid")).status, 401);
  assert.equal((await api.get(1, "invalid")).status, 401);
  for (const field of [
    "userId",
    "jobId",
    "fixtureId",
    "stdin",
    "expected",
    "limits",
  ]) {
    assert.equal((await api.post({ ...body, [field]: 8 })).status, 400);
  }
  for (const patch of [
    { problemId: 0 },
    { source: 5 },
    { source: body.source + "\0" },
    { source: " " },
    { source: "é".repeat(32769) },
  ])
    assert.equal((await api.post({ ...body, ...patch })).status, 400);
  for (const patch of [
    { problemId: 32 },
    { language: "py" },

  ])
    assert.equal((await api.post({ ...body, ...patch })).status, 422);
  assert.equal((await api.post({ ...body, problemId: 91 })).status, 404);
  assert.equal((await api.get("01")).status, 400);
  const original = repos.getJudgeProblem;
  for (const patch of [
    { sourceSha256: "0".repeat(64) },
    { fixtureId: 2 },
    { stdin: Buffer.alloc(32769) },
    { stdin: Buffer.from("different") },
  ]) {
    repos.getJudgeProblem = async () => ({
      ...(await original(31, "c")),
      ...patch,
    });
    assert.equal((await api.post(body)).status, 503);
  }
  assert.equal(repos.rows.size, 0);
  repos.getJudgeProblem = original;
  const changed = { ...body, source: "int main(void){return 0;}" };
  assert.equal((await api.post(changed)).status, 201);
});

test("pending before execution, owner-only GET after listener restart, public projection", async (t) => {
  const repos = repository();
  const api = await listen(t, repos, async (id, config) => {
    assert.equal(repos.rows.get(id).status, "pending");
    assert.equal(repos.rows.get(id).userId, 7);
    assert.equal(config.fixtureId, 2);
    assert.equal((await api.get(id)).body.submission.status, "pending");
    return complete;
  });
  const response = await api.post(sample("cpp"));
  assert.equal(response.status, 201);
  assert.equal(response.location, "/api/submissions/1");
  assert.deepEqual(response.body.submission, {
    id: 1,
    problemId: 31,
    language: "cpp",
    ...complete,
  });
  await api.close();
  const fresh = await listen(t, repos, async () =>
    assert.fail("GET dispatched"),
  );
  assert.deepEqual((await fresh.get(1)).body, response.body);
  const foreign = await fresh.get(1, await fresh.login("other"));
  assert.equal(foreign.status, 404);
  assert.deepEqual(foreign.body, (await fresh.get(999)).body);
});

test("failed attempts keep their ID and safe error, without execution retries", async (t) => {
  const repos = repository();
  let calls = 0;
  const api = await listen(t, repos, async () => {
    const errorCode = [
      "CAPACITY_REACHED",
      "EXECUTION_TIMEOUT",
      "SERVICE_UNAVAILABLE",
    ][calls++];
    if (!errorCode) throw new Error("private detail");
    return { status: "failed", errorCode };
  });
  for (const [status, code] of [
    [429, "CAPACITY_REACHED"],
    [504, "EXECUTION_TIMEOUT"],
    [503, "SERVICE_UNAVAILABLE"],
    [500, "INTERNAL_ERROR"],
  ]) {
    const response = await api.post(sample());
    assert.equal(response.status, status);
    assert.equal(response.body.error.code, code);
    assert.doesNotMatch(JSON.stringify(response.body), /private detail/);
    assert.equal(response.location, "/api/submissions/" + calls);
    assert.deepEqual((await api.get(calls)).body.submission, {
      id: calls,
      problemId: 31,
      language: "c",
      status: "failed",
      errorCode: code,
    });
  }
  assert.equal(calls, 4);
});

test("repository outages stop dispatch or leave the committed attempt pending", async (t) => {
  const repos = repository();
  let calls = 0;
  const api = await listen(t, repos, async () => {
    calls++;
    return complete;
  });
  const offline = async () => {
    throw new ApiError("SERVICE_UNAVAILABLE");
  };
  repos.finishSubmission = offline;
  const response = await api.post(sample());
  assert.equal(response.status, 503);
  assert.equal(response.location, "/api/submissions/1");
  assert.equal((await api.get(1)).body.submission.status, "pending");
  repos.createSubmission = offline;
  assert.equal((await api.post(sample())).status, 503);
  assert.equal(calls, 1);
});

test("missing local socket persists an unavailable attempt", async (t) => {
  const api = await listen(
    t,
    repository(),
    createDaemon({ socketPath: "/dev/null/judge.sock" }),
  );
  assert.equal((await api.post(sample())).status, 503);
  assert.equal(
    (await api.get(1)).body.submission.errorCode,
    "SERVICE_UNAVAILABLE",
  );
});

test("private history ignores owner selectors and excludes source and streams", async (t) => {
  const repos = repository();
  const createdAt = "2026-12-01T00:00:00.000Z";
  repos.listOwnedSubmissions = async (owner) =>
    [...repos.rows.values()].filter(r => r.userId === owner).reverse()
      .map(r => ({ ...r, createdAt, title: "Echo" }));
  const api = await listen(t, repos, async () => complete);
  assert.equal((await api.get("", "invalid")).status, 401);
  assert.deepEqual((await api.get("")).body, { submissions: [] });
  await api.post(sample());
  await api.post(sample("cpp"));
  const other = await api.login("other");
  assert.deepEqual((await api.get("?userId=7", other)).body, { submissions: [] });
  assert.equal((await api.get(2, other)).status, 404);
  assert.deepEqual((await api.get("")).body.submissions, [2, 1].map(id => ({
    id, createdAt, problemId: 31, title: "Echo", language: id === 2 ? "cpp" : "c",
    status: "completed", verdict: "Accepted",
  })));
});

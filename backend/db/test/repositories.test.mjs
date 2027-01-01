import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import { compare } from "bcryptjs";
import { createPostgresRepositories } from "../../dist/repositories/postgres.js";
import { openDatabase } from "../connection.mjs";
import { migrate } from "../migrate.mjs";
import { seed, demoEmail } from "../seed/echo.mjs";

const url = process.env.TEST_DATABASE_URL;
if (!url)
  throw new Error("Set TEST_DATABASE_URL to a disposable PostgreSQL database.");
const admin = openDatabase(url);
const schema = "test_" + randomUUID().replaceAll("-", "");
const scoped = new URL(url);
scoped.searchParams.set("options", "-c search_path=" + schema);
const password = randomBytes(24).toString("hex");
const pool = openDatabase(scoped.href);
const repos = createPostgresRepositories(pool);
let user, problem, fixture;
const complete = {
  status: "completed",
  verdict: "Accepted",
  stdout: "line\0\n",
  stderr: "\uFFFD",
  stdoutTruncated: false,
  stderrTruncated: true,
};
const failed = { status: "failed", errorCode: "EXECUTION_TIMEOUT" };
const attempt = (overrides = {}) =>
  repos.createSubmission({
    userId: user.id,
    problemId: problem.id,
    language: "c",
    sourceSha256: fixture.sourceSha256,
    ...overrides,
  });

before(async () => {
  await admin.query("CREATE SCHEMA " + schema);
  await migrate(pool);
  await seed(pool, password);
  user = await repos.findUserByEmail(demoEmail);
  [problem] = await repos.listProblems();
  fixture = await repos.getJudgeProblem(problem.id, "c");
});
after(async () => {
  await pool.end();
  try {
    await admin.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
  } finally {
    await admin.end();
  }
});

test("concurrent migration and seed reruns preserve identities, hash and row counts", async () => {
  await Promise.all([migrate(pool), migrate(pool)]);
  await Promise.all([seed(pool, password), seed(pool, password)]);
  const {
    rows: [counts],
  } =
    await pool.query(`SELECT (SELECT count(*) FROM schema_migrations)::int migrations,
    (SELECT count(*) FROM users)::int users, (SELECT count(*) FROM problems)::int problems,
    (SELECT count(*) FROM test_cases)::int cases`);
  assert.deepEqual(counts, { migrations: 3, users: 1, problems: 1, cases: 2 });
  assert.deepEqual(await repos.findUserByEmail(demoEmail), user);
  assert.deepEqual(await repos.listProblems(), [problem]);
  assert.match(user.passwordHash, /^\$2[aby]\$12\$/);
  assert.ok(await compare(password, user.passwordHash));
  for (const bad of ["", "🙂".repeat(19), randomUUID()])
    await assert.rejects(seed(pool, bad));
  assert.equal(await repos.findUserByEmail("missing' OR '1'='1"), null);
});

test("public projections and private per-language fixture mapping", async () => {
  assert.deepEqual(await repos.findUserById(user.id), {
    id: user.id,
    email: demoEmail,
    role: "student",
  });
  assert.deepEqual(Object.keys(problem).sort(), ["id", "title"]);
  assert.deepEqual(
    Object.keys(await repos.getPublicProblem(problem.id)).sort(),
    [
      "constraints",
      "description",
      "id",
      "inputFormat",
      "outputFormat",
      "title",
    ],
  );
  assert.equal(fixture.fixtureId, 1);
  assert.equal(fixture.stdin.toString(), "JudgeBox\n");
  const cpp = await repos.getJudgeProblem(problem.id, "cpp");
  assert.equal(cpp.fixtureId, 2);
  assert.notEqual(cpp.sourceSha256, fixture.sourceSha256);
  assert.equal(await repos.getJudgeProblem(problem.id, "python"), null);
  assert.equal(await repos.getPublicProblem(4294967295), null);
});

test("foreign keys, normalized unique email and hash-only storage", async () => {
  await assert.rejects(attempt({ problemId: 4294967295 }), { code: "NOT_FOUND" });
  for (const invalid of [
    { userId: 4294967295 },
    { language: "js" },

  ]) {
    await assert.rejects(attempt(invalid), { code: "23503" });
  }
  await assert.rejects(attempt({ sourceSha256: "invalid" }), { code: "23514" });
  const insert = (email, hash) =>
    pool.query("INSERT INTO users(email,password_hash) VALUES ($1,$2)", [
      email,
      hash,
    ]);
  await assert.rejects(insert(demoEmail, user.passwordHash), { code: "23505" });
  await assert.rejects(insert("MIXED@example.test", user.passwordHash), {
    code: "23514",
  });
  await assert.rejects(insert("other@example.test", "plaintext"), {
    code: "23514",
  });
});

test("stored rows keep their owner and survive a new connection pool", async () => {
  const pending = await attempt();
  const {
    rows: [other],
  } = await pool.query(
    "INSERT INTO users(email,password_hash) VALUES ($1,$2) RETURNING id::float8",
    ["other@example.test", user.passwordHash],
  );
  assert.equal(await repos.findOwnedSubmission(other.id, pending.id), null);
  assert.equal(await repos.findOwnedSubmission(user.id, 4294967295), null);
  assert.deepEqual(
    await repos.findOwnedSubmission(user.id, pending.id),
    pending,
  );
  const saved = await repos.finishSubmission(pending.id, complete);
  assert.deepEqual(saved, { ...pending, ...complete });
  const next = openDatabase(scoped.href);
  try {
    assert.deepEqual(
      await createPostgresRepositories(next).findOwnedSubmission(
        user.id,
        pending.id,
      ),
      saved,
    );
  } finally {
    await next.end();
  }
  assert.equal(await repos.findOwnedSubmission(other.id, pending.id), null);
});

test("identical retries converge; conflicting concurrent writers finalize once", async () => {
  const first = await attempt();
  const same = await Promise.all([
    repos.finishSubmission(first.id, failed),
    repos.finishSubmission(first.id, failed),
  ]);
  assert.deepEqual(same[0], { ...first, ...failed });
  assert.deepEqual(same[0], same[1]);
  const second = await attempt();
  const both = await Promise.allSettled([
    repos.finishSubmission(second.id, complete),
    repos.finishSubmission(second.id, failed),
  ]);
  assert.equal(both.filter((x) => x.status === "rejected").length, 1);
  assert.deepEqual(
    await repos.findOwnedSubmission(user.id, second.id),
    both.find((x) => x.status === "fulfilled").value,
  );
  await assert.rejects(
    pool.query("UPDATE submissions SET status='pending' WHERE id=$1", [
      first.id,
    ]),
    { code: "23514" },
  );
});

test("invalid verdict, outcome and oversized captures leave the attempt pending", async () => {
  const pending = await attempt();
  for (const invalid of [
    { ...complete, verdict: "Unknown" },
    { ...complete, stdout: "x".repeat(12289) },
    { status: "failed", errorCode: "BAD" },
    { ...complete, stderrTruncated: null },
  ]) {
    await assert.rejects(repos.finishSubmission(pending.id, invalid), {
      code: "23514",
    });
  }
  assert.deepEqual(
    await repos.findOwnedSubmission(user.id, pending.id),
    pending,
  );
  await assert.rejects(repos.finishSubmission(4294967295, failed), {
    code: "INTERNAL_ERROR",
  });
  const expanded = { ...complete, stdout: "\uFFFD".repeat(4096) };
  assert.deepEqual(await repos.finishSubmission(pending.id, expanded), {
    ...pending,
    ...expanded,
  });
});

test("lock and statement timeouts surface as unavailability and release clients", async () => {
  const blocker = await pool.connect();
  const reader = await pool.connect();
  try {
    const bounded = createPostgresRepositories(reader);
    const { rows } = await reader.query("SHOW statement_timeout");
    assert.notEqual(rows[0].statement_timeout, "0");
    await blocker.query("BEGIN");
    await blocker.query("LOCK TABLE problems IN ACCESS EXCLUSIVE MODE");
    await reader.query("SET lock_timeout = '100ms'");
    await assert.rejects(bounded.listProblems(), {
      code: "SERVICE_UNAVAILABLE",
    });
    await reader.query("SET lock_timeout = 0");
    await reader.query("SET statement_timeout = '150ms'");
    await assert.rejects(bounded.listProblems(), {
      code: "SERVICE_UNAVAILABLE",
    });
    await blocker.query("ROLLBACK");
    assert.deepEqual(await bounded.listProblems(), [problem]);
  } finally {
    reader.release(true);
    blocker.release(true);
  }
});

test("last uint32 job ID is exact and exhaustion never recycles it", async () => {
  await pool.query(
    "SELECT setval(pg_get_serial_sequence('submissions','id'), 4294967294, true)",
  );
  const final = await attempt();
  assert.equal(final.id, 4294967295);
  await assert.rejects(attempt(), { code: "2200H" });
  assert.deepEqual(await repos.findOwnedSubmission(user.id, final.id), final);
});

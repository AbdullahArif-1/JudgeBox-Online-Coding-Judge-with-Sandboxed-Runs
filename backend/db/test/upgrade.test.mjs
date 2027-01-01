import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { hash } from "bcryptjs";
import { openDatabase } from "../connection.mjs";
import { migrate } from "../migrate.mjs";
import { demoEmail, seed } from "../seed/echo.mjs";
import { createPostgresRepositories } from "../../dist/repositories/postgres.js";

test("upgrade a populated Sprint 2 database without replacing the student or accepted job", async t => {
  const url = new URL(process.env.TEST_DATABASE_URL);
  const admin = openDatabase(url.href);
  const schema = "upgrade_" + randomUUID().replaceAll("-", "");
  await admin.query("CREATE SCHEMA " + schema);
  url.searchParams.set("options", "-c search_path=" + schema);
  const pool = openDatabase(url.href);
  t.after(async () => {
    await pool.end();
    try { await admin.query("DROP SCHEMA " + schema + " CASCADE"); }
    finally { await admin.end(); }
  });

  // Bootstrap the old ledger and schema without running any Sprint 3 SQL.
  const sql = (await readFile(new URL("../migrations/001_initial.sql", import.meta.url), "utf8"))
    .replaceAll("\r\n", "\n");
  await pool.query(sql);
  await pool.query(`CREATE TABLE schema_migrations (
    name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
  await pool.query("INSERT INTO schema_migrations(name,sha256) VALUES ('001_initial.sql',$1)",
    [createHash("sha256").update(sql).digest("hex")]);
  const password = randomBytes(24).toString("hex");
  const originalHash = await hash(password, 12);
  await pool.query("INSERT INTO users(email,password_hash) VALUES ($1,$2)", [demoEmail, originalHash]);
  await pool.query(`INSERT INTO problems(slug,title,description,input_format,output_format,constraints)
    VALUES ('echo','Echo','Echo the input line.','line','line','C'),
           ('unverified','Unverified','unreviewed','line','line','C')`);
  const source = await readFile(new URL("../../../examples/echo.c", import.meta.url));
  const digest = createHash("sha256").update(source).digest("hex");
  await pool.query("INSERT INTO test_cases VALUES (1,'c',1,$1,$2)", [digest, Buffer.from("JudgeBox\n")]);
  await pool.query(`INSERT INTO submissions(user_id,problem_id,language,source_sha256)
    VALUES (1,1,'c',$1)`, [digest]);
  await pool.query(`UPDATE submissions SET status='completed', verdict='Accepted', stdout=$1,
    stderr=$2, stdout_truncated=false, stderr_truncated=false, finished_at=now() WHERE id=1`,
    [Buffer.from("JudgeBox\n"), Buffer.alloc(0)]);
  const snapshot = async () => (await pool.query("SELECT * FROM submissions ORDER BY id")).rows;
  const before = await snapshot();
  const repo = createPostgresRepositories(pool);
  for (let i = 0; i < 2; i++) {
    await migrate(pool);
    await seed(pool, password);
    assert.deepEqual(await snapshot(), before);
    assert.deepEqual(await repo.findUserByEmail(demoEmail),
      { id: 1, email: demoEmail, passwordHash: originalHash, role: "student" });
    assert.deepEqual(await repo.listProblems(), [{ id: 1, title: "Echo" }]);
    assert.equal((await repo.findOwnedSubmission(1, 1)).verdict, "Accepted");
    assert.equal((await repo.getLeaderboard(1))[0].score, 1);
    assert.deepEqual(await repo.getLeaderboard(2), []);
  }
});

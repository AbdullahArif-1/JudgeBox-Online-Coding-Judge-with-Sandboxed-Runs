// Explicit, disposable demo only. Never synthesize results during normal startup.
import { compare, hash, truncates } from "bcryptjs";
import { transaction } from "../connection.mjs";
import { createPostgresRepositories } from "../../dist/repositories/postgres.js";
import { publication } from "../../dist/services/publication.js";

export const echoBody = {
  title: "Echo practice", description: "Echo the input line.", configuration: "echo",
  exampleInput: "hello", exampleOutput: "hello",
};

export async function seedLabs(pool, password = process.env.DEMO_PASSWORD) {
  if (!password || truncates(password)) throw new Error("Invalid demo password");
  return transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(270024, 1)");
    const repo = createPostgresRepositories(client);
    const { a, b, teacher } = await seedAccounts(client, password);
    const { rows: [echo] } = await client.query("SELECT id::float8 FROM problems WHERE slug='echo' AND published");
    if (!echo) throw new Error("Seed Echo first");
    const { rows: prior } = await client.query(
      "SELECT id::float8,lab_id::int FROM problems WHERE slug IN ('demo-extra','demo-other') ORDER BY lab_id",
    );
    if (prior.length === 2)
      return { a, b, teacher, first: echo.id, second: prior[0].id, other: prior[1].id };
    if (prior.length) throw new Error("Incomplete demo fixture");
    async function exercise(slug, title, lab) {
      const { id } = await repo.publishProblem(publication({ ...echoBody, title }, teacher));
      await client.query("UPDATE problems SET slug=$2, lab_id=$3 WHERE id=$1", [id, slug, lab]);
      return id;
    }
    const second = await exercise("demo-extra", "Echo practice", 1);
    const other = await exercise("demo-other", "Echo lab two", 2);
    // now() is constant in this transaction, deliberately exercising the ID tie-break.
    for (const [user, problem, verdict] of [
      [a, echo.id, "Accepted"], [a, echo.id, "Accepted"],
      [b, echo.id, "Accepted"], [b, second, "Accepted"],
      [a, second, "Wrong Answer"], [a, second, "Time Limit Exceeded"],
      [a, second, null], [a, other, "Accepted"], [teacher, second, "Accepted"],
    ]) {
      await record(repo, user, problem, verdict);
    }
    return { a, b, teacher, first: echo.id, second, other };
  });
}

export async function record(repo, userId, problemId, verdict) {
  const sourceSha256 = "0".repeat(64); // Synthetic records in disposable fixtures only.
  const { id } = await repo.createSubmission({ userId, problemId, language: "c", sourceSha256 });
  if (verdict) await repo.finishSubmission(id, {
    status: "completed", verdict, stdout: "", stderr: "",
    stdoutTruncated: false, stderrTruncated: false,
  });
  return id;
}

// Shared by the live setup and the disposable scoring fixture.
export async function seedAccounts(client, password, passwordFor = () => password) {
  const repo = createPostgresRepositories(client);
  async function account(alias, role = "student") {
    const name = alias.toLowerCase().replaceAll(" ", "-");
    const email = name + "@example.test";
    const ownPassword = passwordFor(name);
    const existing = await repo.findUserByEmail(email);
    if (existing) {
      if (existing.role !== role) throw new Error("Demo account mismatch");
      if (!(await compare(ownPassword, existing.passwordHash))) {
        // Upgrade only a recognized shared demo credential from the old stack.
        if (!(await compare(password, existing.passwordHash))) throw new Error("Demo account mismatch");
        await client.query("UPDATE users SET password_hash=$1 WHERE id=$2",
          [await hash(ownPassword, 12), existing.id]);
      }
      return existing.id;
    }
    const { rows: [row] } = await client.query(
      "INSERT INTO users(email,password_hash,role,display_name) VALUES ($1,$2,$3,$4) RETURNING id::float8",
      [email, await hash(ownPassword, 12), role, alias],
    );
    return row.id;
  }
  const a = await account("Student A");
  const b = await account("Student B");
  const teacher = await account("Instructor", "instructor");
  return { a, b, teacher };
}

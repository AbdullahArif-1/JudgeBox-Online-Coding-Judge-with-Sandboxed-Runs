import { openDatabase } from "./db/connection.mjs";
import { migrate } from "./db/migrate.mjs";
import { seed } from "./db/seed/echo.mjs";

const pool = openDatabase();
try {
  const password = process.env.APP_PASSWORD;
  if (!/^[0-9a-f]{48}$/.test(password ?? "")) throw new Error();
  await migrate(pool);
  await seed(pool);
  const { rows } = await pool.query("SELECT 1 FROM pg_roles WHERE rolname='judge_api'");
  if (!rows.length) await pool.query("CREATE ROLE judge_api LOGIN");
  // Only the generated hex string is interpolated into this utility statement.
  await pool.query("ALTER ROLE judge_api PASSWORD '" + password + "'");
  await pool.query(`GRANT USAGE ON SCHEMA public TO judge_api;
    GRANT SELECT ON users, problems, test_cases, submissions TO judge_api;
    GRANT INSERT (user_id,problem_id,language,source_sha256),
      UPDATE (status,verdict,error_code,stdout,stderr,stdout_truncated,stderr_truncated,finished_at)
      ON submissions TO judge_api`);
  console.log("Schema, Echo seed and runtime grants ready.");
} catch {
  console.error("Setup failed. Check database credentials, migrations and existing seed password.");
  process.exitCode = 1;
} finally {
  await pool.end();
}

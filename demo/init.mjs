import { openDatabase } from "./db/connection.mjs";
import { migrate } from "./db/migrate.mjs";
import { seed } from "./db/seed/echo.mjs";

import { seedAccounts } from "./db/seed/labs.mjs";
import { transaction } from "./db/connection.mjs";
import { secret } from "./secret.mjs";

const pool = openDatabase("postgres://postgres:" + secret("admin") + "@db/judgebox");
try {
  const password = secret("runtime");
  if (password.length !== 64) throw new Error();
  await migrate(pool);
  const demo = secret("demo");
  await seed(pool, demo);
  await transaction(pool, client => seedAccounts(client, demo, secret));
  const { rows } = await pool.query("SELECT 1 FROM pg_roles WHERE rolname='judge_api'");
  if (!rows.length) await pool.query("CREATE ROLE judge_api LOGIN");
  // Only the generated hex string is interpolated into this utility statement.
  await pool.query("ALTER ROLE judge_api PASSWORD '" + password + "'");
  await pool.query(`GRANT USAGE ON SCHEMA public TO judge_api;
    GRANT SELECT ON users, labs, problems, test_cases, submissions TO judge_api;
    GRANT INSERT (slug,title,description,input_format,output_format,constraints,
      example_input,example_output,instructor_id,lab_id,published) ON problems TO judge_api;
    GRANT INSERT (problem_id,language,fixture_id,source_sha256,stdin,expected,hidden) ON test_cases TO judge_api;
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

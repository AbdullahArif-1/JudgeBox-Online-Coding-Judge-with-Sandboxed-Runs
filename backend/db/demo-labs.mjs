import { openDatabase } from "./connection.mjs";
import { migrate } from "./migrate.mjs";
import { seed } from "./seed/echo.mjs";
import { seedLabs } from "./seed/labs.mjs";
import { createPostgresRepositories } from "../dist/repositories/postgres.js";

if (!process.env.TEST_DATABASE_URL) throw new Error("Use a disposable TEST_DATABASE_URL");
const pool = openDatabase(process.env.TEST_DATABASE_URL);
try {
  await migrate(pool);
  await seed(pool);
  await seedLabs(pool);
  console.log(JSON.stringify(await createPostgresRepositories(pool).getLeaderboard(1)));
} finally {
  await pool.end();
}

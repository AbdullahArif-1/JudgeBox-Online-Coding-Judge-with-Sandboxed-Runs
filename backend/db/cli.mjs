import { openDatabase } from "./connection.mjs";
import { migrate } from "./migrate.mjs";
import { seed } from "./seed/echo.mjs";

const action = process.argv[2];
let pool;
try {
  if (action !== "migrate" && action !== "seed")
    throw new Error("Invalid command");
  pool = openDatabase();
  await (action === "migrate" ? migrate(pool) : seed(pool));
  console.log(`JudgeBox database ${action} succeeded.`);
} catch (error) {
  // Driver errors may contain connection details or bound values.
  console.error(
    "JudgeBox database operation failed. Check the URL, schema history and seed password.",
    typeof error.code === "string" && /^[A-Z0-9]{5}$/.test(error.code)
      ? error.code
      : "",
  );
  process.exitCode = 1;
} finally {
  await pool?.end();
}

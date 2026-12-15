import pg from "pg";

export function openDatabase(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) throw new Error("DATABASE_URL is required");
  const pool = new pg.Pool({
    connectionString,
    max: 8,
    connectionTimeoutMillis: 5000,
    // Bound work on the server first. A broken connection may lose its reply.
    statement_timeout: 10000,
    query_timeout: 15000,
  });
  pool.on("error", () =>
    console.error("An idle JudgeBox database connection closed."),
  );
  return pool;
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    const result = await work(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}

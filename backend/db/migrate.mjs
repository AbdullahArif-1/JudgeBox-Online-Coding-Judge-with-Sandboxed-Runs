import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { transaction } from "./connection.mjs";

const directory = new URL("./migrations/", import.meta.url);
export async function migrate(pool) {
  const files = (await readdir(directory))
    .filter((name) => /^\d+_[\w-]+\.sql$/.test(name))
    .sort();
  await transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(270024, 1)");
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations
      (name text PRIMARY KEY, sha256 text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query(
      "SELECT name, sha256 FROM schema_migrations ORDER BY name",
    );
    if (rows.some((row, index) => row.name !== files[index])) {
      throw new Error("Migration history diverges from the installed files");
    }
    for (const [index, name] of files.entries()) {
      const sql = (await readFile(new URL(name, directory), "utf8")).replaceAll(
        "\r\n",
        "\n",
      );
      const digest = createHash("sha256").update(sql).digest("hex");
      if (index < rows.length) {
        if (rows[index].sha256 !== digest)
          throw new Error("Applied migration checksum changed");
        continue;
      }
      await client.query(sql);
      await client.query(
        "INSERT INTO schema_migrations(name, sha256) VALUES ($1,$2)",
        [name, digest],
      );
    }
  });
}

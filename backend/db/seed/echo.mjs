import { compare, hash, truncates } from "bcryptjs";
import { transaction } from "../connection.mjs";

const fixtures = [
  ["c", 1, "2f5c4d9f6487f4caeca18b0126b2f0fc8f62beb20b8101247aebe85d5a80cf80"],
  [
    "cpp",
    2,
    "ebf042e9cedff4bcfb50320aaa3a9a3ebac33c91304f6c218ffa461a4004e1f6",
  ],
];
export const demoEmail = "student@example.test";

export async function seed(pool, password = process.env.DEMO_PASSWORD) {
  if (typeof password !== "string" || !password || truncates(password)) {
    throw new Error("DEMO_PASSWORD must contain 1 to 72 UTF-8 bytes");
  }
  await transaction(pool, async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(270024, 1)");
    const { rows: users } = await client.query(
      "SELECT password_hash FROM users WHERE email=$1",
      [demoEmail],
    );
    if (!users.length) {
      await client.query(
        "INSERT INTO users(email,password_hash) VALUES ($1,$2)",
        [demoEmail, await hash(password, 12)],
      );
    } else if (!(await compare(password, users[0].password_hash))) {
      throw new Error(
        "Existing demo password differs; seed will not rotate it",
      );
    }
    const {
      rows: [problem],
    } = await client.query(`INSERT INTO problems
      (slug,title,description,input_format,output_format,constraints,published)
      VALUES ('echo','Echo','Echo the input line.','One line of text.','The same line, including its newline.',
        'One server-configured case using the approved C or C++ source.',true)
      ON CONFLICT (slug) DO UPDATE SET title=EXCLUDED.title, description=EXCLUDED.description,
        input_format=EXCLUDED.input_format, output_format=EXCLUDED.output_format, constraints=EXCLUDED.constraints
      RETURNING id`);
    for (const [language, fixture, digest] of fixtures) {
      await client.query(
        `INSERT INTO test_cases(problem_id,language,fixture_id,source_sha256,stdin)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT (problem_id,language) DO UPDATE SET
        fixture_id=EXCLUDED.fixture_id, source_sha256=EXCLUDED.source_sha256, stdin=EXCLUDED.stdin`,
        [problem.id, language, fixture, digest, Buffer.from("JudgeBox\n")],
      );
    }
  });
}

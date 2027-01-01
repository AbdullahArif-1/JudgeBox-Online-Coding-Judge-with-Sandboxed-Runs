import { labRepositories, type LabRepositories } from "./labs.js";
import { isDeepStrictEqual } from "node:util";
import type {
  JudgeConfig,
  JudgeRepositories,
  LoginUser,
  Outcome,
  ProblemDetail,
  ProblemSummary,
  PublicUser,
  StoredSubmission,
  SubmissionIdentity,
} from "../contracts/repositories.js";
import { ApiError } from "../middleware/errors.js";

// A pg.Pool or checked-out pg client. Keep the driver in the DB package.
interface Database {
  query<Row extends Record<string, unknown>>(
    sql: string,
    params?: unknown[],
  ): Promise<{ rows: Row[] }>;
}
type Completed = Extract<Outcome, { status: "completed" }>;
type SubmissionRow = SubmissionIdentity &
  (
    | { status: "pending" }
    | Extract<Outcome, { status: "failed" }>
    | (Omit<Completed, "stdout" | "stderr"> & {
        stdout: Buffer;
        stderr: Buffer;
      })
  );

// float8 represents every uint32 exactly and pg decodes it to a JS number.
const identity =
  'id::float8 AS id, problem_id::float8 AS "problemId", language';
const projection = `${identity}, status, verdict, stdout, stderr, error_code AS "errorCode",
  stdout_truncated AS "stdoutTruncated", stderr_truncated AS "stderrTruncated"`;

function stored(row: SubmissionRow): StoredSubmission {
  const { id, problemId, language, status } = row;
  const base = { id, problemId, language };
  if (status === "pending") return { ...base, status };
  if (status === "failed") return { ...base, status, errorCode: row.errorCode };
  const { verdict, stdout, stderr, stdoutTruncated, stderrTruncated } = row;
  return {
    ...base,
    status,
    verdict,
    stdout: stdout.toString("utf8"),
    stderr: stderr.toString("utf8"),
    stdoutTruncated,
    stderrTruncated,
  };
}

function unavailable(err: unknown) {
  if (!(err instanceof Error)) return false;
  const code = "code" in err ? String(err.code) : "";
  return (
    // Database login, missing database, lock timeout or canceled statement.
    // User authentication and data constraint errors are separate concerns.
    ["28000", "28P01", "3D000", "55P03", "57014"].includes(code) ||
    err.message === "Query read timeout" ||
    /^(08|53|57P0[123]$|ECONN|EHOST|ENET|ENOTFOUND$|EAI_AGAIN$|EPIPE$|ETIMEDOUT$)/.test(
      code,
    ) ||
    /^(connection (terminated|timeout)|timeout exceeded when trying to connect|cannot use a pool after calling end)/i.test(
      err.message,
    )
  );
}

export function createPostgresRepositories(
  database: Database,
): JudgeRepositories & LabRepositories {
  async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
    try {
      return (await database.query<T & Record<string, unknown>>(sql, params))
        .rows;
    } catch (err) {
      if (unavailable(err)) throw new ApiError("SERVICE_UNAVAILABLE");
      throw err;
    }
  }
  return {
    ...labRepositories(rows),
    async findUserByEmail(email) {
      return (
        (
          await rows<LoginUser>(
            'SELECT id::float8, email, role, password_hash AS "passwordHash" FROM users WHERE email=$1',
            [email],
          )
        )[0] ?? null
      );
    },
    async findUserById(id) {
      return (
        (
          await rows<PublicUser>(
            "SELECT id::float8, email, role FROM users WHERE id=$1",
            [id],
          )
        )[0] ?? null
      );
    },
    async listProblems() {
      return rows<ProblemSummary>(
        "SELECT id::float8, title FROM problems WHERE published ORDER BY problems.id",
      );
    },
    async getPublicProblem(id) {
      const [row] = await rows<ProblemDetail>(
        `SELECT id::float8, title, description, constraints,
        input_format AS "inputFormat", output_format AS "outputFormat",
        example_input AS "exampleInput", example_output AS "exampleOutput"
        FROM problems WHERE id=$1 AND published`,
        [id],
      );
      if (!row) return null;
      const { exampleInput, exampleOutput, ...detail } = row;
      return exampleInput != null && exampleOutput != null
        ? { ...detail, exampleInput, exampleOutput } : detail;
    },
    async getJudgeProblem(problemId, language) {
      return (
        (
          await rows<JudgeConfig>(
            `SELECT problem_id::float8 AS "problemId", language,
        fixture_id AS "fixtureId", source_sha256 AS "sourceSha256", stdin, expected, hidden AS "hiddenCases"
        FROM test_cases JOIN problems ON problems.id=problem_id
        WHERE problem_id=$1 AND language=$2 AND published`,
            [problemId, language],
          )
        )[0] ?? null
      );
    },
    async createSubmission({ userId, problemId, language, sourceSha256 }) {
      const [pending] = await rows<SubmissionIdentity & { status: "pending" }>(
        `INSERT INTO submissions(user_id,problem_id,language,source_sha256)
         SELECT $1,$2,$3,$4 FROM problems WHERE id=$2 AND published
         RETURNING ${identity}, status`,
        [userId, problemId, language, sourceSha256],
      );
      if (!pending) throw new ApiError("NOT_FOUND");
      return pending;
    },
    async finishSubmission(id, outcome) {
      // Each UPDATE is an atomic transaction. Under contention PostgreSQL
      // rechecks the pending predicate after waiting for the other writer.
      let updated: SubmissionRow[];
      if (outcome.status === "completed") {
        updated = await rows<SubmissionRow>(
          `UPDATE submissions SET status='completed', verdict=$2,
          stdout=$3, stderr=$4, stdout_truncated=$5, stderr_truncated=$6, finished_at=clock_timestamp()
          WHERE id=$1 AND status='pending' RETURNING ${projection}`,
          [
            id,
            outcome.verdict,
            Buffer.from(outcome.stdout),
            Buffer.from(outcome.stderr),
            outcome.stdoutTruncated,
            outcome.stderrTruncated,
          ],
        );
      } else if (outcome.status === "failed") {
        updated = await rows<SubmissionRow>(
          `UPDATE submissions SET status='failed', error_code=$2,
          finished_at=clock_timestamp() WHERE id=$1 AND status='pending' RETURNING ${projection}`,
          [id, outcome.errorCode],
        );
      } else {
        throw new ApiError("INTERNAL_ERROR");
      }
      if (updated[0]) return stored(updated[0]);
      const [existing] = await rows<SubmissionRow>(
        `SELECT ${projection} FROM submissions WHERE id=$1`,
        [id],
      );
      if (existing) {
        const saved = stored(existing);
        const expected = {
          id,
          problemId: existing.problemId,
          language: existing.language,
          ...outcome,
        };
        if (isDeepStrictEqual(saved, expected)) return saved;
      }
      throw new ApiError("INTERNAL_ERROR");
    },
    async findOwnedSubmission(userId, id) {
      const [row] = await rows<SubmissionRow>(
        `SELECT ${projection} FROM submissions WHERE user_id=$1 AND id=$2`,
        [userId, id],
      );
      return row ? stored(row) : null;
    },
  };
}

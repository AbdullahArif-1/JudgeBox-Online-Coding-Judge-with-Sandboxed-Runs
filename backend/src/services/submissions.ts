import { validHidden } from "./publication.js";
import { createHash } from "node:crypto";
import type {
  JudgeRepositories,
  Language,
  Outcome,
  StoredSubmission,
} from "../contracts/repositories.js";
import { grades, type Dispatch } from "../judge/daemon.js";
import { ApiError } from "../middleware/errors.js";
import { isId } from "../middleware/input.js";

// Recognize legacy Echo data without treating the seed digest as the submitted source.
const fixtures = {
  c: {
    id: 1,
    digest: "2f5c4d9f6487f4caeca18b0126b2f0fc8f62beb20b8101247aebe85d5a80cf80",
  },
  cpp: {
    id: 2,
    digest: "ebf042e9cedff4bcfb50320aaa3a9a3ebac33c91304f6c218ffa461a4004e1f6",
  },
} as const;

type Repositories = Pick<
  JudgeRepositories,
  | "getJudgeProblem"
  | "getPublicProblem"
  | "createSubmission"
  | "finishSubmission"
  | "findOwnedSubmission"
>;

function parseBody(body: unknown) {
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== 3 ||
    !Object.hasOwn(body, "problemId") ||
    !Object.hasOwn(body, "language") ||
    !Object.hasOwn(body, "source")
  )
    throw new ApiError("INVALID_INPUT");
  const { problemId, language, source } = body as Record<string, unknown>;
  if (
    !isId(problemId) ||
    typeof language !== "string" ||
    !language ||
    typeof source !== "string" ||
    !source.trim() ||
    /[\0\p{Cs}]/u.test(source) ||
    Buffer.byteLength(source) > 65536
  )
    throw new ApiError("INVALID_INPUT");
  if (language !== "c" && language !== "cpp")
    throw new ApiError("UNSUPPORTED_FIXTURE");
  return { problemId, language: language as Language, source };
}

function publicRecord(
  row: StoredSubmission,
  expectedId: number,
): StoredSubmission {
  const { id, language, problemId, status } = row;
  if (
    id !== expectedId ||
    !isId(id) ||
    !isId(problemId) ||
    (language !== "c" && language !== "cpp")
  )
    throw new ApiError("INTERNAL_ERROR");
  const identity = { id, language, problemId };
  if (status === "pending") return { ...identity, status };
  if (
    status === "failed" &&
    [
      "SERVICE_UNAVAILABLE",
      "EXECUTION_TIMEOUT",
      "CAPACITY_REACHED",
      "INTERNAL_ERROR",
    ].includes(row.errorCode)
  )
    return { ...identity, status, errorCode: row.errorCode };
  if (
    status === "completed" &&
    typeof row.verdict === "string" &&
    grades.includes(row.verdict) &&
    typeof row.stdout === "string" &&
    typeof row.stderr === "string" &&
    typeof row.stdoutTruncated === "boolean" &&
    typeof row.stderrTruncated === "boolean"
  ) {
    const { verdict, stdout, stderr, stdoutTruncated, stderrTruncated } = row;
    return {
      ...identity,
      status,
      verdict,
      stdout,
      stderr,
      stdoutTruncated,
      stderrTruncated,
    };
  }
  throw new ApiError("INTERNAL_ERROR");
}

export function submissionService(repos: Repositories, dispatch: Dispatch) {
  return {
    async submit(
      userId: number,
      body: unknown,
      allocated: (id: number) => void,
    ) {
      if (!isId(userId)) throw new ApiError("UNAUTHENTICATED");
      const { problemId, language, source } = parseBody(body);
      const config = await repos.getJudgeProblem(problemId, language);
      if (!config) {
        if (!(await repos.getPublicProblem(problemId)))
          throw new ApiError("NOT_FOUND");
        throw new ApiError("UNSUPPORTED_FIXTURE");
      }
      const fixture = fixtures[language];
      if (
        config.problemId !== problemId ||
        config.language !== language ||
        config.fixtureId !== fixture.id ||
        !(config.stdin instanceof Uint8Array) ||
        config.stdin.byteLength > 32768 ||
        !validHidden(config.hiddenCases ?? []) ||
        (config.expected == null
          ? (config.sourceSha256 !== fixture.digest ||
             !Buffer.from(config.stdin).equals(Buffer.from("JudgeBox\n")))
          : (!(config.expected instanceof Uint8Array) || config.expected.byteLength > 4096))
      )
        throw new ApiError("SERVICE_UNAVAILABLE");
      const sourceSha256 = createHash("sha256").update(source).digest("hex");

      const pending = await repos.createSubmission({
        userId,
        problemId,
        language,
        sourceSha256,
      });
      if (
        !isId(pending.id) ||
        pending.status !== "pending" ||
        pending.language !== language ||
        pending.problemId !== problemId
      )
        throw new ApiError("INTERNAL_ERROR");
      const { id } = pending;
      allocated(id);
      let outcome: Outcome;
      try {
        outcome = await dispatch(id, { ...config, source });
      } catch {
        outcome = { status: "failed", errorCode: "INTERNAL_ERROR" };
      }
      // A failed finalization leaves the committed row available for reconciliation.
      const saved = publicRecord(await repos.finishSubmission(id, outcome), id);
      if (
        saved.problemId !== problemId ||
        saved.language !== language ||
        saved.status !== outcome.status
      )
        throw new ApiError("INTERNAL_ERROR");
      if (saved.status === "failed") throw new ApiError(saved.errorCode);
      return saved;
    },

    async get(userId: number, id: number) {
      if (!isId(userId)) throw new ApiError("UNAUTHENTICATED");
      const row = await repos.findOwnedSubmission(userId, id);
      if (!row) throw new ApiError("NOT_FOUND");
      return publicRecord(row, id);
    },
  };
}

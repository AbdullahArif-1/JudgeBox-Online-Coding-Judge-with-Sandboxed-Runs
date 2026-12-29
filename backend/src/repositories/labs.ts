import { randomUUID } from "node:crypto";
import type {
  ProblemSummary, Publication, StoredSubmission, SubmissionIdentity, Verdict,
} from "../contracts/repositories.js";
import { ApiError } from "../middleware/errors.js";
import { publication } from "../services/publication.js";

export type HistoryEntry = SubmissionIdentity & {
  title: string;
  createdAt: string;
  status: StoredSubmission["status"];
  verdict?: Exclude<Verdict, "Internal Error">;
};
export type Entry = { rank: number; displayName: string; score: number };
export interface LabRepositories {
  publishProblem(input: Publication): Promise<ProblemSummary>;
  listOwnedSubmissions(userId: number): Promise<HistoryEntry[]>;
  getLeaderboard(labId: number): Promise<Entry[] | null>;
}

type Rows = <T>(sql: string, params: unknown[]) => Promise<T[]>;

export function labRepositories(rows: Rows): LabRepositories {
  return {
    async publishProblem(input) {
      const { title, description, configuration, exampleInput, exampleOutput } = input;
      const problem = publication(
        { title, description, configuration, exampleInput, exampleOutput },
        input.instructorId,
      );
      // One statement, so a pool cannot switch connections between writes.
      // Only copy cases matching the two fixture hashes pinned by the bridge.
      const [result] = await rows<{
        authorized: boolean; id: number | null; title: string; ready: boolean;
      }>(
        `WITH author AS (
           SELECT id FROM users WHERE id=$1 AND role='instructor'
         ), fixtures AS (
           SELECT language, fixture_id, source_sha256, stdin
           FROM test_cases c JOIN problems p ON p.id=c.problem_id
           WHERE p.slug='echo' AND p.published AND stdin=$9
             AND ((language='c' AND fixture_id=1 AND source_sha256=$10)
               OR (language='cpp' AND fixture_id=2 AND source_sha256=$11))
         ), created AS (
           INSERT INTO problems (slug,title,description,input_format,output_format,
             constraints,example_input,example_output,instructor_id,lab_id,published)
           SELECT $2,$3,$4,$5,$6,$7,$8,$8,id,1,true FROM author
           WHERE (SELECT count(*) FROM fixtures)=2
           ON CONFLICT (slug) DO NOTHING RETURNING id,title
         ), attached AS (
           INSERT INTO test_cases(problem_id,language,fixture_id,source_sha256,stdin)
           SELECT id,language,fixture_id,source_sha256,stdin FROM created CROSS JOIN fixtures
           RETURNING problem_id
         )
         SELECT EXISTS(SELECT FROM author) AS authorized,
                (SELECT count(*) FROM fixtures)=2 AS ready,
                (SELECT id::float8 FROM created) AS id,
                (SELECT title FROM created) AS title`,
        [input.instructorId, "echo-" + randomUUID(), title, description,
          problem.inputFormat, problem.outputFormat, problem.constraints, exampleInput,
          Buffer.from("JudgeBox\n"),
          "2f5c4d9f6487f4caeca18b0126b2f0fc8f62beb20b8101247aebe85d5a80cf80",
          "ebf042e9cedff4bcfb50320aaa3a9a3ebac33c91304f6c218ffa461a4004e1f6"],
      );
      if (!result?.authorized) throw new ApiError("FORBIDDEN");
      if (!result.ready) throw new ApiError("UNSUPPORTED_FIXTURE");
      if (!result.id) throw new ApiError("PUBLICATION_CONFLICT");
      return { id: result.id, title: result.title };
    },

    async listOwnedSubmissions(userId) {
      const history = await rows<Omit<HistoryEntry, "createdAt" | "verdict"> & {
        createdAt: Date; verdict: HistoryEntry["verdict"] | null;
      }>(
        `SELECT s.id::float8, s.problem_id::float8 AS "problemId", p.title,
                s.created_at AS "createdAt", s.language, s.status, s.verdict
         FROM submissions s JOIN problems p ON p.id=s.problem_id
         WHERE s.user_id=$1 ORDER BY s.created_at DESC, s.id DESC`,
        [userId],
      );
      return history.map(({ createdAt, verdict, ...entry }) => ({
        ...entry, createdAt: createdAt.toISOString(), ...(verdict ? { verdict } : {}),
      }));
    },

    async getLeaderboard(labId) {
      // LEFT JOIN distinguishes a valid empty lab from an unknown lab.
      const result = await rows<Entry | { rank: null }>(
        `WITH scores AS (
           SELECT u.id, COALESCE(u.display_name, 'Student ' || u.id) AS alias,
                  count(DISTINCT s.problem_id)::float8 AS score
           FROM problems p JOIN submissions s ON s.problem_id=p.id
           JOIN users u ON u.id=s.user_id
           WHERE p.lab_id=$1 AND p.published AND u.role='student'
             AND s.status='completed' AND s.verdict='Accepted'
           GROUP BY u.id
         ), ranked AS (
           SELECT rank() OVER (ORDER BY score DESC)::float8 AS rank, alias, score, id
           FROM scores
         )
         SELECT r.rank, r.alias AS "displayName", r.score
         FROM labs l LEFT JOIN ranked r ON true WHERE l.id=$1
         ORDER BY r.rank, r.alias COLLATE "C", r.id`,
        [labId],
      );
      return result.length ? result.filter((row): row is Entry => row.rank !== null) : null;
    },
  };
}

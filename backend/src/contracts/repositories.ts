export interface PublicUser {
  id: number;
  email: string;
  role?: "student" | "instructor";
}

export interface LoginUser extends PublicUser {
  passwordHash: string;
}

export interface ProblemSummary {
  id: number;
  title: string;
}

export interface ProblemDetail extends ProblemSummary {
  description: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
  exampleInput?: string;
  exampleOutput?: string;
}

export interface TestCase { input: string; output: string }

export interface Publication extends Omit<ProblemDetail, "id"> {
  instructorId: number;
  configuration: "echo" | "custom";
  hiddenCases?: TestCase[];
  exampleInput: string;
  exampleOutput: string;
}

export type Language = "c" | "cpp";
export type Verdict =
  | "Accepted"
  | "Wrong Answer"
  | "Compilation Error"
  | "Runtime Error"
  | "Time Limit Exceeded"
  | "Memory Limit Exceeded"
  | "Output Limit Exceeded"
  | "Internal Error";

export interface JudgeConfig {
  problemId: number;
  language: Language;
  fixtureId: 1 | 2;
  sourceSha256: string | null;
  expected?: Uint8Array | null;
  hiddenCases?: TestCase[];
  stdin: Uint8Array;
}

export type FailureCode =
  | "CAPACITY_REACHED"
  | "SERVICE_UNAVAILABLE"
  | "EXECUTION_TIMEOUT"
  | "INTERNAL_ERROR";

export type Outcome =
  | {
      status: "completed";
      verdict: Exclude<Verdict, "Internal Error">;
      stdout: string;
      stderr: string;
      stdoutTruncated: boolean;
      stderrTruncated: boolean;
    }
  | { status: "failed"; errorCode: FailureCode };

export interface SubmissionIdentity {
  id: number;
  problemId: number;
  language: Language;
}

export type StoredSubmission = SubmissionIdentity &
  ({ status: "pending" } | Outcome);

export interface ReadRepositories {
  // Older read-only adapters do not support publication.
  findUserById?(id: number): Promise<PublicUser | null>;
  publishProblem?(input: Publication): Promise<ProblemSummary>;
  findUserByEmail(normalizedEmail: string): Promise<LoginUser | null>;
  listProblems(): Promise<ProblemSummary[]>;
  getPublicProblem(id: number): Promise<ProblemDetail | null>;
}

export interface JudgeRepositories extends ReadRepositories {
  findUserById(id: number): Promise<PublicUser | null>;
  getJudgeProblem(
    problemId: number,
    language: Language,
  ): Promise<JudgeConfig | null>;
  createSubmission(input: {
    userId: number;
    problemId: number;
    language: Language;
    sourceSha256: string;
  }): Promise<SubmissionIdentity & { status: "pending" }>;
  finishSubmission(id: number, outcome: Outcome): Promise<StoredSubmission>;
  findOwnedSubmission(
    userId: number,
    id: number,
  ): Promise<StoredSubmission | null>;
}

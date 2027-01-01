export type Problem = { id: number; title: string };
export type Detail = Problem & {
  exampleInput?: string;
  exampleOutput?: string;
  description: string;
  inputFormat: string;
  outputFormat: string;
  constraints: string;
};
export type Language = "c" | "cpp";
export type Submission = {
  id: number;
  problemId: number;
  language: Language;
} & (
  | { status: "pending" }
  | { status: "failed"; errorCode: string }
  | {
      status: "completed";
      verdict: string;
      stdout: string;
      stderr: string;
      stdoutTruncated: boolean;
      stderrTruncated: boolean;
    }
);
export type Session = {
  token: string;
  user: { id: number; email: string; role?: "student" | "instructor" };
};
export class RequestFailure extends Error {
  constructor(
    message: string,
    readonly status = 0,
    readonly savedId?: string,
  ) {
    super(message);
  }
}

const messages: Record<string, string> = {
  FORBIDDEN: "Your account cannot perform this action.",
  PUBLICATION_CONFLICT: "Publication conflict. Check the catalogue before retrying.",
  INVALID_INPUT: "Check the input and try again.",
  INVALID_CREDENTIALS: "Incorrect email or password.",
  UNAUTHENTICATED: "Your session expired. Sign in again.",
  UNSUPPORTED_FIXTURE:
    "Only the exact approved Echo program can run. Restore the original source.",
  SERVICE_UNAVAILABLE:
    "A required service is unavailable. Check the saved record before submitting again.",
  CAPACITY_REACHED:
    "The judge is busy. Check the submission before trying again.",
  EXECUTION_TIMEOUT:
    "The judge did not reply before the deadline. Check the saved record.",
  RATE_LIMITED: "Too many sign-in attempts. Wait a minute and try again.",
  NOT_FOUND: "This record is unavailable for your account.",
  INTERNAL_ERROR: "The service encountered an internal error.",
};
export function explain(error: unknown) {
  return error instanceof RequestFailure
    ? error.message
    : "Unexpected response from the service.";
}

export async function request<T>(
  path: string,
  token?: string,
  body?: object,
): Promise<T> {
  const submitting = path === "/submissions" && !!body;
  const signal = AbortSignal.timeout(submitting ? 140000 : 30000);
  let response: Response;
  try {
    response = await fetch("/api" + path, {
      method: body ? "POST" : "GET",
      signal,
      redirect: "error",
      headers: {
        ...(token ? { Authorization: "Bearer " + token } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    const reason = signal.aborted ? "Request timed out." : "Connection lost.";
    throw new RequestFailure(
      reason +
        (submitting
          ? " The submission may have been saved. No automatic retry was sent."
          : " Please try again."),
    );
  }
  const savedId = /^\/api\/submissions\/([1-9]\d*)$/.exec(
    response.headers.get("Location") ?? "",
  )?.[1];
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new RequestFailure(
      (Object.hasOwn(messages, data?.error?.code) ? messages[data.error.code] : undefined) ?? "Service error (" + response.status + ").",
      response.status,
      savedId,
    );
  }
  try {
    return await response.json();
  } catch {
    throw new RequestFailure(
      submitting ? "Incomplete reply. Check saved submissions before trying again."
        : "Incomplete reply. Please try again.", 0, savedId,
    );
  }
}

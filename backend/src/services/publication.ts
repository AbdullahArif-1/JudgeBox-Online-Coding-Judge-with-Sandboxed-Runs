import type { Publication } from "../contracts/repositories.js";
import { ApiError } from "../middleware/errors.js";

function line(value: unknown, limit: number): value is string {
  return (
    typeof value === "string" &&
    value.length <= limit &&
    value.trim() !== "" &&
    !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value)
  );
}

// The daemon has one registered exercise. Its statement, formats and limits
// must describe that exercise regardless of what the browser submits.
export function publication(body: unknown, instructorId: number): Publication {
  const keys = [
    "title",
    "description",
    "configuration",
    "exampleInput",
    "exampleOutput",
  ];
  if (
    !body ||
    typeof body !== "object" ||
    Array.isArray(body) ||
    Object.keys(body).length !== keys.length ||
    !keys.every((key) => Object.hasOwn(body, key))
  )
    throw new ApiError("INVALID_INPUT");

  const { title, description, configuration, exampleInput, exampleOutput } =
    body as Record<string, unknown>;
  if (
    !line(title, 120) ||
    configuration !== "echo" ||
    description !== "Echo the input line." ||
    !line(exampleInput, 256) ||
    exampleOutput !== exampleInput
  )
    throw new ApiError("INVALID_PROBLEM");

  return {
    instructorId,
    configuration,
    title,
    description,
    exampleInput,
    exampleOutput,
    inputFormat: "One line of text.",
    outputFormat: "The same line, including its newline.",
    constraints:
      "One server-configured case using the approved C or C++ source.",
  };
}

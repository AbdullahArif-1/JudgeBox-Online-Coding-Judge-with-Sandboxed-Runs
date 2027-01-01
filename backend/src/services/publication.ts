import type { Publication, TestCase } from "../contracts/repositories.js";
import { ApiError } from "../middleware/errors.js";

function line(value: unknown, limit: number): value is string {
  return (
    typeof value === "string" &&
    value.length <= limit &&
    value.trim() !== "" &&
    !/[\p{Cc}\p{Cs}\p{Zl}\p{Zp}]/u.test(value)
  );
}

function text(value: unknown): value is string {
  return typeof value === "string" && Buffer.byteLength(value) <= 4095 &&
    !/[\x00-\x08\x0b-\x1f\x7f\p{Cs}]/u.test(value);
}

export function withNewline(value: string) {
  return value && !value.endsWith("\n") ? value + "\n" : value;
}

function validCase(value: unknown): value is TestCase {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 2)
    return false;
  const { input, output } = value as TestCase;
  return text(input) && text(output);
}

export function caseSize({input, output}: TestCase) {
  return 8 + Buffer.byteLength(withNewline(input)) + Buffer.byteLength(withNewline(output));
}

export function validHidden(value: unknown): value is TestCase[] {
  return Array.isArray(value) && value.length <= 7 && value.every(validCase);
}

export function publication(body: unknown, instructorId: number): Publication {
  const keys = [
    "title",
    "description",
    "configuration",
    "exampleInput",
    "exampleOutput",
  ];
  const custom = body && typeof body === "object" && "configuration" in body &&
    body.configuration === "custom";
  if (custom) keys.push("hiddenCases");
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
  if (custom) {
    const { hiddenCases } = body as Record<string, unknown>;
    if (!line(title, 120) || !text(description) || !description.trim() ||
        !text(exampleInput) || !text(exampleOutput) || !validHidden(hiddenCases))
      throw new ApiError("INVALID_PROBLEM");
    const cases = [{input: exampleInput, output: exampleOutput}, ...hiddenCases];
    if (cases.reduce((sum, item) => sum + caseSize(item), 0) > 32768)
      throw new ApiError("INVALID_PROBLEM");
    return {
      instructorId, title, description, configuration: "custom",
      exampleInput, exampleOutput, hiddenCases,
      inputFormat: "Read standard input as described above.",
      outputFormat: "Write to standard output. Whitespace and final newlines count.",
      constraints: "C17 or C++17. 128 MiB and 500 ms per case.",
    };
  }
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
      "C17 or C++17. 128 MiB and 500 ms per case.",
  };
}

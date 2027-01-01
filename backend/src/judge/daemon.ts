import { withNewline } from "../services/publication.js";
import net from "node:net";
import { isAbsolute } from "node:path";
import type { JudgeConfig, Outcome } from "../contracts/repositories.js";
import { isId } from "../middleware/input.js";

const headerSize = 20;
const streamLimit = 4096;
const responsePrefix = Buffer.from("JBOX\x01\x02");
const unavailable = {
  status: "failed",
  errorCode: "SERVICE_UNAVAILABLE",
} as const;
const timeout = { status: "failed", errorCode: "EXECUTION_TIMEOUT" } as const;
const capacity = { status: "failed", errorCode: "CAPACITY_REACHED" } as const;

// Verdict 7 describes daemon admission or system errors.
export const grades = [
  "Accepted",
  "Wrong Answer",
  "Compilation Error",
  "Runtime Error",
  "Time Limit Exceeded",
  "Memory Limit Exceeded",
  "Output Limit Exceeded",
] as const;

type Job = Pick<JudgeConfig, "fixtureId" | "stdin" | "expected" | "hiddenCases"> & {
  source?: string; // Only the terminal fixture tests omit this.
};
export type Dispatch = (id: number, job: Job) => Promise<Outcome>;

function request(id: number, job: Job) {
  if (job.source !== undefined) {
    const source = Buffer.from(job.source);
    const parts: Uint8Array[] = [];
    function append(input: Uint8Array, output: Uint8Array) {
      const lengths = Buffer.alloc(8);
      lengths.writeUInt32BE(input.length);
      lengths.writeUInt32BE(output.length, 4);
      parts.push(lengths, input, output);
    }
    append(job.stdin, job.expected ?? job.stdin);
    for (const test of job.hiddenCases ?? [])
      append(Buffer.from(withNewline(test.input)), Buffer.from(withNewline(test.output)));
    const cases = Buffer.concat(parts);
    if (!source.length || source.length > 65536 || cases.length > 32768)
      throw new Error("Invalid judge packet");
    const header = Buffer.alloc(20);
    header.write("JBOX\x01\x03");
    header.writeUInt16BE(job.fixtureId, 6);
    header.writeUInt32BE(id, 8);
    header.writeUInt32BE(cases.length, 12);
    header.writeUInt32BE(source.length, 16);
    return Buffer.concat([header, source, cases]);
  }
  const bytes = Buffer.alloc(16 + job.stdin.byteLength);
  bytes.write("JBOX\x01\x01");
  bytes.writeUInt16BE(job.fixtureId, 6);
  bytes.writeUInt32BE(id, 8);
  bytes.writeUInt32BE(job.stdin.byteLength, 12);
  bytes.set(job.stdin, 16);
  return bytes;
}

function frameSize(bytes: Buffer, id: number) {
  const out = bytes.readUInt32BE(12);
  const err = bytes.readUInt32BE(16);
  const verdict = bytes.readUInt8(6);
  if (
    !bytes.subarray(0, 6).equals(responsePrefix) ||
    bytes.readUInt32BE(8) !== id ||
    verdict > 7 ||
    bytes.readUInt8(7) > 3 ||
    out > streamLimit ||
    err > streamLimit
  )
    return -1;
  return headerSize + out + err;
}

function decode(bytes: Buffer, fixture: 1 | 2): Outcome {
  const code = bytes.readUInt8(6);
  const flags = bytes.readUInt8(7);
  const split = headerSize + bytes.readUInt32BE(12);
  const err = bytes.subarray(split);
  if (
    code === 7 &&
    flags === 0 &&
    split === headerSize &&
    err.equals(Buffer.from("queue full\n"))
  )
    return capacity;
  const verdict = grades[code];
  if (!verdict) return unavailable;

  let stderr = err.toString("utf8");
  if (verdict === "Compilation Error") {
    // GCC prefixes source locations with the operator's absolute path.
    const filename = fixture === 1 ? "echo.c" : "echo.cpp";
    stderr = stderr
      .replace(/\/[^\r\n:]*\/echo\.c(?:pp)?(?=[:\s]|$)/g, filename)
      .replace(/\/[^\s:]+/g, "[path]");
  }
  return {
    status: "completed",
    verdict,
    stdout: bytes.toString("utf8", headerSize, split),
    stderr,
    stdoutTruncated: Boolean(flags & 1),
    stderrTruncated: Boolean(flags & 2),
  };
}

interface Options {
  socketPath: string;
  maxInFlight?: number;
  connectMs?: number;
  readMs?: number;
  overallMs?: number;
}

export function createDaemon({
  socketPath,
  maxInFlight = 6,
  connectMs = 1000,
  readMs = 60_000,
  overallMs = 61_000,
}: Options): Dispatch {
  if (
    !isAbsolute(socketPath) ||
    socketPath.includes("\0") ||
    Buffer.byteLength(socketPath) > 107 ||
    !Number.isInteger(maxInFlight) ||
    maxInFlight < 1 ||
    maxInFlight > 6 ||
    ![connectMs, readMs, overallMs].every(
      (ms) => Number.isInteger(ms) && ms > 0 && ms <= 0x7fffffff,
    )
  )
    throw new Error("Invalid private judge configuration.");

  let active = 0;
  return async (id, job) => {
    if (
      !isId(id) ||
      (job.fixtureId !== 1 && job.fixtureId !== 2) ||
      !(job.stdin instanceof Uint8Array) ||
      job.stdin.byteLength > 32768
    )
      return unavailable;
    if (active >= maxInFlight) return capacity;
    active++;
    try {
      return await exchange(socketPath, id, job, connectMs, readMs, overallMs);
    } finally {
      active--;
    }
  };
}

function exchange(
  path: string,
  id: number,
  job: Job,
  connectMs: number,
  readMs: number,
  overallMs: number,
): Promise<Outcome> {
  const payload = request(id, job);
  return new Promise((resolve) => {
    let socket: net.Socket;
    try {
      socket = net.createConnection({ path });
    } catch {
      resolve(unavailable);
      return;
    }
    const bytes = Buffer.alloc(headerSize + 2 * streamLimit);
    let received = 0;
    let expected: number | undefined;
    let settled = false;
    const deadline = setTimeout(() => finish(timeout), overallMs);
    const connecting = setTimeout(() => finish(timeout), connectMs);

    function finish(outcome: Outcome) {
      if (settled) return;
      settled = true;
      clearTimeout(connecting);
      clearTimeout(deadline);
      socket.destroy();
      resolve(outcome);
    }

    socket.once("error", () => finish(unavailable));
    socket.once("close", () => finish(unavailable));
    socket.once("connect", () => {
      clearTimeout(connecting);
      socket.setTimeout(readMs, () => finish(timeout));
      // Node queues short writes. A lost reply is ambiguous, so never resend.
      socket.write(payload);
    });
    socket.on("data", (chunk: Buffer) => {
      if (received + chunk.length > bytes.length) return finish(unavailable);
      chunk.copy(bytes, received);
      received += chunk.length;
      if (expected === undefined && received >= headerSize)
        expected = frameSize(bytes, id);
      if (expected !== undefined && received > expected) finish(unavailable);
    });
    // v1 closes after one reply. Require EOF to reject trailing fragments.
    socket.once("end", () => {
      if (received !== expected) return finish(unavailable);
      finish(decode(bytes.subarray(0, received), job.fixtureId));
    });
  });
}

// Run from backend after npm run build with JUDGEBOX_CORE pointing to the
// assembled Linux checkout. The daemon owns each trusted fixture directory.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { test } from "node:test";
import { createDaemon } from "../../dist/judge/daemon.js";
import { listen, repository, sample } from "../submissions/support.js";

const core = resolve(process.env.JUDGEBOX_CORE ?? "../..");
async function start(t, directory) {
  const child = spawn(
    resolve(core, "build/judged"),
    [resolve(core, directory)],
    {
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  const exit = once(child, "exit");
  const lines = createInterface({ input: child.stdout });
  const watchdog = setTimeout(() => child.kill("SIGKILL"), 20_000);
  t.after(async () => {
    lines.close();
    if (child.exitCode === null) child.kill("SIGTERM");
    try {
      const [code] = await exit;
      assert.equal(code, 0, "daemon exited unsuccessfully");
    } finally {
      clearTimeout(watchdog);
    }
  });
  const [socketPath] = await Promise.race([
    once(lines, "line"),
    exit.then(() => {
      throw new Error("judged exited before reporting its socket");
    }),
  ]);
  return createDaemon({ socketPath });
}

test("authenticated parallel Echo submissions use the real daemon", async (t) => {
  const dispatch = await start(t, "examples");
  const repos = repository();
  const api = await listen(t, repos, dispatch);
  const requests = await Promise.all(
    ["c", "cpp"].map(async (language) => {
      const body = sample(language);
      assert.equal(
        body.source,
        await readFile(resolve(core, "examples/echo." + language), "utf8"),
      );
      const response = await api.post(body);
      assert.equal(response.status, 201);
      const row = response.body.submission;
      assert.equal(row.language, language);
      assert.equal(row.verdict, "Accepted");
      assert.equal(row.stdout, "JudgeBox\n");
      assert.equal(row.stderr, "");
      assert.deepEqual((await api.get(row.id)).body, response.body);
      return row.id;
    }),
  );
  assert.notEqual(requests[0], requests[1]);
});

// Only the operator changes fixture roots. These negative fixtures never
// become accepted browser sources, even in tests.
for (const [name, verdict] of [
  ["wrong", "Wrong Answer"],
  ["compile", "Compilation Error"],
  ["runtime", "Runtime Error"],
  ["timeout", "Time Limit Exceeded"],
]) {
  test("real daemon adapter: " + verdict, async (t) => {
    const send = await start(t, "tests/integration/fixtures/" + name);
    const result = await send(901, {
      fixtureId: 1,
      stdin: Buffer.from("JudgeBox\n"),
    });
    assert.equal(result.status, "completed");
    assert.equal(result.verdict, verdict);
    if (name === "compile") {
      assert.match(result.stderr, /echo\.c/);
      assert.ok(!result.stderr.includes(core));
    }
  });
}

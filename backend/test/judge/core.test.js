import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import { resolve } from "node:path";
import { test } from "node:test";
import { createDaemon } from "../../dist/judge/daemon.js";
import { listen, repository, sample } from "../submissions/support.js";

test("real C codec and fixture callback over an inherited stream", async (t) => {
  const core = resolve(process.env.JUDGEBOX_CORE ?? "../..");
  const tmp = await mkdtemp("/tmp/jbox-core-");
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const peer = resolve(tmp, "peer");
  execFileSync("gcc", [
    "-std=c17",
    "-D_GNU_SOURCE",
    "-Wall",
    "-Wextra",
    "-Wpedantic",
    "-Werror",
    "-I" + resolve(core, "core/include"),
    "-I" + resolve(core, "core/src"),
    "test/judge/core-peer.c",
    ...["socket", "fixture", "compiler", "runner", "limits", "verdict"].map(
      (name) => resolve(core, "core/src/" + name + ".c"),
    ),
    "-o",
    peer,
  ]);
  let directory = "examples";
  const exits = [];
  const connect = net.createConnection;
  const socketPath = resolve(tmp, "unit.sock");
  // Replace only the dial step. The real C codec reads and writes descriptor 3.
  t.mock.method(net, "createConnection", function (...args) {
    if (args[0]?.path !== socketPath) return connect.apply(this, args);
    const child = spawn(peer, [], {
      cwd: resolve(core, directory),
      stdio: ["ignore", "ignore", "inherit", "pipe"],
      env: { ...process.env, TMPDIR: tmp },
      timeout: 10_000,
    });
    exits.push(once(child, "exit"));
    const stream = child.stdio[3];
    process.nextTick(() => stream.emit("connect"));
    return stream;
  });
  const dispatch = createDaemon({ socketPath });
  // Exercise the legacy fixture peer explicitly. The daemon suite sends source.
  const api = await listen(t, repository(), (id, { fixtureId, stdin }) =>
    dispatch(id, { fixtureId, stdin }));
  const responses = await Promise.all([
    api.post(sample()),
    api.post(sample("cpp")),
  ]);
  for (const [index, response] of responses.entries()) {
    assert.equal(response.status, 201);
    const row = response.body.submission;
    assert.equal(row.language, index === 0 ? "c" : "cpp");
    assert.equal(row.verdict, "Accepted");
    assert.equal(row.stdout, "JudgeBox\n");
    assert.deepEqual((await api.get(row.id)).body, response.body);
  }
  assert.notEqual(responses[0].location, responses[1].location);
  for (const [name, verdict] of [
    ["wrong", "Wrong Answer"],
    ["compile", "Compilation Error"],
    ["runtime", "Runtime Error"],
    ["timeout", "Time Limit Exceeded"],
  ]) {
    directory = "tests/integration/fixtures/" + name;
    const result = await dispatch(80, {
      fixtureId: 1,
      stdin: Buffer.from("JudgeBox\n"),
    });
    assert.equal(result.verdict, verdict);
    if (name === "compile") {
      assert.match(result.stderr, /echo\.c/);
      assert.ok(!result.stderr.includes(core));
    }
  }
  assert.deepEqual(
    await Promise.all(exits),
    Array.from({ length: 6 }, () => [0, null]),
  );
});

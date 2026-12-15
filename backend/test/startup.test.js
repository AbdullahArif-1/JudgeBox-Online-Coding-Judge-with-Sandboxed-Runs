import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { test } from "node:test";
import { readConfig } from "../dist/config/index.js";

const secret = randomBytes(32).toString("hex");
test("configuration validates secret format and port before opening a socket", () => {
  assert.equal(readConfig({ AUTH_SECRET_HEX: secret }).port, 3000);
  for (const value of [undefined, "", "x".repeat(64), secret.slice(2)]) {
    assert.throws(
      () => readConfig({ AUTH_SECRET_HEX: value }),
      /AUTH_SECRET_HEX/,
    );
  }
  for (const port of ["", "-1", "0", "1.1", "3000x", "65536"]) {
    assert.throws(
      () => readConfig({ AUTH_SECRET_HEX: secret, PORT: port }),
      /PORT/,
    );
  }
});

function launch(key, port) {
  return spawn(process.execPath, ["dist/server.js"], {
    env: { ...process.env, AUTH_SECRET_HEX: key, PORT: String(port) },
    stdio: ["ignore", "pipe", "pipe"],
  });
}
test("invalid startup fails without printing the supplied secret", async () => {
  const child = launch("private-value", 3000);
  let log = "";
  child.stderr.on("data", (chunk) => {
    log += chunk;
  });
  assert.equal((await once(child, "close"))[0], 1);
  assert.match(log, /startup failed/);
  assert.doesNotMatch(log, /private-value|\bat .*\.js/);
});
test(
  "server starts on loopback and a conflicting listener exits cleanly",
  { timeout: 15000 },
  async (t) => {
    const reserve = createServer().listen(0, "127.0.0.1");
    await once(reserve, "listening");
    const { port } = reserve.address();
    await new Promise((resolve) => reserve.close(resolve));
    const child = launch(secret, port);
    t.after(() => child.kill());
    const [line] = await once(child.stdout, "data");
    assert.match(line.toString(), /127\.0\.0\.1/);
    const response = await fetch(`http://127.0.0.1:${port}/api/health`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { status: "ok" });
    const conflict = launch(secret, port);
    let log = "";
    conflict.stderr.on("data", (chunk) => {
      log += chunk;
    });
    assert.equal((await once(conflict, "close"))[0], 1);
    assert.match(log, /loopback listener/);
    assert.ok(!log.includes(secret));
  },
);

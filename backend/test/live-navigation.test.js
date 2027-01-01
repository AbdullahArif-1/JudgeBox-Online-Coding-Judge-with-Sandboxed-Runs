import assert from "node:assert/strict";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { SignJWT } from "jose";
import { createApp } from "../dist/app.js";

test("the live app authenticates standings before accessing storage", async (t) => {
  const key = randomBytes(32);
  const calls = [];
  const app = createApp({ key }, {
    async getLeaderboard(id) {
      calls.push(id);
      return [];
    },
  });
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api/leaderboard?labId=2`;
  assert.equal((await fetch(url)).status, 401);
  assert.deepEqual(calls, []);
  const token = await new SignJWT({})
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("judgebox-api").setAudience("judgebox-demo").setSubject("7")
    .setIssuedAt().setExpirationTime("5m").sign(key);
  const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { entries: [] });
  assert.deepEqual(calls, [2]);
});

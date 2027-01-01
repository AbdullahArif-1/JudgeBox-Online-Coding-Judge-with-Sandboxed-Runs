import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { randomBytes } from "node:crypto";
import express from "express";
import { SignJWT } from "jose";
import { authenticate } from "../dist/auth/index.js";
import { errorHandler } from "../dist/middleware/errors.js";
import { leaderboardRouter } from "../dist/routes/leaderboard.js";

test("leaderboard verifies JWT, validates lab and projects only public fields", async (t) => {
  const key = randomBytes(32);
  const token = await new SignJWT({}).setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer("judgebox-api").setAudience("judgebox-demo").setSubject("7")
    .setIssuedAt().setExpirationTime("5m").sign(key);
  const entry = { rank: 1, displayName: "Student B", score: 2 };
  const app = express();
  app.use("/api/leaderboard", authenticate({ key }), leaderboardRouter({
    async getLeaderboard(id) {
      if (id === 2) return [];
      if (id !== 1) return null;
      return [{ ...entry, id: 7, email: "hidden", source: "hidden", stdin: "hidden",
        passwordHash: "hidden", token: "hidden" }];
    },
  }));
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise(resolve => server.close(resolve)));
  await once(server, "listening");
  const get = (query, auth = token) => fetch(
    "http://127.0.0.1:" + server.address().port + "/api/leaderboard?" + query,
    { headers: auth ? { Authorization: "Bearer " + auth } : {} },
  );
  for (const auth of ["", "invalid"]) assert.equal((await get("labId=1", auth)).status, 401);
  for (const query of ["", "labId=01", "labId=0", "labId=4294967296", "labId=1&labId=2", "labId=1&userId=9"])
    assert.equal((await get(query)).status, 400);
  assert.equal((await get("labId=9")).status, 404);
  assert.deepEqual(await (await get("labId=2")).json(), { entries: [] });
  const response = await get("labId=1");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.deepEqual(await response.json(), { entries: [entry] });
});

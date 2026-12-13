import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { after, before, test } from "node:test";
import { hash } from "bcryptjs";
import { SignJWT } from "jose";
import { Router } from "express";
import { createApp } from "../dist/app.js";
import { readConfig } from "../dist/config/index.js";
import { ApiError } from "../dist/middleware/errors.js";

const config = readConfig({ AUTH_SECRET_HEX: randomBytes(32).toString("hex") });
const password = randomBytes(24).toString("hex");
const email = "student@example.test";
const passwordHash = await hash(password, 12);
const hidden = "private-fixture-marker";
const row = {
  id: 1,
  title: "Echo",
  description: "Echo the input.",
  inputFormat: "Text",
  outputFormat: "Text",
  constraints: "One line",
  expected: hidden,
  hiddenCases: [hidden],
};
const repositories = {
  findUserByEmail: async (value) =>
    value === email ? { id: 7, email, passwordHash, secret: hidden } : null,
  listProblems: async () => [row],
  getPublicProblem: async (id) => (id === 1 ? row : null),
};

async function listen(repos, router) {
  const server = createApp(config, repos, router).listen(0, "127.0.0.1");
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api`;
  return {
    request: async (path, options = {}) => {
      const res = await fetch(url + path, options);
      return {
        status: res.status,
        headers: res.headers,
        body: await res.json(),
      };
    },
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

function post(body) {
  return {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  };
}

const bearer = (token) => ({ headers: { Authorization: "Bearer " + token } });
function error(response, status, code) {
  assert.equal(response.status, status);
  assert.deepEqual(Object.keys(response.body), ["error"]);
  assert.deepEqual(Object.keys(response.body.error).sort(), [
    "code",
    "message",
  ]);
  assert.equal(response.body.error.code, code);
  assert.equal(typeof response.body.error.message, "string");
  assert.ok(!JSON.stringify(response.body).includes(hidden));
}

let api, token;
before(async () => {
  api = await listen(repositories);
  const login = await api.request(
    "/auth/login",
    post({ email: "  STUDENT@example.test ", password }),
  );
  assert.equal(login.status, 200);
  assert.deepEqual(Object.keys(login.body).sort(), [
    "expiresIn",
    "token",
    "tokenType",
    "user",
  ]);
  assert.deepEqual(login.body.user, { id: 7, email });
  assert.equal(login.body.tokenType, "Bearer");
  assert.equal(login.body.expiresIn, 900);
  assert.equal(login.headers.get("cache-control"), "no-store");
  token = login.body.token;
});
after(async () => api?.close());

test("health is public and reports liveness", async () => {
  const res = await api.request("/health");
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { status: "ok" });
});
test("valid login token accesses allowlisted problem list and detail", async () => {
  const list = await api.request("/problems", bearer(token));
  assert.equal(list.status, 200);
  assert.deepEqual(list.body, { problems: [{ id: 1, title: "Echo" }] });
  const detail = await api.request("/problems/1", bearer(token));
  assert.equal(detail.status, 200);
  const publicRow = {
    id: row.id,
    title: row.title,
    description: row.description,
    inputFormat: row.inputFormat,
    outputFormat: row.outputFormat,
    constraints: row.constraints,
  };
  assert.deepEqual(detail.body, { problem: publicRow });
});
test("wrong password and unknown user produce identical safe errors", async () => {
  const bad = await api.request(
    "/auth/login",
    post({ email, password: "incorrect" }),
  );
  const absent = await api.request(
    "/auth/login",
    post({ email: "absent@example.test", password }),
  );
  error(bad, 401, "INVALID_CREDENTIALS");
  assert.deepEqual(absent.body, bad.body);
  assert.equal(absent.status, 401);
});
test("login rejects malformed, missing, oversized and unsupported input", async (t) => {
  const local = await listen(repositories);
  t.after(local.close);
  for (const body of [
    { email: "bad", password },
    { email },
    { email, password, userId: 1 },
    { email, password: "é".repeat(37) },
    { email, password: "" },
    [],
    null,
  ]) {
    error(await local.request("/auth/login", post(body)), 400, "INVALID_INPUT");
  }
  for (const body of [
    "{",
    JSON.stringify({ email, password: "x".repeat(5000) }),
  ]) {
    error(
      await local.request("/auth/login", { ...post({}), body }),
      400,
      "INVALID_INPUT",
    );
  }
  error(
    await local.request("/auth/login", { method: "POST", body: "email=x" }),
    400,
    "INVALID_INPUT",
  );
});
test("login throttles on the eleventh attempt even with spoofed forwarding headers", async (t) => {
  const local = await listen(repositories);
  t.after(local.close);
  for (let i = 0; i < 11; i++) {
    const opts = post({});
    opts.headers["x-forwarded-for"] = "192.0.2." + i;
    const res = await local.request("/auth/login", opts);
    if (i < 10) error(res, 400, "INVALID_INPUT");
    else {
      error(res, 429, "RATE_LIMITED");
      assert.ok(Number(res.headers.get("retry-after")) > 0);
    }
  }
});
test("all problem and submission entry points require a bearer token", async () => {
  for (const [path, opts] of [
    ["/problems", {}],
    ["/problems/1", {}],
    ["/submissions", post({})],
    ["/submissions/4", {}],
  ]) {
    const res = await api.request(path, opts);
    error(res, 401, "UNAUTHENTICATED");
    assert.equal(res.headers.get("www-authenticate"), "Bearer");
  }
});
test("rejects malformed, expired, wrongly signed and cross-audience tokens", async () => {
  const make = (key, aud, exp) =>
    new SignJWT({})
      .setProtectedHeader({ alg: "HS256", typ: "JWT" })
      .setSubject("7")
      .setIssuer("judgebox-api")
      .setAudience(aud)
      .setIssuedAt()
      .setExpirationTime(exp)
      .sign(key);
  const now = Math.floor(Date.now() / 1000);
  for (const invalid of [
    "invalid",
    await make(config.key, "judgebox-demo", now - 1),
    await make(randomBytes(32), "judgebox-demo", now + 60),
    await make(config.key, "elsewhere", now + 60),
  ]) {
    error(
      await api.request("/problems", bearer(invalid)),
      401,
      "UNAUTHENTICATED",
    );
  }
});
test("validates problem identifiers and handles absent resources", async () => {
  for (const id of ["0", "-1", "01", "1.1", "4294967296", "abc", "%zz"]) {
    error(
      await api.request("/problems/" + id, bearer(token)),
      400,
      "INVALID_INPUT",
    );
  }
  for (const path of ["/problems/2", "/missing"]) {
    error(await api.request(path, bearer(token)), 404, "NOT_FOUND");
  }
});
test("repository failures and malformed public data cannot disclose internal details", async (t) => {
  const local = await listen({
    async findUserByEmail() {
      throw new ApiError("SERVICE_UNAVAILABLE");
    },
    async listProblems() {
      throw new Error(hidden);
    },
    async getPublicProblem() {
      return { ...row, description: { hidden } };
    },
  });
  t.after(local.close);
  error(
    await local.request("/auth/login", post({ email, password })),
    503,
    "SERVICE_UNAVAILABLE",
  );
  for (const path of ["/problems", "/problems/1"]) {
    error(await local.request(path, bearer(token)), 500, "INTERNAL_ERROR");
  }
});
test("disconnected app exposes health and returns 503 on unavailable dependencies", async (t) => {
  const local = await listen();
  t.after(local.close);
  assert.equal((await local.request("/health")).status, 200);
  error(
    await local.request("/auth/login", post({ email, password })),
    503,
    "SERVICE_UNAVAILABLE",
  );
  error(
    await local.request("/problems", bearer(token)),
    503,
    "SERVICE_UNAVAILABLE",
  );
  error(
    await local.request("/submissions/1", bearer(token)),
    503,
    "SERVICE_UNAVAILABLE",
  );
});
test("router mount supplies verified identity and parsed JSON to downstream code", async (t) => {
  const router = Router();
  router.post("/", (req, res) =>
    res.json({ principal: res.locals.userId, read: req.body.problemId }),
  );
  const local = await listen(repositories, router);
  t.after(local.close);
  const opts = post({ problemId: 10, userId: 99 });
  Object.assign(opts.headers, bearer(token).headers);
  const res = await local.request("/submissions", opts);
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { principal: 7, read: 10 });
});

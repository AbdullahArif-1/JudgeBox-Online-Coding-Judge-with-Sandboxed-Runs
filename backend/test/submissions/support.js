import assert from "node:assert/strict";
import { randomBytes, createHash } from "node:crypto";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { hashSync } from "bcryptjs";
import { createApp } from "../../dist/app.js";
import { submissionRouter } from "../../dist/routes/submissions.js";

const password = randomBytes(16).toString("hex");
const passwordHash = hashSync(password, 4);
const config = { key: randomBytes(32), port: 3000 };

export function sample(language = "c") {
  const source = readFileSync(
    new URL(`echo.${language}`, import.meta.url),
    "utf8",
  );
  return { language, problemId: 31, source };
}

// Contract fixture for the missing PostgreSQL repository. Keep it outside the app
// so a new HTTP listener must actually read records through findOwnedSubmission.
export function repository() {
  const rows = new Map();
  return {
    rows,
    async findUserByEmail(email) {
      return {
        id: email === "owner@example.test" ? 7 : 9,
        email,
        passwordHash,
      };
    },
    async getPublicProblem(id) {
      return id === 31 || id === 32 ? { id } : null;
    },
    async getJudgeProblem(problemId, language) {
      if (problemId !== 31) return null;
      return {
        problemId,
        language,
        fixtureId: language === "c" ? 1 : 2,
        sourceSha256: createHash("sha256")
          .update(sample(language).source)
          .digest("hex"),
        stdin: Buffer.from("JudgeBox\n"),
      };
    },
    async createSubmission(input) {
      const row = { ...input, id: rows.size + 1, status: "pending" };
      rows.set(row.id, row);
      return row;
    },
    async finishSubmission(id, result) {
      assert.equal(rows.get(id).status, "pending");
      const row = { ...rows.get(id), ...result };
      rows.set(id, row);
      return row;
    },
    async findOwnedSubmission(userId, id) {
      const row = rows.get(id);
      return row?.userId === userId ? row : null;
    },
  };
}

export async function listen(t, repos, dispatch) {
  const app = createApp(config, repos, submissionRouter(repos, dispatch));
  const server = app.listen(0, "127.0.0.1");
  const close = () => new Promise((resolve) => server.close(resolve));
  t.after(close);
  await once(server, "listening");
  const url = `http://127.0.0.1:${server.address().port}/api`;
  async function login(name) {
    const res = await fetch(url + "/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: name + "@example.test", password }),
    });
    assert.equal(res.status, 200);
    return (await res.json()).token;
  }
  const owner = await login("owner");
  async function request(path, body, token = owner) {
    const res = await fetch(url + "/submissions" + path, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return {
      status: res.status,
      location: res.headers.get("location"),
      body: await res.json(),
    };
  }
  return {
    login,
    close,
    post: (body, token) => request("", body, token),
    get: (id, token) => request("/" + id, undefined, token),
  };
}

import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { test } from "node:test";
import { createApp } from "../dist/app.js";
import { ApiError } from "../dist/middleware/errors.js";
import { submissionRouter } from "../dist/routes/submissions.js";
import { repository, sample } from "./submissions/support.js";
import { hashSync } from "bcryptjs";

const password = randomBytes(20).toString("hex");
const passwordHash = hashSync(password, 4);
const input = {
  title: "Echo lab",
  configuration: "echo",
  description: "Echo the input line.",
  exampleInput: "hello",
  exampleOutput: "hello",
};

async function setup(t) {
  const writes = [];
  const instructor = { id: 7, role: "instructor" };
  const student = { id: 9, role: "student" };
  const repos = {
    ...repository(),
    async findUserByEmail(email) {
      return {
        ...(email.startsWith("teacher@") ? instructor : student),
        email,
        passwordHash,
      };
    },
    async findUserById(id) {
      return id === 7 ? instructor : student;
    },
    async publishProblem(data) {
      writes.push({ ...data, id: 42, stdin: "private", expected: "private" });
      return writes[0];
    },
    async listProblems() {
      return writes;
    },
    async getPublicProblem(id) {
      return writes.find((row) => row.id === id) ?? null;
    },
  };
  const app = createApp(
    { key: randomBytes(32) },
    repos,
    submissionRouter(repos, assert.fail),
  );
  const server = app.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");
  async function request(path, token, body) {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/" + path,
      {
        method: body === undefined ? "GET" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token && { Authorization: "Bearer " + token }),
        },
        body: typeof body === "string" ? body : JSON.stringify(body),
      },
    );
    return {
      status: response.status,
      location: response.headers.get("location"),
      data: await response.json(),
    };
  }
  async function login(name, role) {
    const email = name + "@example.test";
    const { data } = await request("auth/login", null, { email, password });
    assert.deepEqual(data.user, { email, ...role });
    return data.token;
  }
  const teacher = await login("teacher", instructor);
  const learner = await login("learner", student);
  return { request, teacher, learner, repos, writes, instructor };
}

test("instructor publishes Echo and students see only its public fields", async (t) => {
  const { request, teacher, learner, writes } = await setup(t);
  const problem = { id: 42, title: input.title };
  assert.deepEqual(await request("problems", teacher, input), {
    status: 201,
    location: "/api/problems/42",
    data: { problem },
  });
  assert.equal(writes.length, 1);
  const detail = {
    ...problem,
    description: input.description,
    exampleInput: "hello",
    exampleOutput: "hello",
    inputFormat: "One line of text.",
    outputFormat: "The same line, including its newline.",
    constraints:
      "C17 or C++17. 128 MiB and 500 ms per case.",
  };
  assert.deepEqual(writes[0], {
    ...detail,
    instructorId: 7,
    configuration: "echo",
    stdin: "private",
    expected: "private",
  });
  assert.deepEqual((await request("problems", learner)).data, {
    problems: [problem],
  });
  assert.deepEqual((await request("problems/42", learner)).data, {
    problem: detail,
  });
});

test("missing, invalid, revoked and student credentials cannot write", async (t) => {
  const { request, teacher, learner, writes, instructor, repos } =
    await setup(t);
  for (const token of [null, "invalid", teacher + "x"])
    assert.equal((await request("problems", token, input)).status, 401);
  for (const body of [
    input,
    { ...input, role: "instructor", instructorId: 7 },
    "{",
  ]) {
    const result = await request("problems", learner, body);
    assert.equal(result.status, 403);
    assert.deepEqual(result.data, {
      error: { code: "FORBIDDEN", message: "Access denied." },
    });
  }
  instructor.role = "student";
  assert.equal((await request("problems", teacher, input)).status, 403);
  delete instructor.role;
  assert.equal((await request("problems", teacher, input)).status, 403);
  repos.findUserById = async () => null;
  assert.equal((await request("problems", teacher, input)).status, 401);
  assert.deepEqual(writes, []);
});

test("rejects malformed, privileged or incompatible payloads before storage", async (t) => {
  const { request, teacher, writes } = await setup(t);
  const invalid = [
    "{",
    "null",
    [],
    {},
    " ".repeat(131072) + JSON.stringify(input),
  ];
  for (const key of Object.keys(input))
    for (const value of [undefined, null, 7, {}, [], "", "  ", "a".repeat(257)])
      invalid.push({ ...input, [key]: value });
  for (const key of [
    "role",
    "isAdmin",
    "isInstructor",
    "instructorId",
    "userId",
    "createdBy",
    "fixtureId",
    "published",
    "stdin",
    "id",
  ])
    invalid.push({ ...input, [key]: 1 });
  for (const value of [
    "a\nb",
    "a\0b",
    "\ud800",
    " ".repeat(4),
    "a".repeat(257),
  ])
    invalid.push({ ...input, exampleInput: value, exampleOutput: value });
  invalid.push(
    { ...input, title: "a".repeat(121) },
    { ...input, configuration: "sum" },
    { ...input, description: "Add two numbers" },
    { ...input, exampleOutput: "HELLO" },
  );
  for (const body of invalid)
    assert.equal((await request("problems", teacher, body)).status, 400);
  assert.deepEqual(writes, []);
  const line = " x".repeat(128);
  assert.equal(
    (
      await request("problems", teacher, {
        ...input,
        title: "a".repeat(120),
        exampleInput: line,
        exampleOutput: line,
      })
    ).status,
    201,
  );
  assert.equal(writes[0].exampleInput, line);
});

test("closed storage, conflict and unexpected errors have safe responses", async (t) => {
  const { request, teacher, repos, writes } = await setup(t);
  delete repos.publishProblem;
  assert.equal((await request("problems", teacher, input)).status, 503);
  repos.publishProblem = async () => {
    throw new ApiError("PUBLICATION_CONFLICT");
  };
  assert.equal((await request("problems", teacher, input)).status, 409);
  repos.publishProblem = async () => {
    throw new Error("private database details");
  };
  const result = await request("problems", teacher, input);
  assert.equal(result.status, 500);
  assert.deepEqual(result.data, {
    error: { code: "INTERNAL_ERROR", message: "Internal server error." },
  });
  assert.deepEqual(writes, []);
});

test("when repositories exclude a draft, neither detail nor submission allocates a record", async (t) => {
  const { request, learner, repos } = await setup(t);
  assert.equal((await request("problems/99", learner)).status, 404);
  assert.equal(
    (await request("submissions", learner, { ...sample(), problemId: 99 }))
      .status,
    404,
  );
  assert.equal(repos.rows.size, 0);
});

test("custom publication keeps multiline cases private and bounds the whole packet", async (t) => {
  const {request, teacher, learner, writes} = await setup(t);
  const hidden = {input:"301\n504", output:"805"};
  const custom = {
    configuration:"custom", title:"Addition", description:"Read two lines.\nPrint their sum.",
    exampleInput:"1\n2", exampleOutput:"3", hiddenCases:[hidden],
  };
  for (const hiddenCases of [null, [null], [{...hidden, id:1}], Array(8).fill(hidden),
      [{...hidden,input:"é".repeat(2048)}], Array(7).fill({input:"1".repeat(4095),output:"x".repeat(4095)})])
    assert.equal((await request("problems", teacher, {...custom,hiddenCases})).status,400);
  assert.equal(writes.length,0);
  assert.equal((await request("problems", teacher, custom)).status,201);
  assert.deepEqual(writes[0].hiddenCases, [hidden]);
  const detail = (await request("problems/42", learner)).data.problem;
  assert.equal(detail.exampleInput, custom.exampleInput);
  assert.equal(detail.exampleOutput, "3");
  assert.doesNotMatch(JSON.stringify(detail), /hiddenCases|301|504|805/);
});

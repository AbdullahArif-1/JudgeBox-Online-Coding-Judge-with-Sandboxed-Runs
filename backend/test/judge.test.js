import assert from "node:assert/strict";
import { once } from "node:events";
import net, { createServer, Socket } from "node:net";
import { test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { createDaemon } from "../dist/judge/daemon.js";
import { listen, repository, sample } from "./submissions/support.js";

const job = { fixtureId: 1, stdin: Buffer.from("JudgeBox\n") };
function frame(id, verdict = 0, out = "", err = "", flags = 0) {
  const header = Buffer.from("4a424f5801020000000000000000000000000000", "hex");
  header[6] = verdict;
  header[7] = flags;
  header.writeUInt32BE(id, 8);
  header.writeUInt32BE(Buffer.byteLength(out), 12);
  header.writeUInt32BE(Buffer.byteLength(err), 16);
  return Buffer.concat([header, Buffer.from(out), Buffer.from(err)]);
}

async function peer(t, respond, options = {}) {
  const socketPath = "/unit-test/peer.sock";
  const clients = new Set();
  const server = createServer((socket) => {
    clients.add(socket);
    socket.on("error", () => socket.destroy());
    socket.once("close", () => clients.delete(socket));
    let bytes = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      bytes = Buffer.concat([bytes, chunk]);
      if (bytes.length < 16) return;
      const source = bytes[5] === 3;
      if (source && bytes.length < 20) return;
      const prefix = source ? 20 + bytes.readUInt32BE(16) : 16;
      if (bytes.length === prefix + bytes.readUInt32BE(12)) respond(socket, bytes);
    });
  });
  t.after(async () => {
    for (const socket of clients) socket.destroy();
    await new Promise((resolve) => server.close(resolve));
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  // Only the test peer uses loopback. Production always connects by pathname.
  const connect = net.createConnection;
  t.mock.method(net, "createConnection", function (...args) {
    if (args[0]?.path === socketPath)
      return connect({ port: server.address().port, host: "127.0.0.1" });
    return connect.apply(this, args);
  });
  return createDaemon({ socketPath, overallMs: 2000, ...options });
}

test("v1 Big Endian request and fragmented bounded binary reply", async (t) => {
  const send = await peer(t, async (socket, bytes) => {
    assert.equal(
      bytes.toString("hex"),
      "4a424f5801010002ffffffff0000000300ff0a",
    );
    const reply = frame(
      0xffffffff,
      6,
      Buffer.alloc(4096, 65),
      Buffer.from([255, 0, 10]),
      3,
    );
    for (const part of [
      reply.subarray(0, 7),
      reply.subarray(7, 21),
      reply.subarray(21),
    ]) {
      socket.write(part);
      await delay(3);
    }
    socket.end();
  });
  assert.deepEqual(
    await send(0xffffffff, { fixtureId: 2, stdin: Buffer.from([0, 255, 10]) }),
    {
      status: "completed",
      verdict: "Output Limit Exceeded",
      stdout: "A".repeat(4096),
      stderr: "\uFFFD\0\n",
      stdoutTruncated: true,
      stderrTruncated: true,
    },
  );
});

test("invalid, incomplete, extra and mismatched replies fail closed", async (t) => {
  const invalid = [
    frame(2, 7, "", "queue full\n"),
    frame(1, 255),
    frame(1, 8),
    frame(1, 0, "", "", 4),
    frame(1).subarray(0, 19),
    frame(1, 0, "x").subarray(0, 20),
    Buffer.concat([frame(1), Buffer.of(1)]),
    Buffer.alloc(0),
  ];
  for (const offset of [0, 4, 5, 12, 16]) {
    const bytes = frame(1);
    bytes[offset] = 99;
    invalid.push(bytes);
  }
  let reply;
  const send = await peer(t, (socket) => socket.end(reply));
  for (reply of invalid)
    assert.equal((await send(1, job)).errorCode, "SERVICE_UNAVAILABLE");
});

test("only exact admission evidence selects 429, program stderr stays data", async (t) => {
  let reply;
  const send = await peer(t, (socket) => socket.end(reply));
  reply = frame(1, 7, "", "queue full\n");
  assert.equal((await send(1, job)).errorCode, "CAPACITY_REACHED");
  for (reply of [
    frame(1, 7, "", "duplicate job ID\n"),
    frame(1, 7, "", "worker unavailable\n"),
    frame(1, 7, "", "queue full\n", 2),
    frame(1, 7, "", "queue full"),
  ])
    assert.equal((await send(1, job)).errorCode, "SERVICE_UNAVAILABLE");
  reply = frame(1, 3, "", "queue full\n");
  assert.equal((await send(1, job)).verdict, "Runtime Error");
});

test("a stalled peer causes persisted 504, excess jobs get 429 and capacity recovers", async (t) => {
  const arrived = Promise.withResolvers();
  let count = 0;
  const send = await peer(
    t,
    (socket, bytes) => {
      if (++count === 1) arrived.resolve();
      else socket.end(frame(bytes.readUInt32BE(8)));
    },
    { maxInFlight: 1, readMs: 350 },
  );
  const api = await listen(t, repository(), send);
  const first = api.post(sample());
  await Promise.race([
    arrived.promise,
    first.then(() => assert.fail("peer never received the request")),
  ]);
  assert.equal((await api.post(sample())).status, 429);
  assert.equal((await first).status, 504);
  assert.equal(
    (await api.get(1)).body.submission.errorCode,
    "EXECUTION_TIMEOUT",
  );
  assert.equal(
    (await api.get(2)).body.submission.errorCode,
    "CAPACITY_REACHED",
  );
  assert.equal((await api.post(sample())).status, 201);
  assert.equal(count, 2);
});

test("overall deadline stops a trickle and closes the connection", async (t) => {
  const closed = Promise.withResolvers();
  const send = await peer(
    t,
    (socket) => {
      const timer = setInterval(() => socket.write(Buffer.of(74)), 25);
      socket.once("close", () => {
        clearInterval(timer);
        closed.resolve();
      });
    },
    { overallMs: 150, readMs: 100 },
  );
  assert.equal((await send(1, job)).errorCode, "EXECUTION_TIMEOUT");
  await Promise.race([
    closed.promise,
    delay(1000, null, { ref: false }).then(() =>
      assert.fail("socket stayed open"),
    ),
  ]);
});

test("compiler diagnostics hide absolute fixture and temporary paths", async (t) => {
  const send = await peer(t, (socket) =>
    socket.end(
      frame(
        1,
        2,
        "",
        "/private/repo with spaces/echo.c:1:2: error\n/tmp/ccAbc.o: link failure\n",
      ),
    ),
  );
  const result = await send(1, job);
  assert.equal(result.verdict, "Compilation Error");
  assert.equal(result.stderr, "echo.c:1:2: error\n[path]: link failure\n");
});

test("a missing connect event expires and the client socket is destroyed", async (t) => {
  let client;
  t.mock.method(net, "createConnection", function () {
    client = new Socket();
    return client;
  });
  const send = createDaemon({
    socketPath: "/unit-test/stall.sock",
    connectMs: 30,
  });
  assert.equal((await send(1, job)).errorCode, "EXECUTION_TIMEOUT");
  assert.equal(client.destroyed, true);
});

test("concurrent out-of-order results stay bound to the correct owner rows", async (t) => {
  let waiting;
  const send = await peer(t, (socket, bytes) => {
    const id = bytes.readUInt32BE(8);
    const fixture = bytes.readUInt16BE(6);
    const respond = () => socket.end(frame(id, 0, "fixture " + fixture));
    if (!waiting) waiting = respond;
    else {
      respond();
      setTimeout(waiting, 20);
    }
  });
  const api = await listen(t, repository(), send);
  const responses = await Promise.all([
    api.post(sample()),
    api.post(sample("cpp")),
  ]);
  assert.notEqual(responses[0].location, responses[1].location);
  for (const [index, response] of responses.entries()) {
    assert.equal(response.status, 201);
    assert.equal(response.body.submission.stdout, "fixture " + (index + 1));
    assert.deepEqual(
      (await api.get(response.body.submission.id)).body,
      response.body,
    );
  }
});

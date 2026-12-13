# Submission bridge verification

Run from `backend/` on Node 22.12 or newer.

```sh
npm ci
npm run typecheck
npm test
```

The default suite tests Express login and ownership with a repository fixture.
Its protocol tests redirect the dial step to a controlled loopback peer. They
exercise split frames, invalid lengths, extra bytes, correlation failures,
deadlines and backpressure. The application adapter accepts only an absolute
Unix socket path.

For integration, set `JUDGEBOX_CORE` to an absolute path to the assembled
Linux core checkout. The candidate tested for #28 is
`4542f90413de7ee75164239b448a904825b3d3e3`. Verify its fixture digests against
the approved v0.1 before enabling the demo. The two Echo source files under
`test/submissions/` are byte-for-byte copies from that candidate.

```sh
npm run build
timeout 45 node --test test/judge/core.test.js
make -C "$JUDGEBOX_CORE" build/judged
timeout 120 node --test test/judge/daemon.test.js
```

The first integration test runs a C peer on an inherited stream. It links the
core's v1 codec, fixture callback, compiler, runner, limits and verdict. The
second starts the real daemon with its private listener, FIFO and workers.
Both tests use the same approved Echo inputs through the authenticated API.
Negative cases select dedicated trusted fixture directories directly at the
adapter boundary. Neither test verifies PostgreSQL durability.

For application integration, instantiate one dispatcher per daemon and pass
the same repository instance to the app and the router.

```ts
const dispatch = createDaemon({ socketPath });
const app = createApp(config, repositories, submissionRouter(repositories, dispatch));
```

Use the path printed by the local daemon. After #27 and final wiring, repeat
a submission against the seeded database, restart the API, retrieve its Location
as the owner and check that a different account gets 404. If finalization
fails, inspect the pending record after the handler exits. Never automatically
resubmit work with an ambiguous result.

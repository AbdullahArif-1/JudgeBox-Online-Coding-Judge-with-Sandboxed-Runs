# Workers and private submissions

## Follow one job

The editor sends a published problem ID, language and student source. The API creates an attempt and uses its ID as the job ID. In core/src/server.c the parent calls jb_queue_push on admission, then jb_queue_pop and jb_pool_submit when a worker is free. Linux schedules the workers independently. jb_pool_collect returns the response ID so the parent can match a result to its waiting client. The socket layer handles partial reads and deadlines before queuing a complete job.

Run `make test-queue`. Two real workers execute controlled callbacks. An atomic gate holds the first callback until the parent checks the second ID and output. The test rejects a duplicate active ID and checks for unreaped children after shutdown.

```text
FIFO dispatch 31 32 (two workers)
Collected 32
Collected 31
```

**Safe viva edit** — In a disposable checkout change the loop endpoint 120 in test_queue to 122 and the final expected IDs to 122 and 123. Rerun `make test-queue`. Capacity stays at two. Jobs 100 and 101 fit, 102 is refused, then removing 100 allows 102 behind 101.

## Abdullah — integration

Stacked on #40 at 907769a, including #39 and the initial #37 contract. Use the existing Submissions button. The named export SubmissionHistory in frontend/src/SubmissionHistory.tsx accepts token, open(id), busy and onExpired. Result in live.tsx displays the saved verdict. The existing submissionRouter uses Zain's listOwnedSubmissions query with the authenticated identity.

- POST /api/submissions takes problemId, language and source. After a missing reply, use GET only. Location can identify an allocated attempt.
- GET /api/submissions returns newest first or an empty array. A redacted example follows.
- GET /api/submissions/11 reopens the exact attempt. Other owners and unknown IDs both get 404.

```json
{"submissions":[{"id":11,"problemId":4,"title":"Live Echo verification","createdAt":"2026-12-29T13:37:09.455Z","language":"c","status":"completed","verdict":"Accepted"}]}
```

## Shujaan — trusted cases and evidence

- Unmodified examples/echo.c and examples/echo.cpp should show Accepted with the same ID on reopen. Use tests/integration/fixtures/wrong/echo.c only in the isolated test registry for Wrong Answer. Web edits are compiled. A wrong answer should remain visible in private history.
- A temporary Linux harness used jb_pool_start with jb_execute_fixture, the repository limits and a private temporary build directory. C job 41 and C++ job 42 returned Accepted. Job 50 returned Wrong Answer. This bypassed the socket.
- A disposable PostgreSQL 16.16 run adapted db/verify-live.mjs locally to read history via HTTP with a simulated Accepted dispatch. Problem 4, attempts 11 then 10, matched the owner query after restarting PostgreSQL and the API. The second account could neither list them nor open either ID.
- [390 px capture](../evidence/sprint-3/history-phone.png) uses simulated browser data. Double-click produced one POST. A lost reply led to reads only. A 504 with Location allowed a pending status lookup. Logout cleared results.
- Run make, make test-queue, make test-compiler and backend npm test. In frontend run npm run lint, npm run build:live and npx playwright test tests/history.spec.ts tests/publication.spec.ts tests/leaderboard.spec.ts. Local Chromium used a temporary executable path override.
- This environment lacks /proc/thread-self/children and denied filesystem Unix socket creation. make test stopped at the protocol client check. make test-integration and make demo stopped at daemon startup. Rerun on the shared Linux build before release. Compose and isolated handbook evidence remain team checks.

OpenAI Codex assisted with implementation, tests and this handoff. Independent review is pending.

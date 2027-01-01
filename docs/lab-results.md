# Sprint 3 lab results · #38

Built on the publication contract in #37, cd27949. The proposed rule from #38 is implemented with competition ranks (1, 1, 3). Only students with a solve appear. A completed Accepted result on a published problem scores once per student in that problem's lab, across both languages. The sort after rank uses public alias and internal ID. Neither email nor internal ID is needed in the response. When an account has no chosen alias, migration 002 assigns a random public name. Lab membership here describes problems, not a class enrollment list.

## Handoff to Abdullah

The PostgreSQL adapter returned by `createPostgresRepositories(pool)` now implements `publishProblem(input)` from #37. It rechecks role and copies both approved cases in the same SQL statement. New publications go to lab 1. Only the Echo configuration is supported. A missing or mismatched seed fixture rejects publication. Keep the private daemon and exact source allowlist.

In shared app registration, import `leaderboardRouter` from `./routes/leaderboard.js` and mount `app.use("/api/leaderboard", leaderboardRouter(repositories))` after `authenticate(config)` and before the fallback. Use an adapter with `getLeaderboard` or return SERVICE_UNAVAILABLE for disconnected builds. The router also rejects missing user context. In live navigation render `<Leaderboard token={token} onExpired={() => leave(true)} />` from `./Leaderboard` inside the signed-in layout. The page uses GET /api/leaderboard?labId=1 or 2. Missing or malformed lab IDs give 400, an unknown lab gives 404, and a valid empty lab gives an empty entries array.

## Handoff to Mobeen

Call `repositories.listOwnedSubmissions(res.locals.userId)` after authentication. Do not accept an owner selector from the browser. Return `{ submissions }`. Existing `findOwnedSubmission(userId, id)` checks detail ownership. Lists use created_at DESC then id DESC. A pending or failed row omits verdict. Example with illustrative IDs and time follows.

```json
{"id":42,"problemId":1,"title":"Echo","createdAt":"2026-12-29T09:00:00.000Z","language":"c","status":"completed","verdict":"Accepted"}
```

## Handoff to Shujaan

Use the current backend tree when integrating. The pinned Sprint 2 image cannot serve these changes. Keep existing grants and additionally allow the runtime role to SELECT labs and INSERT into problems and test_cases. The demo seed runs as the setup owner only. No runtime user or role updates are needed.

From backend with Node 24, a disposable empty TEST_DATABASE_URL and a fresh DEMO_PASSWORD in the environment, run the following. Keep the same password for reruns.

```sh
npm ci --ignore-scripts
npm --prefix db ci --ignore-scripts
npm test
npm --prefix db test
node --test test/publication/postgres.test.js
node db/demo-labs.mjs
node db/demo-labs.mjs
```

This explicit demo command writes simulated outcomes. Never run it against live accounts. It preserves the original student@example.test and Echo seed. The added accounts are student-a@example.test, student-b@example.test and instructor@example.test. The demo password is shared only for this disposable fixture.

| Account | Lab 1 Echo | Lab 1 practice | Lab 2 Echo | Expected lab 1 | PostgreSQL CI |
| --- | --- | --- | --- | --- | --- |
| Student B | Accepted | Accepted | — | 2 | 2 |
| Student A | Accepted twice | Wrong Answer, Time Limit Exceeded, pending | Accepted | 1 | 1 |
| Instructor | — | Accepted | — | Excluded | Excluded |

Public projection observed in PostgreSQL CI

```json
{"entries":[{"rank":1,"displayName":"Student B","score":2},{"rank":2,"displayName":"Student A","score":1}]}
```

The Lab results workflow runs the real PostgreSQL suites and compares output before and after a container restart without reseeding after restart. The browser job uses intercepted responses and uploads a 390 px phone screenshot. Verify the integrated Compose app, actual login, judge, navigation and screenshot with the release owner separately. [Run 52516106713](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/52516106713) at 5d46618 passed 33 backend tests, nine database tests and one Express student denial test. Migration and seed reruns preserved the fixture. Restarting PostgreSQL 16 and reading without reseeding produced the same two rows. Verdicts in this dataset are simulated and stored in real PostgreSQL.

![390-pixel Chromium viewport with simulated leaderboard data](evidence/sprint-3/lab-phone.png)

## Viva

Counting submissions rewards repeated attempts. Counting distinct accepted problem IDs within each student's lab counts the work solved. Ranking uses score alone so the display order cannot break a tie.

## Final verification on the feature branch

The Lab results workflow now goes beyond the simulated seed. Its test-only Express listener binds to loopback and mounts the exported router alongside the team's API. It runs the current Linux judge on a private Unix socket with the approved C Echo file. The instructor publishes Live Echo verification. While hidden, the exercise must reject listing, detail and submission access without allocating a job. After publication, A solves it twice. The first solve raises A from 1 to 2 and the repeat keeps A at 2. B stays at 2. Only A has a point in lab 2. The workflow restarts PostgreSQL, starts a fresh API process, signs in again and compares the exercise, both history rows and both leaderboards without reseeding or rejudging. The original demo scores above describe the starting state.

Run the workflow on a disposable Linux runner with PostgreSQL 16, Node 24 and the reviewed examples. The exact build, daemon cleanup and restart commands are in [.github/workflows/lab-results.yml](../.github/workflows/lab-results.yml). The snapshot uses the setup database account. The release team still needs to test the runtime grants, central registration and actual browser flow on the shared candidate. The browser test uses intercepted responses for both labs and the 1, 1, 3 tie. See the [OS test guide](../tests/limits_verdict/README.md) for the separate kernel measurements and practice edit.

OpenAI Codex assisted with the code, tests, documentation and CI verification. Independent human review remains with Abdullah.

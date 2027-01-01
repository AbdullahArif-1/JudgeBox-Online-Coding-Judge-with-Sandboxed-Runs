# Sprint 3 integration contract for review

Base `main` / v0.2 at `df251b5024d47e5309d1a0a58e3280a03c01ef12`. See the [Sprint 2 reference](openapi.json) for the deployed demo shape. This document covers the branch changes and proposals. The demo image still builds its backend from pinned Sprint 2 archives. Shujaan needs to use the reviewed current tree for both the app and verification before this can ship.

## Live screens and operations

Paths below are relative to the same origin. Live React currently switches views at `/` in memory. Only the instructor view adds a fragment. The separate default Vite prototype uses sample data and its own router. Proposed views and APIs below are unregistered pending agreement.

| Screen or action | API, input and output | Access and errors | Source, owner and progress |
| --- | --- | --- | --- |
| / sign in | POST /api/auth/login, exact email and password → token, tokenType, expiresIn, user {id,email,role?} | Public, valid email ≤254, nonempty password ≤72 UTF-8 bytes, 400 invalid, 401 credentials, 429 throttle | Users via bcrypt. Shujaan has v0.2 UI. Abdullah projects trusted role when available. Zain to supply roles |
| Sign out → / | Local session reset, no API or body | Either role. Reload also discards the token | Shujaan, v0.2. No server revocation |
| Instructor entry and publish /#/instructor/publish | POST /api/problems, see below | Instructor only, anonymous goes to login, students return to catalogue | Abdullah, tested with fixtures. Requires Zain's role and atomic write |
| / catalogue | GET /api/problems → problems [{id,title}] | Both roles, empty array allowed | PostgreSQL problems. Shujaan v0.2, needs publication filter |
| / workspace detail | GET /api/problems/:id → problem {id,title,description,inputFormat,outputFormat,constraints,exampleInput?,exampleOutput?} | Both, canonical ID, 404 absent or unpublished | Shujaan v0.2, Zain to return only published rows and public example pair |
| / workspace editor | Uses selected detail ID, language and approved local source. No new endpoint | Both, restore source on unsupported edits | Mobeen, existing Monaco C/C++ starter, Sprint 3 work pending |
| Submit and view result in workspace | POST /api/submissions, exact problemId, language (c or cpp), source (1–65536 bytes) → 201 submission | Both, 404 unknown, 422 unsupported, 429 busy, 504 deadline. Never auto-retry | Mobeen v0.2, needs published-only lookup and write |
| / records, history list proposed | GET /api/submissions → submissions [{id,problemId,title,createdAt,language,status,verdict?}] | Both, current owner only, no user selector, empty array allowed | Proposed, Mobeen UI/API and Zain query pending |
| / records, saved detail | GET /api/submissions/:id → submission | Both, canonical ID, 404 for missing or other owner | Mobeen and Zain v0.2 owner lookup by ID, history navigation pending |
| / leaderboard view proposed | GET /api/leaderboard?labId=… → entries [{rank,displayName,score}] | Both, positive lab ID, 400 invalid, 404 unknown lab. Public aliases only | Zain, pending lab model, aggregate, API and screen |

Use UTF-8 JSON. Except for login and health, send the bearer token in Authorization. Keep it in memory only. On protected 401 discard it and sign in again. JWT lifetime is 900 seconds. IDs are integers 1–4294967295 with no leading zeros in paths. Errors have `error.code` and a safe `error.message`. Expect 400 for invalid input, 403 for denied access, 500 for internal errors and 503 for unavailable services.

## Publication

Submit exactly these five fields. The statement is fixed to the approved Echo exercise to prevent a mismatched task. Both examples must be the same nonblank line (1–256 characters, implicit final newline). Title is nonblank, one line, 1–120 characters. Limits count UTF-16 code units. No control characters, malformed Unicode, extra fields, private configuration, role, author or state overrides. Request limit 8 KiB. Publication is immediate. There are no optional write fields or draft operation.

```json
{"title":"Echo lab","configuration":"echo","description":"Echo the input line.","exampleInput":"hello","exampleOutput":"hello"}
```

The endpoint uses the server's sole configuration, `echo`. Neither the display title nor the assigned database ID chooses a judge program. For the request above an example 201 response with Location `/api/problems/42` is `{"problem":{"id":42,"title":"Echo lab"}}`. Open the returned ID through the existing detail view. The same student POST returns 403 `{"error":{"code":"FORBIDDEN","message":"Access denied."}}` before parsing or writing. These are contract examples, pending database evidence. A confirmed publication conflict returns 409. If a connection fails, check the catalogue before retrying.

## Handoffs

- **Zain** — Please extend both user lookups with a trusted role. Implement `publishProblem(input)` from the repository types. Within one transaction recheck the instructor, generate a unique slug, store the public text, examples, instructor ID and published state, and attach both verified Echo cases before commit. Return only the committed ID and title. Raise FORBIDDEN for revoked permission and PUBLICATION_CONFLICT only for a real conflict. Filter list, detail, judge lookup and submission insertion by published state. Preserve the existing Echo seed. Provide disposable accounts and confirm how lab membership is assigned. Can we award one point per distinct accepted problem per student in the chosen lab, ignore repeat accepts and share equal ranks? Please confirm whether ranks after ties skip positions. Scoring remains proposed.
- **Mobeen** — Please keep the selected problem ID through editor, POST and saved record. Only exact approved Echo sources work. The private JBOX v1 Unix socket carries submission ID as job ID, mapped fixture and server input. The Linux registry supports C fixture 1 and C++ fixture 2 with one fixed expected line. A new task needs a reviewed registry entry, expected data, source allowlist and database mapping. Reject unpublished IDs before allocation. History needs owner-only reads. Review stdout and diagnostics before any private cases are added. Echo output itself reproduces the input, so the current demo case cannot be considered confidential.
- **Shujaan** — Please retain the live entry, bearer login, in-memory logout and protected 401 reset. Preserve the instructor fragment and open published IDs with the existing workspace. Keep catalogue, records and future leaderboard navigation coordinated with Abdullah. Update Compose, grants and CI to exercise this checkout's backend, tests and migration. Verify the full journey once dependencies land.

A submission has id, problemId, language and status. Completed adds verdict, stdout, stderr and both truncation flags. Failed adds errorCode. Pending has no verdict. Stored results use the same ID as the job. No resource metrics or reliable memory-limit verdict are exposed by this API. A changed program can be rejected before judging, so it cannot demonstrate a real wrong answer.

## Verification

The [desktop](evidence/sprint-3/publish-1366.png) and [phone](evidence/sprint-3/publish-390.png) captures show the real live form in Chrome with a test-only login response.

For the student denial check, build the backend and set TEST_DATABASE_URL to an isolated disposable PostgreSQL database as described in [database testing](database.md). From backend run `node --test test/publication/postgres.test.js`. It creates its own schema, migrates and seeds it, logs in over loopback, checks the POST response and compares problem and test case counts before removing its schema. The existing seed is a role-less account and must be denied. Repeat with explicit student and instructor accounts once available.

Run `npm ci` in backend, backend/db and frontend. Run `npm test` and `npm run typecheck` in backend. In frontend run `npm run lint`, `npm run build`, `npm run build:live` and `npm test` with Chrome or the configured Playwright Chromium. Publication specs exercise HTTP with injected repositories and the live UI with intercepted API responses. Neither proves PostgreSQL publication. Run `make test` and `make memcheck` on Linux. See [database tests](database.md) and [real daemon tests](../backend/test/judge/README.md).

Pending integrated checks include transaction rollback, denied requests leaving row counts unchanged, persisted examples after restart, invisible drafts on reads and submissions, actual ID-to-verdict correlation, two students' history isolation and agreed lab scoring. Full Docker startup, hosted qualification of the current backend, independent review and release work remain open.

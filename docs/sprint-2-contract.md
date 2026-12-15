# JudgeBox Sprint 2 contract

**Proposed for Zain's review.** Abdullah owns the Express app, authentication, problem routes and final wiring. Zain owns PostgreSQL, Mobeen owns submissions and daemon communication, and Shujaan owns the browser, OpenAPI or Postman, Compose, CI and E2E. Freeze the contract after Zain reviews it.

## Running the foundation

Use Node 22.12+ and npm in `backend/`. Run `npm ci`, `npm run typecheck` and `npm test`. Copy `.env.example` to `.env` and generate a private key using the example's command. Run `npm run build` then `npm start`. The listener binds to 127.0.0.1 on PORT (default 3000). Invalid configuration and bind failures exit nonzero. Health measures HTTP liveness. Operations needing disconnected adapters return 503. The executable has no fixture account. Tests inject repository fixtures and generate credentials at runtime.

## REST interface

Use UTF-8 JSON. All endpoints except health and login require `Authorization: Bearer <token>`. IDs are positive JSON integers up to 4294967295. Path IDs are canonical unsigned decimal. Only the POST operations accept a body.

| Method and path | Request | Success |
| --- | --- | --- |
| GET /api/health | Public | 200 `{"status":"ok"}` |
| POST /api/auth/login | Public, exactly `{"email":"student@example.test","password":"<password>"}` | 200 `{"token":"<jwt>","tokenType":"Bearer","expiresIn":900,"user":{"id":7,"email":"student@example.test"}}` |
| GET /api/problems | Bearer | 200 `{"problems":[{"id":1,"title":"Echo"}]}`; empty list allowed |
| GET /api/problems/:id | Bearer | 200 `{"problem":{"id":1,"title":"Echo","description":"Echo one line.","inputFormat":"Text","outputFormat":"Text","constraints":"One line"}}` |
| POST /api/submissions | Bearer, exactly `{"problemId":1,"language":"c","source":"<exact reviewed source>"}` | 201 `{"submission":<completed stored record>}` after finalization |
| GET /api/submissions/:id | Bearer, owner only | 200 `{"submission":<pending, completed or failed stored record>}` |

A submission contains id, problemId, language and status. Pending records contain just these fields. Completed records add verdict, stdout, stderr, stdoutTruncated and stderrTruncated. Decode bounded wire bytes as UTF-8 display text with replacement for invalid sequences. Preserve newlines and truncation flags. Sanitize compiler diagnostics before returning them to the browser: replace internal workspace paths with the public fixture filename. Keep raw infrastructure errors private. Failed records add errorCode. Both endpoints use the same stored representation.

Errors use `{"error":{"code":"NOT_FOUND","message":"Resource not found."}}`. Clients branch on code and status.

| Status | Codes and conditions |
| --- | --- |
| 400 | INVALID_INPUT for malformed JSON, schema, media type, oversized body or invalid ID |
| 401 | INVALID_CREDENTIALS for wrong password or unknown user. UNAUTHENTICATED for missing, invalid or expired token |
| 403 | FORBIDDEN when existence can be disclosed |
| 404 | NOT_FOUND for absent problem/endpoint and missing or foreign submission |
| 422 | UNSUPPORTED_FIXTURE for a problem, language or source outside the approved demo |
| 429 | RATE_LIMITED for login, CAPACITY_REACHED for an explicit full queue |
| 500 | INTERNAL_ERROR for unexpected errors or invalid internal data |
| 503 | SERVICE_UNAVAILABLE for unavailable dependencies or ambiguous/broken daemon responses |
| 504 | EXECUTION_TIMEOUT when the bridge deadline expires |

Login trims and lowercases email and compares the password verbatim using bcryptjs. Seed via an operator-supplied password hashed at cost 12. Reject empty passwords and values above 72 UTF-8 bytes. The JSON login limit is 4096 bytes. Ten attempts per peer per minute are allowed in this single-process demo. Forwarding headers do not select the peer. HS256 tokens use issuer judgebox-api, audience judgebox-demo, the decimal user ID as subject, issued-at and 15-minute expiry. AUTH_SECRET_HEX is 32 random bytes encoded as hex. Only the login response returns a token.

## Repository and router interfaces

[TypeScript declarations](../backend/src/contracts/repositories.ts) define the inputs and result types. Final integration calls `createApp(config, readRepositories, submissionRouter)`. The router registers relative POST / and GET /:id. The app authenticates the mount, sets `res.locals.userId` and parses submission JSON up to 512 KiB. Mobeen validates decoded source and schema. Each repository method returns a Promise. Missing single records return null. Unavailable adapters throw `new ApiError("SERVICE_UNAVAILABLE")`; other unexpected errors map to a generic 500.

| Method | Guarantee |
| --- | --- |
| findUserByEmail(normalizedEmail) | Internal login read returns id, email and passwordHash. |
| findUserById(id) | Public user projection contains id and email. |
| listProblems(), getPublicProblem(id) | Public summaries and detail. Exclude private cases from queries. Express also projects fields before serialization. |
| getJudgeProblem(problemId,language) | Return the private fixture ID, approved source SHA-256 and bounded stdin for the single supported seeded problem. |
| createSubmission({userId,problemId,language,sourceSha256}) | Insert and commit a pending row before dispatch. Allocate a unique, non-recycled uint32-compatible ID. Fail safely on exhaustion. |
| finishSubmission(id,outcome) | Finalize pending once atomically. An identical persistence retry may return the saved record. Reject conflicting finalization. |
| findOwnedSubmission(userId,id) | Query by both keys. Return null for unknown and foreign rows. |

## Private execution

### Seed and browser handoff for review

The proposed seeded exercise is Echo. Use its database-generated problem ID throughout the API. Obtain that ID from the catalogue. The private success-case stdin is the nine bytes `4a 75 64 67 65 42 6f 78 0a`. Zain seeds the mappings below, Mobeen validates submitted source against them, and Shujaan can load the same source text into Monaco. Source includes the final LF. Verify both blobs against the reviewed v0.1 revision before enabling the demo. A digest mismatch disables the affected mapping until the team reconciles the fixture revision.

| Language | v1 fixture ID | Candidate v0.1 source | SHA-256 of Git blob contents |
| --- | --- | --- | --- |
| c | 1 | [examples/echo.c](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/4542f90413de7ee75164239b448a904825b3d3e3/examples/echo.c) | `2f5c4d9f6487f4caeca18b0126b2f0fc8f62beb20b8101247aebe85d5a80cf80` |
| cpp | 2 | [examples/echo.cpp](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/4542f90413de7ee75164239b448a904825b3d3e3/examples/echo.cpp) | `ebf042e9cedff4bcfb50320aaa3a9a3ebac33c91304f6c218ffa461a4004e1f6` |

### Dispatch and recovery

Only a private local demo is supported. The API and daemon must use the same reviewed fixture revision. Validate the exact UTF-8 bytes of source (maximum 65536) against the registered digest for the seeded problem. Match c to fixture 1 and cpp to fixture 2. Use private server-provided stdin (at most 32768 bytes). The daemon owns its source paths, expected bytes and limits. Reject extra browser fields including owner, job ID, stdin, expected output and limits. Never execute browser-supplied files.

Use the committed submission ID unchanged as the AF_UNIX job ID. Send JBOX/v1/kind 1, uint16 fixture ID, uint32 job ID, uint32 input length in network order, then input. Check magic, version, kind 2, verdict, reserved flags, matching job ID and each stream length (at most 4096). Handle partial reads/writes, EOF and deadlines. V1 carries no execution timing or memory metrics. [Candidate v1 protocol](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/4542f90413de7ee75164239b448a904825b3d3e3/docs/interfaces.md)

Wire verdicts 0 through 7 are Accepted, Wrong Answer, Compilation Error, Runtime Error, Time Limit Exceeded, reserved Memory Limit Exceeded, Output Limit Exceeded and Internal Error. Reject value 5 as unsupported by the demonstrated policy. A genuine program time limit is a completed verdict (201). A bridge read deadline is a failed attempt (504). Persist failure on explicit queue saturation (429), duplicate ID or malformed replies (503), daemon outage (503) and infrastructure errors (5xx). The v1 Internal Error with the explicit queue-full reason is an admission failure. Never turn an infrastructure response into a successful grade. Include the owner-readable record URL as Location on failed POST when the ID exists. If final persistence fails, the original pending record survives. Reconcile abandoned pending attempts to failed after confirming their handler has stopped. Never replay execution automatically.

The v1 CLI allows 60 seconds for the result. Use that as the proposed bridge response deadline, independent of the daemon's 500 ms program wall limit. Decode admission failures only after validating the entire frame and matching the job ID. With wire verdict 7, the exact bounded stderr `queue full\n` maps to CAPACITY_REACHED/429. An unrecognized internal-error reason, `duplicate job ID\n` or `worker unavailable\n` maps to SERVICE_UNAVAILABLE/503 with a failed record. Ordinary graded-program stderr cannot select an HTTP status. A failed response exposes only the shared error envelope and, for an allocated ID, the owner-readable Location header.

## Frontend and acceptance

Use a same-origin local /api proxy, hold the bearer token in memory and clear it on 401. Render streams as text. Fetch the authenticated catalogue and detail, send an approved fixture, show the real result, then fetch the saved record. Verify owner isolation with a second account and persistence after API restart. Exercise a real program time limit, a bridge deadline and an unavailable daemon independently. Shujaan documents these shapes in OpenAPI or Postman. Subsequent contract changes require coordination.

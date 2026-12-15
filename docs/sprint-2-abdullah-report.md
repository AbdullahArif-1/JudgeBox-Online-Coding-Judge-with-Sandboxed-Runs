# Abdullah's individual Sprint 2 technical report

**University of Management and Technology, Lahore | Operating Systems Lab (CC323L)**
Abdullah, F2024266228, project leader and backend foundation developer. Evidence recorded 13 December 2026 (Asia/Karachi). Target release v0.2.

## Delivery and review

The authenticated Express foundation is implemented, tested and published for Zain's formal review. The proposed API and repository contract is open for changes. The sprint is awaiting a reviewed Sprint 1 baseline, three teammate deliverables and real-stack verification. GitHub confirmed AbdullahArif-1 has ADMIN permission and attributed the implementation commit to that account through its numeric noreply address. Commits used an explicit per-command author identity.

| Evidence | Record |
| --- | --- |
| Isolated feature branch from main da8d61e | [feat/24-api-foundation](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/feat/24-api-foundation) |
| Shared contract and typed interfaces | [bc3fc41](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/bc3fc415da0c92c113893e88184035206cd27a95) |
| Express implementation and tests | [c6258e7](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/c6258e7d8378fe0bacb6681e3799b116936d82e9) |
| Foundation PR | [#32](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/32), open against main. GitHub lists zainulabidin60830-max as requested reviewer; zero reviews and zero hosted checks at inspection. |
| Sprint management | [Existing project board](https://github.com/users/AbdullahArif-1/projects/2) |

The active Sprint 1 checkout had an untracked frontend directory. The separate worktree based on main contains only Sprint 2 additions. Sprint 1 PRs [#15](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/15), [#16](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/16) and [#23](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/23) remain open and had no submitted reviews at inspection. Main contains only the initial README. No v0.1 tag or release exists. PR #15's main integration check failed because the candidate tree lacked required module sources. The engine and browser PRs have successful checks on their own branches. [Failed Linux job](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48106912515/job/147621035346)

## Issues, ownership and planning

These are the verified board statuses. No Sprint 2 issue has reached Done.

| Issue | Responsible member | Work and status |
| --- | --- | --- |
| [#24](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/24) | Abdullah | Foundation, configuration and proposed shared contract. In Review. |
| [#25](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/25) | Abdullah | Authentication, validation and JSON errors. In Review. |
| [#26](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/26) | Abdullah | Protected problem list/detail and data projection. In Review. |
| [#27](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/27) | Zain | Migrations, repeatable seed and repositories. Backlog. |
| [#28](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/28) | Mobeen | Submission persistence, ownership and private daemon bridge. Backlog. |
| [#29](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/29) | Shujaan | Live UI, API docs, Compose, CI and E2E. Backlog. GitHub account remains unassigned pending verification. |
| [#30](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/30) | Abdullah | Dependency-ordered integration. Backlog. |
| [#31](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/31) | Abdullah | D3 evidence and release checks. In Progress. |

The board records the work split and dependencies. No evidence was available for a Sprint 2 planning meeting, stand-up, actual sprint review, retrospective or current Scrum Master. Preserve the team's rotation and record the retrospective within one day of the actual review when its date and participants are known. There was no open Sprint 2 teammate PR to review. Zain's and Mobeen's merged Sprint 1 PRs target the Sprint 1 foundation.

## Implementation and file inventory

| New files | Responsibility and behavior |
| --- | --- |
| backend/package.json, backend/package-lock.json, backend/tsconfig.json | Node 22.12+ package, locked dependencies and strict TypeScript build |
| backend/.env.example, backend/.gitignore | Operator configuration template and exclusions for credentials/build output |
| backend/src/server.ts, backend/src/config/index.ts | Validated startup, loopback HTTP listener, bounded header/request deadlines, clean bind failure |
| backend/src/app.ts | Liveness, authentication order, injectable repositories and optional submission router |
| backend/src/auth/index.ts | Normalized email, bcrypt comparison, unknown-user dummy hash, byte limit, login throttling, short-lived HS256 bearer verification |
| backend/src/routes/problems.ts | Authenticated list and detail, canonical ID validation and explicit public-field selection |
| backend/src/middleware/input.ts, backend/src/middleware/errors.ts | Bounded JSON, input validation and safe error envelopes |
| backend/src/contracts/repositories.ts | Safe user/problem reads, private fixture mapping, submission creation, finalization and owner lookup |
| backend/test/api.test.js, backend/test/startup.test.js | HTTP fixture tests, configuration unit test and executable startup tests |
| docs/sprint-2-contract.md, docs/sprint-2-abdullah-report.md | Shared contract, ownership, safety restrictions, D3 evidence and handoff |

The live foundation serves public health, login and protected problem reads when repositories are injected. The standalone executable exposes liveness and returns 503 when an adapter is unavailable. Login derives identity from a verified token on subsequent requests. It limits attempts per peer and returns the same error for an absent user and a wrong password. Responses project public fields. Fixtures deliberately include private columns to test that boundary. Password, hash and authentication decisions follow the [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) and [password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).

The planned demo sends an approved fixture selection over private AF_UNIX to the unchanged C/Linux daemon. PostgreSQL must first reserve the submission ID and then persist the correlated outcome. The contract specifies exact fixtures, server-owned limits, owner-filtered reads, bounded streams and failure recovery. It excludes automatic replay of ambiguous jobs. [Shared contract](sprint-2-contract.md)

## Verification

| Scope | Result | Command or observation |
| --- | --- | --- |
| Locked installation and build | PASS | Windows, Node 24.21.0. `npm ci --ignore-scripts --no-fund` installed 83 packages. `npm run typecheck` and `npm run build` exited 0. |
| Config unit test | PASS | Valid defaults; missing, malformed and short secret; invalid port range or syntax. |
| Executable startup | PASS | Spawned the production entry point, fetched live loopback health, verified safe exit on conflicting port and on invalid configuration. |
| Fixture-based API tests | PASS | `npm test` rebuilt the backend and passed 14/14 across both files (11 HTTP, one config unit, two child-process startup). Successful fixture login, absent account, wrong password, invalid email, malformed or oversized JSON, 72-byte password limit and rate limiting covered. |
| Protected reads and errors | PASS | Missing, malformed, expired, cross-audience and wrongly signed tokens rejected. Public list/detail, bad IDs, 404, safe 500/503, no private fields, and verified principal at the router mount covered in the HTTP suite. |
| Formatting, lint and Git | PASS | Existing frontend Prettier checked src, test and manifests. Existing ESLint with the frontend config passed for backend src and test. `git diff --check` and staged whitespace checks passed. |
| Dependency and credential checks | PASS | `npm audit --audit-level=low` returned zero known vulnerabilities. Verified registry URLs and SHA-512 entries for 83 packages. Targeted private-key, GitHub-token, DB-credential and signing-secret pattern scan found zero matches. |
| Real Linux core and daemon regression | PASS on candidate | Clean archive of [4542f90](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/4542f90413de7ee75164239b448a904825b3d3e3), unprivileged WSL Ubuntu uid 65534. `make clean`, `make`, `make test` exited 0. Real socket, compiler, process, limits, worker, protocol and cleanup suites ran. |
| Real PostgreSQL | BLOCKED | #27 has no implementation PR. Seeded login, migrations, repeatable seed, foreign keys, owner lookup, failure finalization and restart persistence need PostgreSQL evidence. |
| Real API-to-daemon and browser E2E | BLOCKED | #28 and #29 are pending. The isolated daemon run used the C client. The HTTP tests used fixture repositories. |
| Compose, hosted CI and release on main | BLOCKED | The foundation PR has no hosted check result. Sprint 2 Compose/CI and reviewed integrated main are pending. |
| Sprint 1 main-candidate CI | FAIL | The required complete-module check in the linked #15 Linux job exited 1. |

Selected output from the candidate regression:

```text
PASS verdict table: 80 synthetic cases; all 7 supported verdicts
PASS compiler/runner integration suite: 16 groups
Job 41 | Accepted
Job 50 | Time Limit Exceeded
PASS worker killed during real GCC compilation: job ID, child reaping and scratch cleanup
PASS real socket, process, compiler, policy and verdict pipeline
```

## D3 acceptance matrix

| Rubric | Requirement | Status | Evidence or dependency |
| --- | --- | --- | --- |
| API (4) | Authenticated login and protected access | PASS with fixtures | Issued tokens verified by HTTP tests. Real seeded account awaits #27. |
| API (4) | Input validation and safe consistent errors | PASS for owned endpoints | Negative cases cover body, email, ID, credential, token and repository errors. |
| API (4) | Health, login and problem HTTP codes | PASS with fixtures | 200, 400, 401, 404, 429, 500 and 503 exercised. |
| API (4) | Submission status codes and owner isolation | BLOCKED | Real 201, 422, capacity handling, 504 and cross-user 404 depend on #27 and #28. |
| Database (3) | Related tables, constraints and clean migrations | BLOCKED | #27 |
| Database (3) | Repeatable seed with user and supported problem | BLOCKED | #27 |
| Database (3) | Durable success/failure records after restart | BLOCKED | #27 and #28 |
| Backend-to-core (5) | Browser login, problem, approved fixture and real verdict | BLOCKED | #27, #28 and #29 |
| Backend-to-core (5) | Correlation, private socket, persistence and returned owner record | BLOCKED | C client/daemon regression passed. Express-to-PostgreSQL workflow pending. |
| Backend-to-core (5) | Real timeout and service failures persisted and surfaced | BLOCKED | Daemon timeout observed. Bridge deadline, API failure mapping and durable finalization await integration. |
| API documentation (3) | Runnable OpenAPI or Postman for all six endpoints | BLOCKED | Shujaan's #29 deliverable is pending. |

## Integration and release decision

Request genuine review by Zain of the foundation and contract. Resolve the Sprint 1 dependency chain and its failing main integration check. After approved Sprint 1 main and v0.1, verify the foundation against that base. Review and integrate #27, #28 and #29 in dependency order. Run real ownership, failure, persistence, Compose and browser checks on merged main before releasing v0.2. No Sprint 2 merge or release has occurred.

Abdullah requested Codex assistance for repository inspection, planning records, authored backend files, tests, implementation verification, PR publication and this report. GitHub attribution records the account used. Independent human review is pending.

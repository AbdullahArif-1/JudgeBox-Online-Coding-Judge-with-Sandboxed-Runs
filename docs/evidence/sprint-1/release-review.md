# JudgeBox Sprint 1 release review

**Operating Systems Lab (CC323L) · University of Management and Technology, Lahore · 9 December 2026**

**Release decision — BLOCKED.** The integrated backend and browser candidates passed their respective functional suites. The public repository's live main branch contains only the initial README at `da8d61ebc1fe3fca4d90fd1681ca9d1685d5f9f1`. No v0.1 release exists. Final main verification and LMS release evidence depend on genuine review and integration. [Repository](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs) · [Main commit](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/da8d61ebc1fe3fca4d90fd1681ca9d1685d5f9f1) · [Releases](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/releases) · [Project board](https://github.com/users/AbdullahArif-1/projects/2/views/2)

## Contributions, dependencies and technical review

| PR | Contributor and review finding | GitHub disposition |
| --- | --- | --- |
| [#15 foundation](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/15) | Abdullah defined the C public contract, units, ownership, versioned framing, workflow and issue criteria. The header built with all owner modules. | Open against main. The current foundation head `f3e7d16` lacks the engine. Its main-targeted check correctly failed. |
| [#16 engine](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/16) | Abdullah implemented compiler invocation, bounded concurrent stream handling, launch-error reporting, deadlines and wait4 accounting. Controlled C/C++ fixtures expose binary I/O, failed exec, signal exits, truncated streams and reaping. | Open against foundation. A merge commit incorporated the foundation changes, resolving Makefile, README and testing-guide conflicts. Original owner commits remain in its ancestry. |
| [#20 policy](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/20) | Zain, second-in-command, implemented setrlimit, monotonic deadlines and verdict precedence. Tests exercised CPU limits, allocation failure, byte-exact comparison and 80 synthetic verdict cases. The classifier requires reliable evidence before attributing a memory-limit verdict. | Already merged into foundation at [f3e7d16](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/f3e7d16fd758f0340c4feac4b8bf8b52426db81a). No submitted PR approval appeared in the GitHub record. |
| [#21 pool](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/21) | Mobeen implemented the by-value bounded FIFO, fixed worker pool, framed IPC, readiness collection, shutdown and worker-group cleanup. Capacity, concurrent IDs, broken sends, worker loss and cleanup were exercised. Abdullah's later integration fix removes redundant endpoint closure. | Already merged into foundation at [662ca96](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/662ca96130c500da75b8460f66d4b9a51878136a). No submitted PR approval appeared. |
| [#22 sockets and integration](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/22) | Shujaan was assigned the socket, CLI, build and integration work. He was unavailable. Abdullah completed it under his own account with disclosed AI assistance. Review covered request limits, response IDs, duplicate rejection, shutdown and real execution. | Already merged into foundation at [8693a3b](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/8693a3b84a796ec59d5806eaead5a58675a28548). No submitted PR approval appeared. |
| [#23 browser prototype](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/23) | Abdullah's local React/TypeScript prototype includes a catalogue, Monaco workspace, simulated results and instructor views. The simulator looks up a registered example and returns the selected sample outcome. | Separate PR against foundation. Zain was requested. [Frontend commit](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/7d4aa17f1ec95736704e61be1a7975a0dcfff72d) |

**Merge sequence.** The recorded order was #22, #21, #20 into foundation. The remaining owner PRs #16 and #23 both target that branch and can land individually after genuine approval and passing checks. Recheck the second PR against the updated base. Then review and merge #15 into main, retaining merge history. Zain's review requests are active on #16, #23 and #15. Abdullah should record his own technical assessment of Zain's and Mobeen's already-merged changes on the aggregate review. Retrospective review must carry its actual date. The course or team must resolve any requirement for approvals before those historical merges.

## Defects and limitations

- **Worker death during compilation — implementation defect.** A killed worker could lose the only cleanup path for compiler output. The daemon now owns the private build directory, sets GCC's TMPDIR there, reaps adopted helpers and removes owned files. The regression blocks a real GCC preprocessor on a test header, observes a helper and scratch space, kills the worker, verifies the error response for job 82 and checks that the helper and runtime directory disappear.
- **Valgrind close_range — redundant implementation operation and tool-specific diagnostic.** A worker explicitly closed an endpoint and then covered it with a valid Linux range close. The worker now closes it once, through the range. FD tracking is enabled alongside heap checking. On Valgrind 3.22 the checker recognizes an extra inherited descriptor only when its path matches the actual instrumentation log. All other additional descriptors fail the check.
- **Monaco alert and registration selector — browser test targeting.** The local tree already contained the relevant corrections on resumption. The test selects the missing-fixture alert by its content and compares the complete message. Registration uses the exact Demo password label, verifies the visibility toggle and checks storage for the submitted password. The prior failing frontend revision was untracked, so the historical diff cannot establish a more precise root cause.
- **Clean Docker startup — build integration defect.** A fresh checkout had no build directory. Docker could not create the tmpfs mount underneath a read-only source mount. Compose now mounts the Makefile and source directories individually. An empty checkout builds and runs under UID 1000 with networking disabled.
- **Dependency audit — FAIL.** npm reported one high and one moderate dependency finding through Monaco and DOMPurify. The suggested Monaco 0.58.0 also reported the findings and bundles its own sanitizer. The verified lockfile was retained. The browser implementation uses local sample data. Treat a production deployment or introduction of untrusted content as a separate security review.
- **Scope.** Only registered local C/C++ fixtures without descendants are supported for execution. Address-space limits are enforced, but the available wait status cannot reliably prove memory exhaustion. The website's verdicts, timings, process IDs and worker activity are sample data.

## Test and demonstration evidence

Backend results below came from fresh Git clones of [afb43ca](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/afb43ca63cd9f8aa710011187b16bd40678c7bdd). The native and Docker transcripts start with the exact commit. Frontend results use [7d4aa17](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/7d4aa17f1ec95736704e61be1a7975a0dcfff72d).

| Subject | Result | Observation |
| --- | --- | --- |
| Linux compilation and public contract | PASS | Clean C17 build with warnings as errors, both clients and engine demos. Native ran as UID 65534. |
| Compiler and runner | PASS | C and C++ accepted/rejected sources, exact binary streams, exit/signal statuses, diagnostics, deadlines, direct-child and FD baselines. |
| Resource limits and verdicts | PASS | 74 policy/deadline checks, 80 synthetic cases, six real-resource groups and 16 compiler/runner integration groups. |
| Queue and workers | PASS | Two simultaneous workers, four queued jobs, six distinct response IDs, overflow and duplicate rejection, FIFO wraparound, stopped-worker and survivor checks. |
| Unix socket and end-to-end demo | PASS | Independent byte-level peer and real CLI. Accepted, Wrong Answer, Compilation Error, Runtime Error, Time Limit Exceeded, Output Limit and Internal Error exercised across the suites. |
| Process, scratch and descriptors | PASS | Native steady state was 10 daemon FDs and four per worker before and after jobs. Forced compilation interruption reaped GCC and its helper, removed the private directory and accounted for the job. |
| Valgrind native and Docker | PASS | Zero Memcheck errors in checked logs. Daemon heap freed. Forked workers retained inherited reachable allocations with zero lost bytes. Instrumentation logs and native procfs baselines were checked independently. |
| Docker and terminal rehearsal | PASS | Clean Ubuntu 24.04 image build, UID 1000 runtime, all owner suites, real demo and Memcheck. Existing image layers were reused during build. |
| Frontend | PASS | Local Chrome and hosted Chromium each passed all eight tests. Responsive screenshot tests cover 11 routes, two themes and three sizes. The suite also exercises editing, simulated judging, registration, instructor tools and axe checks. TypeScript/Vite and lint passed. |
| Hosted candidate CI | PASS | GitHub recorded success for both PR and push events on the source-tested backend and frontend commits. [Backend push](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48179450989) · [Backend PR](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48179460306) · [Frontend push](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48178736223) · [Frontend PR](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48178773968) |
| Foundation main-targeted CI | FAIL | The candidate for #15 is missing compiler.c and runner.c. The main-targeted check stopped at its module gate. [Failed job](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48106912515) |
| Final integrated main and v0.1 | BLOCKED / NOT TESTED | Main has no Makefile, frontend or CI workflow. Final native, Docker, Valgrind, demo, frontend and hosted verification must use the eventual merged SHA. No tag or release link is available. |

Under instrumentation, the harness skips the timing-sensitive queue-concurrency and forced-worker scenarios. Both ran successfully in the ordinary native and container suites. Memory Limit Exceeded is outside the reliably supported verdicts. No claim is made about it from exit signals or RSS alone.

[Native build, tests, demo and Valgrind](candidate-native.txt) · [Docker build, tests, demo and Valgrind](candidate-docker.txt) · [Browser workflow excerpt](candidate-website.txt) · [Backend Actions](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48179460306) · [Frontend Actions](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48178773968)

## Reproduction

From a Linux clone of the engine candidate, run the following as an ordinary user. The demo prints the daemon process tree and real client verdicts.

```bash
git switch --detach afb43ca63cd9f8aa710011187b16bd40678c7bdd
make clean && make && make test && make demo && make memcheck
docker compose build core-dev
docker compose run --rm -T core-dev bash -ec 'make clean && make test && make demo && make memcheck'
```

From a separate clone of the frontend candidate with Node.js 22.12 or newer, start the local site as follows.

```bash
git switch --detach 7d4aa17f1ec95736704e61be1a7975a0dcfff72d
cd frontend
npm ci
npm run dev -- --port 5173 --strictPort
```

Open http://127.0.0.1:5173. Stop Vite before running `npm run build && npm run lint && npm test` with Google Chrome installed. For hosted-style Chromium, use `npx playwright install --with-deps chromium` and `JUDGEBOX_BROWSER=chromium npm test`.

## Board, rubric and LMS checklist

All 17 milestone issues have verified assignees, proposed story points and acceptance criteria. The total is 61 points. Issues #13 and #17–19 moved to In Review. The resulting board has 16 In Review and #14 In Progress. No issue moved to Done. The board requires reviewed acceptance and merged verification. [Issue-by-issue board evidence](project.md) · [Milestone](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/milestone/1)

| Rubric area | Assessment |
| --- | --- |
| OS concepts, correctness, concurrency and demonstration | PASS on the backend candidate. The transcripts show fork/exec, bounded IPC, wait4, resource limits, concurrency, failures and cleanup. |
| Reproducibility and verification | PASS on the separate backend and frontend candidates. Approval of the candidates is pending. Final-main checks are BLOCKED. |
| Project planning and contributions | Board fields and three substantive implementers verified. Shujaan's assignment was covered by Abdullah. A four-independent-contributor requirement, if applicable, remains unmet. |
| Course-specific requirements | BLOCKED on the official handbook and instructor confirmation. Issue #11 originally mentions TCP loopback. The delivered AF_UNIX implementation passes the requested framing tests. Confirm the permitted transport against the rubric. |
| Access and Agile process | The repository is public, personally owned, and the Projects board is private. The collaborator list contains the three active GitHub accounts. Instructor access, required organization, actual stand-up entries, Scrum Master assignments, estimate agreement, retrospective and peer evaluations require genuine evidence. |
| Release and submission | BLOCKED on genuine reviews, integrated main, main-specific CI and tests, and publication of v0.1. Add the verified main SHA, release link and final-main logs to the submission once available. |

Use the architecture figure, fresh transcripts, hosted run links, board snapshot, PR records, screenshots, [project proposal](../../proposal.md) and [AI disclosure](../../ai-usage.md) in the university submission. Attach the official rubric, instructor-access confirmation and genuine team records when supplied. The proposal summary establishes project scope. Original submission and instructor sign-off require separate records.

![Linux terminal architecture](architecture.png)

![Desktop Monaco workspace with simulated results](website-workspace.png)

![Mobile problem catalogue](website-mobile.png)

# Sprint 1 evidence for the LMS report

**JudgeBox, P2 · CC323L · University of Management and Technology, Lahore**
Prepared 8 December 2026 for Abdullah and instructor Haroon Waheed. The records concern a feature candidate assembled from four working branches. Main was at `da8d61e` when the modules were tested.

## Authorship, history and review

| Member | Assigned and observed work | Source |
| --- | --- | --- |
| Abdullah, F2024266228 | Owner and lead. Authored foundation `0b22239`, engine `f81ff66`, verification `c51cd30`. Took responsibility for the socket delivery using his own authenticated account. | [Foundation PR 15](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/15) · [engine PR 16](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/16) |
| M Zain ul Abidin Suharwardi, F2024266933 | Second-in-command. Authored resource limits, deadline, verdict and owner tests at `34ec089`. | [Policy PR 20](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/20) |
| Mobeen Ahsan, F2024266481 | Authored by-value FIFO `500cd44` and worker pool `8d555ca`. GitHub account Mobeen006 opened the stacked PR. | [Queue and worker PR 21](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/21) |
| Shujaan Ali Shahid, F2024266628 | Originally assigned transport, terminal, build and integration. Unavailable. The feature work is Abdullah's AI-assisted delivery. No individual Shujaan implementation was observed. | [Issues 11–13 in the Sprint 1 milestone](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/milestone/1) |

Owner branch heads were verified through Git and GitHub. PRs 15, 16, 20 and 21 were open, with no submitted reviews. The corresponding Ubuntu Actions runs reported success. Only the suites run by the individual workflows are covered by those historical results. The cross-branch run added here executes all owner runners explicitly. [Foundation CI](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/47823691257) · [Engine CI](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/47824509580) · [Policy CI](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/47986067275) · [Pool CI](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/47987712303)

## What the recordings establish

| Artifact | Evidence |
| --- | --- |
| [Linux transcript](linux.txt) | Clean GCC build, owner suites, independent protocol checks, successful terminal requests, real rejection and timeout, FIFO pressure, job IDs, FD baselines, simultaneous child PIDs, cleanup and timed demo. |
| [Container transcript](docker.txt) | Docker Compose core-dev running as uid/gid 1000. GCC/G++, real Linux tests and Valgrind inside Ubuntu 24.04. |
| [Valgrind transcript](memcheck.txt) | Heap analysis in the daemon and both workers, plus each terminal-client protocol process. Parent heap released. Workers inherit reachable FIFO/pool allocations at fork and release their address spaces on exit. |
| [Earlier diagnostic](valgrind-fd-diagnostic.txt) | Valgrind 3.26 descriptor tracking reported a closed endpoint inside the worker's Linux close_range call. Linux permits closing a range containing holes. The report recorded zero lost bytes and three inherited descriptors at exit. Heap checking and native procfs descriptor baselines were subsequently run separately. The client's Valgrind check still tracks FDs. |
| [Website screenshot](website-catalogue.png) | Desktop catalogue from the actual local Playwright run. The website built and started. Six of eight browser tests passed. Monaco's alert query matched two elements and registration timed out locating “Demo password”. |
| [Architecture](../../architecture.md) and [demo](../../sprint-demo.md) | Process boundaries, protocol, native and Docker commands and presentation sequence. |

The end-to-end suite produced Accepted, Wrong Answer, Compilation Error, Time Limit Exceeded, Runtime Error, Output Limit Exceeded and Internal Error using actual processes. Policy tests independently proved address-space enforcement through a bounded allocation that returned ENOMEM. The shared result type lacks decisive evidence for a Memory Limit Exceeded verdict. The client protocol carries no submission source, caller-chosen limit values or timing fields. Registered sources and policy live on the daemon. A killed worker causes a bounded service failure and outstanding clients receive Internal Error. Forced termination during compilation can interrupt the compiler's private temporary-directory disposal. Restart the daemon after worker loss. These tests do not certify general untrusted execution or recovery after SIGKILL of the entire daemon.

## Handbook and delivery gates

| Requirement | Evidence and outstanding work |
| --- | --- |
| Standalone OS core, 4 | Candidate builds and runs end-to-end against pinned owner commits. Full merged-main verification is outstanding. |
| Live OS demonstration, 5 | Rehearsal and commands cover fork, exec, pipes, AF_UNIX, wait, signals, scheduling, concurrency, limits and cleanup. Students still need to give the live demonstration. |
| Robustness and clean management, 3 | Bounds, malformed frames, disconnects, queue full, worker death, resource limits, process and FD baselines and Valgrind were exercised. Preserve the descriptor diagnostic and forced-termination caveat above. |
| Build and CI, 3 | Make builds the real C code, owner tests and CLI. Linux and Docker transcripts are included. Acceptance requires a reviewed final main run. |
| Proposal and stories | A proposal summary is present. Fourteen core work items (#1–14) have acceptance criteria, tests and intended owners. See the backlog for story wording and proposed estimates. Team estimation approval and formal issue assignment are outstanding. |
| Governance | All 17 open milestone issues checked had zero GitHub assignees. Reviewed Definition of Done, genuine stand-up records, Scrum Master rotation, peer evaluations and retrospective were unverified. Record actual meetings and retrospective when they occur. |
| Access | Repository is publicly owned by a personal GitHub account. The collaborators endpoint returned AbdullahArif-1, Mobeen006 and zainulabidin60830-max. Instructor collaboration and course organization membership remain unverified. Main reported unprotected. A public repository can be read without a collaborator role. |
| Projects | Repository has Projects enabled. The user's public Projects page supplied no board link and the authenticated query required read:project. The milestone is verified. Board URL, estimates on the board and workflow columns require separate verification. |
| Release | GitHub returned zero tags and zero releases. A v0.1 publication requires human reviews, authorized merges, verification on main and Abdullah's separate release authorization. |

**Readiness estimate.** For the tested candidate, allow 3–4/4 for the core, 4–5/5 for the rehearsed OS demonstration, 2–3/3 for robustness and 2–3/3 for build and CI. These are evidence-based preparation ranges. The instructor grades the submitted revision and live demonstration. The current main branch does not contain this candidate.

**Repository structure.** On this feature branch `core/include/judge.h` defines shared types, `core/src/` holds the daemon/transport/CLI, `examples/` holds the registered C/C++ sources, `tests/protocol/` and `tests/integration/` hold the new runners, `.github/workflows/` contains CI, and `docs/` contains the handoff. The pinned owner checkouts supply `tests/compiler_runner/`, `tests/limits_verdict/` and `tests/queue_workers/`. The frontend was an untracked directory in a separate local worktree. No backend web service or previous core Docker definition appeared in the inspected trees.

**Release notes draft for later verification.** Candidate features include a private Unix-socket CLI, C/C++ fixture judging, two reusable workers, four waiting jobs, kernel-enforced limits, bounded output, Linux tests and core-dev. Confirm the final commit, exact approved PR set, CI URL, residual limitations and release authorization before using these notes.

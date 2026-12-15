# Sprint 1 evidence for the LMS report

**JudgeBox, P2 · CC323L · University of Management and Technology, Lahore**
Current results, main SHA, approval gates and the Word-submission evidence inventory are in the [9 December release review](release-review.md). The following is the historical 8 December rehearsal.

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
| Proposal and stories | A proposal summary is present. Fourteen core work items (#1–14) have acceptance criteria, tests and intended owners. See the backlog for story wording and proposed estimates. Team estimation approval is outstanding. |
| Governance | All 17 open milestone issues now have GitHub assignees. Abdullah owns #1–4, #11–14 and #17–19, Zain owns #5–7 and Mobeen owns #8–10. The original ownership remains in the descriptions. Reviewed Definition of Done, genuine stand-up records, Scrum Master rotation, peer evaluations and retrospective were unverified. |
| Access | Repository is publicly owned by a personal GitHub account. The collaborators endpoint returned AbdullahArif-1, Mobeen006 and zainulabidin60830-max. Instructor collaboration and course organization membership remain unverified. Main reported unprotected. A public repository can be read without a collaborator role. |
| Projects | Verified the private, repository-linked board under Abdullah’s personal account. All 17 existing milestone issues have a status, assigned member, numeric planning estimate and acceptance criteria. The five requested status columns were verified. [Board](https://github.com/users/AbdullahArif-1/projects/2/views/2) · [Card snapshot](project.md) |
| Release | GitHub returned zero tags and zero releases. A v0.1 publication requires human reviews, authorized merges, verification on main and Abdullah's separate release authorization. |

**Readiness estimate.** For the tested candidate, allow 3–4/4 for the core, 4–5/5 for the rehearsed OS demonstration, 2–3/3 for robustness and 2–3/3 for build and CI. These are evidence-based preparation ranges. The instructor grades the submitted revision and live demonstration. The current main branch does not contain this candidate.

**Repository structure.** On this feature branch `core/include/judge.h` defines shared types, `core/src/` holds the daemon/transport/CLI, `examples/` holds the registered C/C++ sources, `tests/protocol/` and `tests/integration/` hold the new runners, `.github/workflows/` contains CI, and `docs/` contains the handoff. The pinned owner checkouts supply `tests/compiler_runner/`, `tests/limits_verdict/` and `tests/queue_workers/`. The frontend was an untracked directory in a separate local worktree. No backend web service or previous core Docker definition appeared in the inspected trees.

**Release notes draft for later verification.** Candidate features include a private Unix-socket CLI, C/C++ fixture judging, two reusable workers, four waiting jobs, kernel-enforced limits, bounded output, Linux tests and core-dev. Confirm the final commit, exact approved PR set, CI URL, residual limitations and release authorization before using these notes.

## GitHub delivery and presentation record

| Work | Branch | Commit |
| --- | --- | --- |
| Foundation | [sprint-1/foundation](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/sprint-1/foundation) | [0b22239](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/0b222392d15be6cf1e63ef221ad9383adf81ff17) |
| Compiler and runner | [feat/abdullah-compiler-runner](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/feat/abdullah-compiler-runner) | [f81ff66](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/f81ff665954bc6b3003320212741f9e27a3c7419) · [c51cd30](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/c51cd306f726b2bc9978a8921d095e5d5be27042) |
| Verdicts and limits | [feat/5-7-limits-verdict](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/feat/5-7-limits-verdict) | [34ec089](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/34ec089b51825f7e77157db7aae0865010cfa42c) |
| FIFO and workers | [feat/8-10-queue-workers](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/feat/8-10-queue-workers) | [500cd44](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/500cd44ee8ad3b886d2aeb0362b64d9ba774181e) · [8d555ca](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/8d555caaa004f173f1b38de6e3fdf66e6c7a7a52) |
| Socket delivery | [feat/11-13-socket-client](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/feat/11-13-socket-client) | [b3ea760](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/b3ea760a9fc557815802bc0cdb4713dc7a555ea2) |

GitHub recorded AbdullahArif-1 as the author of the implementation. PR #22 targets the foundation and lists zainulabidin60830-max as the requested reviewer. The Actions job first verifies the independent checkout, then exercises the three pinned owner revisions together. The run pages provide the final status and step logs. [Socket PR #22](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/pull/22) · [Implementation push run](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48086403726) · [Implementation PR run](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48086478134)

The [complete Linux rehearsal](rehearsal.txt) took **33.301 seconds** from a clean build through manual C and C++ CLI calls, process inspection, the automated demo, all suites and Valgrind. It excludes tool installation, GitHub navigation and narration. A post-test inspection found no JudgeBox daemon or client processes, matching temporary directories or remaining Compose service containers.

The owner authorized GitHub CLI Projects access. The only pre-existing personal project was untitled, empty and unlinked. Project 2 now manages JudgeBox. Its board view and card fields were read back from GitHub. [Verified board](https://github.com/users/AbdullahArif-1/projects/2/views/2) · [Sprint 1 milestone](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/milestone/1)

## Verified hosted checks

Both GitHub Actions runs at `fcc338c` completed successfully. Their logs show the foundation build and protocol test, all pinned owner suites and the real socket pipeline on the Ubuntu runner, the core-dev image build and a second system run with Valgrind in the unprivileged container. The recorded rehearsal and issue-assignment handoff are in `66720f6`. GitHub returned five open PRs, zero tags and zero releases at this verification. [Verified CI revision](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/fcc338c58553c081ac2d6301a79dbdd8f836294b) · [Push result](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48087562910) · [Pull-request result](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48087577589) · [Rehearsal and issue assignments](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/commit/66720f6fc90cff5598f5753ed39774ad7409af7f)

The documentation head `25276a1` also passed both hosted checks. The first two runs on `b3ea760` ended cancelled. The subsequent workflow runs Valgrind in the same nonroot core-dev environment used for local verification. [Push result](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48088085718) · [Pull-request result](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/48088101882)

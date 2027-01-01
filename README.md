# JudgeBox

**Sprint 3 draft** · [Instructor publishing and integration contract](docs/sprint-3-integration.md). The live form requires an instructor role. The current seed has no instructor and the PostgreSQL publication method is pending. The Sprint 2 demo uses a pinned backend.

Abdullah used OpenAI Codex to inspect the repository, draft the interface contract, implement the publication route and form, and run tests. Express publication tests inject a repository and browser tests intercept API calls. Linux judge and PostgreSQL regression tests run separately. Successful instructor persistence still needs independent verification.

**Sprint 2** · [Start the live React, Express, PostgreSQL and Linux judge demo](docs/live-demo.md) · [OpenAPI reference](docs/openapi.json)

JudgeBox is a Linux terminal prototype for the Operating Systems Lab (CC323L) at the University of Management and Technology, Lahore. Sprint 1 studies how a parent process compiles a controlled C or C++ fixture, redirects its streams and collects its termination status.

Abdullah leads the project and owns compilation and execution. Zain ul Abidin owns limits and verdicts, Mobeen Ahsan owns scheduling and workers, and Shujaan owns sockets and integration. Abdullah has taken over the socket assignment while Shujaan is unavailable. The socket PR records the acting implementer and requests teammate review.

## Problem and objective

A judge needs to distinguish a compiler diagnostic, a program's stderr, its termination status and the final grading decision. JudgeBox makes each step observable with Linux processes and bounded IPC. Sprint 1 uses trusted local fixtures and a terminal demonstration.

## Architecture and ownership

| Stage | Contributor | OS concepts |
| --- | --- | --- |
| Compile and run | Abdullah | fork, exec, dup2, pipes, poll, waitpid and wait4 |
| Apply limits and classify results | Zain ul Abidin | setrlimit, monotonic time, signals and usage accounting |
| Schedule work | Mobeen Ahsan | bounded FIFO, process pool, synchronization and cleanup |
| Receive and return jobs | Abdullah, covering Shujaan's assignment | private AF_UNIX streams, partial I/O, client/server and build integration |

The terminal path is client → server → queue → worker → compiler → runner → verdict → response. See the [architecture diagram](docs/architecture.md) and [public interface reference](docs/interfaces.md).

## Install, build and test

Use an ordinary Linux account on Ubuntu 24.04 or newer, including WSL2. During review, the integrated backend is on the engine PR branch.

```sh
sudo apt install git build-essential coreutils python3 procps psmisc valgrind
git clone --branch feat/abdullah-compiler-runner https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs.git
cd JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs
make clean
make
make test
make demo
make memcheck
```

Docker Engine with the Compose plugin can run the same suite from this checkout. Use `docker compose build core-dev` followed by `docker compose run --rm -T core-dev bash -ec 'make clean && make test && make demo && make memcheck'`. The [presentation guide](docs/sprint-demo.md) includes manual CLI requests and process inspection.

For the merged Sprint 1 prototype, use `cd frontend`, `npm ci` and `npm run dev -- --port 5173 --strictPort`, then open http://127.0.0.1:5173. Prototype verdicts and worker measurements are simulated. [Website setup and tests](docs/website.md)

## Repository map and Sprint 1 progress

| Path | Contents |
| --- | --- |
| core/include, core/src | Public contracts and contributor-owned Linux implementations |
| tests, examples | Contract check, owner suites and controlled C/C++ fixtures |
| docs/member-guides | Four individual Word guides with branch and issue instructions |
| docs | Architecture, interfaces, Sprint 1 scope, requirement tracker, testing and AI usage |
| .github | Linux CI, issue template and pull request template |

The public repository contains a trusted-fixture demonstration. Compilers may spawn helpers. The registered execution fixtures must terminate without spawning descendants. The terminal protocol returns bounded output and a verdict for each job ID. Address-space enforcement alone cannot establish a Memory Limit Exceeded verdict. See the [LMS evidence](docs/evidence/sprint-1/README.md).

The [requirements tracker](docs/requirements.md) uses the lead's provisional requirements until the teacher handbook is available. See the [backlog](docs/backlog.md), [test procedures](docs/testing.md), [AI disclosure](docs/ai-usage.md) and [contribution workflow](docs/team-workflow.md). Changes use owner branches, Linux verification and teammate review.

## Sprint 3 and 4 assistance

OpenAI Codex assisted Abdullah Arif with instructor publication, compiler and runner cleanup, the Linux demonstration, tests, viva notes and live routing. Zain?s PostgreSQL and leaderboard changes are a separate dependency. Independent review is pending.

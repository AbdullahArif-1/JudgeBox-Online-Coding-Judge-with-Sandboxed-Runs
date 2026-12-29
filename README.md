# JudgeBox

## Live classroom demo

Select the integration branch on GitHub, then Code ? Codespaces ? Create codespace. Check your available quota first. Wait for the container setup to finish. From the repository root run

```sh
docker compose up
```

Open **3180** from Ports. Keep visibility **Private** (the Codespaces default). Locally use http://127.0.0.1:3180 with Linux Docker and Compose v2. No host database, .env or manual migrations are required. Only the website binds to loopback. Never share a forwarded URL publicly or run unreviewed code.

In a second private terminal, off screen, read the generated classroom password with

```sh
docker compose run --rm --no-deps -T setup cat /keys/demo
```

1. Sign in as `instructor@example.test`. Publish a uniquely named Echo problem with matching one-line examples. Open it, note its ID and sign out.
2. Use `student-a@example.test` and the same password. Open that title, submit the unchanged C or C++ starter and compare the result ID with Submissions. Lab 1 counts each accepted problem once.
3. Sign out and use `student-b@example.test` to check privacy. Refresh clears the in-memory login. After token expiry, sign in again. These shared credentials are for an isolated instructor-controlled demonstration only.

Compose builds this checkout. Express serves React and the API. Setup migrates PostgreSQL, seeds accounts and Echo without fabricated scores, and grants limited access to judge_api. The application reads only its database and signing secrets. The networkless judge runs as UID 1000 and receives approved fixture IDs through a Unix socket on a shared volume. This is a trusted-fixture lab, not a general sandbox.

### Restart and troubleshooting

```sh
docker compose ps -a
docker compose logs --tail 40 setup judge app
docker compose up -d --build --wait
docker compose restart app
docker compose down
```

Keys and setup should exit successfully. Wait for the database, judge and app health checks. Rebuild after changing source. If 3180 is busy, export DEMO_PORT=3181 before startup and forward that port privately. Keep the data and key volumes together across restarts. If credentials differ, restore the matching volumes or use a new project with `docker compose -p freshlab up` and the same -p option for password retrieval. Avoid volume removal. For an unavailable judge, start it with `docker compose up -d judge` and inspect saved attempts before resubmitting.

Abdullah Arif covered Shujaan?s remaining Sprint 3 and 4 integration work during his absence. OpenAI Codex assisted with source inspection, implementation, tests, CI and the [OS viva guide](docs/viva/shujaan.md). Earlier sprint records describe their original scope.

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

For the merged Sprint 1 prototype, use `cd frontend`, `npm ci` and `npm run dev -- --mode prototype --port 5173 --strictPort`, then open http://127.0.0.1:5173. Prototype verdicts and worker measurements are simulated. [Website setup and tests](docs/website.md)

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

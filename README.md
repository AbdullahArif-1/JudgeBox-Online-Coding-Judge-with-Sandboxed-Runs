# JudgeBox

Teachers publish programming problems and students submit C or C++ solutions for automatic grading on Linux.

**Live deployment and demo video** are pending. [Run locally](#run-it-locally) · [Instructor screen](docs/screenshots/publish.png) · [OpenAPI](docs/openapi.json) · [VM setup](docs/deployment.md)

![Student solution accepted on a locally published problem](docs/screenshots/main.png)

## Features

- Instructors publish a statement, a public example and up to seven hidden cases. The example is graded first. A missing final newline is added to each nonempty input and expected output. Other whitespace matters.
- Students edit up to 65536 UTF-8 bytes in Monaco, submit and reopen private results. Source is compiled and discarded. The database retains its digest, result and public streams. Signing out clears the editor.
- Grades include Accepted, Wrong Answer, Compilation Error, Runtime Error, Time Limit Exceeded, Memory Limit Exceeded and Output Limit Exceeded. The first failing case decides the grade. Hidden stdout and stderr never appear in history.
- Lab 1 ranks students by distinct accepted problems. Solving a problem twice gives one point.

## How the OS core works

The C daemon keeps a four-slot FIFO and two worker processes. Each worker uses fork, dup2 and exec to start the compiler and a fresh process for each case. A socket pair feeds stdin. Pipes carry stdout, stderr and launch errors. The parent uses poll and wait4 to drain output, time the run and reap children. A monotonic deadline triggers SIGKILL. A failed memory allocation observed by the worker is separate from an ordinary crash.

The networkless judge uses an unprivileged UID, no capabilities, a read-only container filesystem and bounded temporary storage. Landlock and seccomp restrict the compiler and submitted program separately. Programs get 128 MiB of virtual space, one CPU second, a 500 ms wall deadline and 4096 bytes per captured stream. Thread creation, child processes, sockets and file I/O are outside the exercise model. Use a dedicated host for supervised evaluation. Independent security review remains necessary before broader use.

## Architecture

```mermaid
flowchart LR
    UI[React and Monaco] -->|HTTP| API[Express]
    API <--> DB[(PostgreSQL)]
    API <-->|Unix socket| D[C daemon]
    D --> Q[FIFO] --> W[Two workers]
    W --> G[GCC or G++] --> R[Isolated run]
    R -->|pipes and wait status| W
    W -->|ID and verdict| D
```

[Isolation and recovery](docs/architecture.md) · [Protocol](docs/interfaces.md) · [Handbook tracker](docs/requirements.md)

## Results

Local WSL2 Docker run on 1 January 2027. The judge logged 500 ms for the infinite loop, 12 ms for the blocked process-creation probe and 15 ms for the denied 2 GiB request. A later C solution was accepted. These are execution wall times excluding compilation. VM measurements are pending.

## Run it locally

Use x86-64 Linux with Docker Engine and Compose v2, including supported WSL2 installations. The kernel needs Landlock ABI 3+, seccomp, cgroup v2 and permission for an unprivileged parent to trace its own child. Use the integration branch until merged.

```sh
git clone -b feat/p2-isolated-submissions https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs.git
cd JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs
docker compose up -d --build --wait
docker compose ps -a
```

Open [JudgeBox](http://127.0.0.1:3180). The API contract is served at [/openapi.json](http://127.0.0.1:3180/openapi.json). Foreground startup also works with `docker compose up`. Keys and setup should exit successfully. No .env file is required. For Codespaces select this branch, create the codespace and wait for the dev container. Run the Compose commands and open port 3180 privately. Run the proof below before class. If sandbox setup fails on that host, use the Linux VM.

### Teacher demonstration

In a private terminal read the generated passwords, in order, for `instructor@example.test`, `student-a@example.test`, `student-b@example.test` and `student@example.test`. Never record this terminal. On upgrade, seeded accounts using the old shared demo password receive individual passwords. Keep the keys and data volumes together.

```sh
docker compose run --rm --no-deps -T setup cat /keys/instructor /keys/student-a /keys/student-b /keys/demo
```

1. As instructor, publish **Double a number**. Ask for twice one integer. Set the example to 5 and 10. Set hidden case count to 1 and enter 7 and 14. Sign out.
2. As Student A, submit `#include <stdio.h>` followed on another line by `int main(void){puts("10");}`. Expect Wrong Answer. Replace the program with the following and submit again.

```c
#include <stdio.h>
int main(void) {
    int n;
    if (scanf("%d", &n) != 1) return 1;
    printf("%d\n", 2 * n);
    return 0;
}
```

3. Expect Accepted. Reopen the saved ID and check the leaderboard. As Student B, try the same ID and verify that it is private.
4. On an idle, disposable stack run the following. The process test makes at most eight nonrecursive attempts and the first is blocked. The allocation test requests memory without filling it. The recovery script deliberately kills one idle worker, waits for a new socket and repeats the tests. Never run a recursive process bomb.

```sh
docker compose exec -T judge python3 tests/integration/sandbox.py
docker compose logs --tail 16 judge
bash demo/recovery.sh
curl -fsS http://127.0.0.1:3180/api/health
```

The last Accepted run checks the judge. The health endpoint checks HTTP only. If a service is unavailable, inspect `docker compose logs --tail 40 setup app judge` and check saved IDs before retrying. Use `docker compose down` to stop while retaining volumes.

### Regression tests

```sh
docker compose run --rm --build -T core-dev bash -ec 'make test && make demo && make memcheck'
docker compose run --rm --build -T verify
# For the browser suite use Node 24 on the host.
npm --prefix frontend ci
(cd frontend && npx playwright install --with-deps chromium)
JUDGEBOX_BROWSER=chromium npm --prefix frontend test
JUDGEBOX_BROWSER=chromium bash demo/e2e.sh
```

Use a disposable project for the live browser suite. It creates real submissions, restarts services and tests an outage. The terminal demo tests trusted fixtures. The live site uses the isolated source path. Earlier sprint notes describe their original scope.

## Tech stack

Linux C17, GCC/G++, Make, PostgreSQL 16, Node 24, Express, TypeScript, React, Vite, Monaco, Playwright and Docker Compose.

## Team

| Member | Work and viva guide |
| --- | --- |
| [Abdullah Arif](https://github.com/AbdullahArif-1) | [Compiler, runner, live UI, publication, sockets and P2 integration](docs/viva/abdullah.md) |
| [M Zain ul Abidin Suharwardi](https://github.com/zainulabidin60830-max) | [Limits, verdicts, PostgreSQL and lab scores](docs/viva/zain.md) |
| [Mobeen Ahsan](https://github.com/Mobeen006) | [FIFO, worker pool and private history](docs/viva/mobeen.md) |
| Shujaan Ali Shahid | [Socket and integration assignment](docs/viva/shujaan.md) covered by Abdullah during Shujaan's absence |

## AI usage

OpenAI Codex assisted with implementation, debugging, tests, CI and documentation, including the P2 sandbox and web integration. See the [disclosure](docs/ai-usage.md). Human reviews and viva participation are separate.

## Licence

[MIT proposal](docs/licence.md) pending contributor and course approval.

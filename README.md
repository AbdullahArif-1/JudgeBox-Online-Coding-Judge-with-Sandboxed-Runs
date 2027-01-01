<img align="right" width="124" alt="" src="https://raw.githubusercontent.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/frontend/src/engine.svg">

# JudgeBox

JudgeBox lets instructors publish programming problems and students submit C or C++ solutions for automatic grading in isolated Linux processes.

[Quick start](#run-it-locally) · [Try a submission](#try-a-submission) · [OS walkthrough](#how-the-os-core-works) · [Test results](#results) · [Team](#team)

**Operating Systems Lab · CC323L** · University of Management and Technology, Lahore

**Demo** — [Open the current branch](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/feat/judgebox-black-ui) and run it in GitHub Codespaces or Docker. Public URL and demo video pending.

<details>
<summary>See the coding workspace and instructor form</summary>

These captures show the grading workflow before the monochrome interface update.

![Student workspace showing a C solution and its Accepted verdict](https://raw.githubusercontent.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/screenshots/main.png)

![Instructor form for publishing a problem and its test cases](https://raw.githubusercontent.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/screenshots/publish.png)

</details>

## Features

- **Publish a problem.** Write the statement, give one public example and add up to seven hidden cases. Only instructors can publish.
- **Submit C17 or C++17.** Write up to 64 KiB of source in Monaco. Each test runs in a fresh process. The first failure determines the verdict.
- **Review a private result.** Reopen an attempt by submission ID. JudgeBox saves a source digest, the verdict and public output. It discards the source and keeps hidden output out of the response.
- **Compare lab scores.** Earn one point per distinct solved problem. Tied scores share a rank, such as 1, 1, 3.

## How the OS core works

If a submission loops forever, its parent process stops it, collects its exit status and moves on to the next job.

1. **Queue the request.** The [daemon](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/server.c) accepts jobs over a private Unix socket. It owns a [four-slot FIFO](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/queue.c) and dispatches work to [two worker processes](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/worker.c). Job IDs match replies to clients even when the second job finishes first.
2. **Compile once.** [Submission handling](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/submission.c) sends the source to GCC or G++ in a private temporary directory. A successful build produces one static executable. A failed build returns compiler diagnostics.
3. **Run each case.** The [runner](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/runner.c) calls `fork()`. The child redirects standard streams with `dup2()`, applies the sandbox and loads the program with `execvp()`. The parent feeds input through a socket pair and drains stdout and stderr through pipes using `poll()`.
4. **Enforce limits and grade.** The parent checks a monotonic clock, sends `SIGKILL` on timeout and calls `wait4()` to collect status and resource use. The [verdict code](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/verdict.c) checks termination and output limits before comparing stdout byte for byte. The worker removes temporary files.

| Resource | Compiler | Student program, per case |
| --- | ---: | ---: |
| Elapsed time | 8 s | 500 ms |
| CPU time, soft limit | 5 s | 1 s |
| Virtual address space | 512 MiB | 128 MiB |
| Captured output | 4,096 bytes combined | 4,096 bytes each for stdout and stderr |

[Resource limits](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/limits.c) use `setrlimit()`. [Sandbox policies](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/core/src/sandbox.c) use Landlock to restrict file access and seccomp to restrict system calls. The compiler can start helpers. Submitted programs cannot create processes or sockets. The judge runs without root privileges or network access.

<details>
<summary>How to read a verdict</summary>

| Verdict | Meaning |
| --- | --- |
| Accepted | Every supplied test passed. |
| Wrong Answer | Standard output differed from the expected bytes, including whitespace. |
| Compilation Error | The compiler could not build the program. |
| Runtime Error | The program exited unsuccessfully or received a fatal signal. |
| Time Limit Exceeded | The elapsed deadline expired or Linux signalled the CPU limit. |
| Memory Limit Exceeded | The worker observed a denied allocation. A crash alone is insufficient evidence. |
| Output Limit Exceeded | Standard output or standard error exceeded the capture limit. |

A judge setup or communication failure is a service error. Check the saved attempt before resubmitting.

</details>

## Architecture

```mermaid
flowchart TD
    UI["React + Monaco"] <-->|HTTP| API["Express API"]
    API <--> DB[("PostgreSQL")]
    API <-->|Unix socket| D["C daemon"]
    D --> Q["FIFO · 4 slots"]
    Q --> W["2 workers"]
    W --> R["Compile once, run each case separately"]
    R -->|Output and status| W
    W -->|Job ID and verdict| D
```

The API records a pending attempt in PostgreSQL before dispatch and checks the returned ID before saving its verdict. Each submission gets its own ID.

[Architecture and recovery](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/architecture.md) · [IPC protocol](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/interfaces.md) · [Course requirements](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/requirements.md) · [OpenAPI](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/openapi.json) · [Linux VM deployment](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/deployment.md)

## Results

One local run on **1 January 2027** used Docker on WSL2. The judge logged the following execution times, excluding compilation. Measurements from a deployed VM are pending.

| Test | Observed verdict | Wall time |
| --- | --- | ---: |
| Infinite loop | Time Limit Exceeded | 500 ms |
| Blocked request to create a child process | Runtime Error | 12 ms |
| Denied 2 GiB allocation | Memory Limit Exceeded | 15 ms |
| Valid C solution after the failures | Accepted | — |

The process probe is bounded and nonrecursive. The memory probe requests space without filling it. The last job verifies that grading still works.

## Run it locally

**Branch selection matters.** This guide covers the [current demo](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/tree/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3) on `feat/judgebox-black-ui`. The default branch still contains the [earlier Sprint 2 build](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/df251b5024d47e5309d1a0a58e3280a03c01ef12/README.md).

**GitHub Codespaces** — Select that branch on GitHub, choose **Code → Codespaces** and open a codespace for it. Wait for the development container to finish, then skip to [Start the services](#start-the-services).

**Linux or WSL2** — Use x86-64 Linux with Docker Engine and Compose v2. The kernel must support Landlock ABI 3+, seccomp, cgroup v2 and tracing a direct child. If these checks fail in Codespaces or locally, switch to a compatible Linux VM and leave the sandbox enabled.

```sh
git clone --branch feat/judgebox-black-ui https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs.git
cd JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs
```

### Start the services

Run these commands from the repository root. Compose generates the demo credentials on first start. No `.env` file is required.

```sh
docker compose up -d --build --wait
docker compose ps -a
curl -fsS http://127.0.0.1:3180/api/health
```

Expect `app`, `db` and `judge` to be healthy. The one-time `keys` and `setup` jobs should show `Exited (0)`. The health endpoint checks the API. A real submission checks the entire path.

- **Codespaces** — Open **Ports → 3180 → Forwarded Address**. Keep the port private.
- **Local Docker** — Open [JudgeBox on port 3180](http://127.0.0.1:3180).

### Sign in

Run only the command for the account you need in a **private terminal**. Keep this terminal out of screen shares and recordings.

| Account | Email | Read the generated password |
| --- | --- | --- |
| Instructor | `instructor@example.test` | `docker compose run --rm --no-deps -T setup cat /keys/instructor` |
| Student A | `student-a@example.test` | `docker compose run --rm --no-deps -T setup cat /keys/student-a` |
| Student B | `student-b@example.test` | `docker compose run --rm --no-deps -T setup cat /keys/student-b` |
| Demo student | `student@example.test` | `docker compose run --rm --no-deps -T setup cat /keys/demo` |

### Try a submission

**As instructor**, choose **Publish problem**. Name it **Add two numbers**, select **Custom · C / C++** and set **Hidden case count** to **2**. Ask students to read two integers between −1,000 and 1,000 and print their sum followed by a newline.

| Case | Input | Expected output |
| --- | --- | --- |
| Public example | `10 10` | `20` |
| Hidden 1 | `20 20` | `40` |
| Hidden 2 | `100 100` | `200` |

Publish and sign out. JudgeBox adds a missing final newline to nonempty test fields. Spaces and final newlines in the program's output count.

**As Student A**, open the problem, select **C** and submit this program.

```c
#include <stdio.h>
int main(void) {
    puts("20");
    return 0;
}
```

**Wrong Answer** is expected. The visible example passes, but the same program prints `20` when the next test expects `40`. Replace it with a solution that reads each input.

```c
#include <stdio.h>
int main(void) {
    int a, b;
    if (scanf("%d %d", &a, &b) != 2) return 1;
    printf("%d\n", a + b);
    return 0;
}
```

Expect **Accepted**. Select **View saved submission**, note the ID and check **Leaderboard → Lab 1**. Submit the correct solution again to verify the score stays the same.

**As Student B**, open **Submissions** and look up Student A's submission ID. The result should be unavailable to this account.

### Verify the Linux judge

Run the [controlled checks](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/tests/integration/sandbox.py) on an idle, disposable demo stack.

```sh
docker compose exec -T judge ps -eo pid,ppid,stat,comm
docker compose exec -T judge python3 tests/integration/sandbox.py
docker compose logs --tail 16 judge
```

Look for one `judged` parent and two workers. The suite deliberately produces error verdicts and should finish with `PASS sandbox and recovery`. Its printed times include compilation. The judge log's `wall_ms` measures execution.

<details>
<summary>Regression tests and worker recovery</summary>

Run the Linux tests and the database checks on a disposable stack.

```sh
docker compose run --rm --build -T core-dev bash -ec 'make test && make demo && make memcheck'
docker compose run --rm --build -T verify
```

For browser tests, use Node.js 24 on the host.

```sh
npm --prefix frontend ci
(cd frontend && npx playwright install --with-deps chromium)
JUDGEBOX_BROWSER=chromium npm --prefix frontend test
```

**Disruptive tests** — Run these only on a separate disposable stack with no other users. The first stops an idle worker and checks the replacement pool. The [live browser test](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/live-demo.md) creates submissions, restarts services and simulates a judge outage.

```sh
bash demo/recovery.sh
JUDGEBOX_BROWSER=chromium bash demo/e2e.sh
```

</details>

If startup fails, inspect `docker compose logs --tail 40 setup app judge`. Stop the stack with `docker compose down` to retain named volumes. Keep the data and key volumes together.

For supervised deployment, use a dedicated Linux VM. The judge shares the host kernel. Review isolation and access controls independently before allowing outside users.

## Tech stack

| Layer | Tools |
| --- | --- |
| Web interface | React, TypeScript, Vite, Monaco Editor |
| API and storage | Node.js 24, Express, PostgreSQL 16 |
| Judge | Linux, C17, GCC, G++, Make |
| Testing and delivery | Playwright, Valgrind, Docker Compose, GitHub Actions |

## Team

| Member | Area and code walkthrough |
| --- | --- |
| [Abdullah Arif](https://github.com/AbdullahArif-1) | [Compiler, runner, web interface, problem publishing and integration](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/viva/abdullah.md) |
| [M Zain ul Abidin Suharwardi](https://github.com/zainulabidin60830-max) | [Resource limits, verdicts, PostgreSQL and scoring](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/viva/zain.md) |
| [Mobeen Ahsan](https://github.com/Mobeen006) | [FIFO queue, worker pool and private history](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/viva/mobeen.md) |
| Shujaan Ali Shahid | [Socket and integration assignment](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/viva/shujaan.md), covered by Abdullah during Shujaan's absence |

## AI usage

The team used OpenAI Codex for implementation, debugging, tests, CI and documentation, including the sandbox and web integration. The [assistance record](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/ai-usage.md) describes the work and the checks performed.

## Licence

The team has [proposed the MIT licence](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/blob/5bcb94278d3a53d5bbfda360826452d0c8a7e1b3/docs/licence.md). Contributor and course approval are pending.

# JudgeBox

JudgeBox is a Linux terminal prototype for the Operating Systems Lab (CC323L) at the University of Management and Technology, Lahore. Sprint 1 studies how a parent process compiles a controlled C or C++ fixture, redirects its streams and collects its termination status.

Abdullah leads the project and owns compilation and execution. Zain ul Abidin owns limits and verdicts, Mobeen Ahsan owns scheduling and workers, and Shujaan owns sockets and integration. Each member contributes and requests review from their own GitHub account.

## Problem and objective

A judge needs to distinguish a compiler diagnostic, a program's stderr, its termination status and the final grading decision. JudgeBox makes each step observable with Linux processes and bounded IPC. Sprint 1 uses trusted local fixtures and a terminal demonstration.

## Architecture and ownership

| Stage | Contributor | OS concepts |
| --- | --- | --- |
| Compile and run | Abdullah | fork, exec, dup2, pipes, poll, waitpid and wait4 |
| Apply limits and classify results | Zain ul Abidin | setrlimit, monotonic time, signals and usage accounting |
| Schedule work | Mobeen Ahsan | bounded FIFO, process pool, synchronization and cleanup |
| Receive and return jobs | Shujaan | loopback TCP, partial I/O, client/server and build integration |

The planned path is client → server → queue → worker → compiler → runner → verdict → response. See the [architecture diagram](docs/architecture.md) and [public interface reference](docs/interfaces.md).

## Install, build and test

On Ubuntu or Ubuntu in WSL, install Git and the toolchain with `sudo apt install git build-essential coreutils`. Open a Linux terminal, then run:

```sh
git clone https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs.git
cd JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs
git switch sprint-1/foundation
make
make test
```

The foundation test compiles the shared header and runs its contract check. To try Abdullah's engine, run the following from the checkout root on Ubuntu 22.04 or newer with Linux 5.9+ and glibc 2.34+ for close_range:

```sh
git switch feat/abdullah-compiler-runner
make
make test-compiler
./build/engine-demo c
./build/engine-demo cpp
make test
```

Each demo compiles its local echo fixture, sends “Hello from JudgeBox” followed by a newline, and reports the captured output and exit status. Run `make clean` to remove build outputs. Open the checkout in VS Code with `code .` from the Linux shell. On Windows, select the WSL extension when using a WSL checkout.

## Repository map and Sprint 1 progress

| Path | Contents |
| --- | --- |
| core/include, core/src | Public contracts and contributor-owned Linux implementations |
| tests, examples | Contract check, owner suites and controlled C/C++ fixtures |
| docs/member-guides | Four individual Word guides with branch and issue instructions |
| docs | Architecture, interfaces, Sprint 1 scope, requirement tracker, testing and AI usage |
| .github | Linux CI, issue template and pull request template |

The private repository, milestone and issues are set up. This foundation branch defines the contracts. The compiler/runner is reviewed on a dependent feature branch. Limits, verdicts, scheduling, client/server and end-to-end execution are assigned to their owners. WSL or another Linux runtime is required for local execution. Fixtures must terminate and must not spawn descendants. The prototype provides no production security boundary for untrusted programs.

The [requirements tracker](docs/requirements.md) uses the lead's provisional requirements until the teacher handbook is available. See the [backlog](docs/backlog.md), [test procedures](docs/testing.md), [AI disclosure](docs/ai-usage.md) and [contribution workflow](docs/team-workflow.md). Changes use owner branches, Linux verification and teammate review.

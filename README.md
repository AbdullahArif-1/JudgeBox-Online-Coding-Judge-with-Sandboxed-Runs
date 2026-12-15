# JudgeBox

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

The tested cross-branch path is client → server → queue → worker → compiler → runner → verdict → response. See the [architecture diagram](docs/architecture.md) and [public interface reference](docs/interfaces.md).

## Install, build and test

On Ubuntu or Ubuntu in WSL, install Git and the toolchain with `sudo apt install git build-essential coreutils`. Open a Linux terminal, then run:

```sh
git clone https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs.git
cd JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs
git switch feat/11-13-socket-client
make
make test
```

The standalone feature build checks the header and socket protocol. To build the real daemon on this stacked branch, use the three pinned source checkouts in the [native and Docker demo guide](docs/sprint-demo.md). The same guide covers the complete test suite and eight-minute presentation.

## Repository map and Sprint 1 progress

| Path | Contents |
| --- | --- |
| core/include, core/src | Public contracts and contributor-owned Linux implementations |
| tests, examples | Contract check, owner suites and controlled C/C++ fixtures |
| docs/member-guides | Four individual Word guides with branch and issue instructions |
| docs | Architecture, interfaces, Sprint 1 scope, requirement tracker, testing and AI usage |
| .github | Linux CI, issue template and pull request template |

The repository is public. The socket feature has been tested against the open compiler/runner, limits/verdict and queue/worker PRs. The candidate runs trusted local fixtures without descendants. Its resource limits do not provide isolation for arbitrary programs. See the [LMS evidence and readiness report](docs/evidence/sprint-1/README.md).

The [requirements tracker](docs/requirements.md) uses the lead's provisional requirements until the teacher handbook is available. See the [backlog](docs/backlog.md), [test procedures](docs/testing.md), [AI disclosure](docs/ai-usage.md) and [contribution workflow](docs/team-workflow.md). Changes use owner branches, Linux verification and teammate review.

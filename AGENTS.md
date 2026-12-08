# JudgeBox agent instructions

Sprint 1 uses Linux C17, GCC/G++, Make and a terminal. Only execute repository-controlled, reviewed local fixtures with no descendants. Bind future network demos to loopback. Preserve the existing user's work and review changes on feature branches.

| Owner | Scope |
| --- | --- |
| Abdullah | Shared foundation, core/include/judge.h, core/src/compiler.c, core/src/runner.c, private compiler/runner header, tests/compiler_runner/, course documentation |
| Zain ul Abidin | core/src/limits.c, core/src/verdict.c, tests/limits_verdict/ |
| Mobeen Ahsan | core/src/queue.c, core/src/worker.c, tests/queue_workers/ |
| Shujaan | core/src/server.c, core/src/client.c, core/src/main.c, tests/sockets/, build integration, CI and end-to-end tests |

Abdullah bootstraps Make and CI and wires his own first suite as authorized. Shujaan owns subsequent integration. Get approval before modifying another owner's module. Stop and explain any proposed change to the established public header before editing it. Keep docs/interfaces.md consistent with the header. Read docs/architecture.md and the requirements tracker before implementation.

Use fork/exec-family calls, pipe/dup2, bounded reads/writes and waitpid or wait4. Never use system() or popen(). Close unused descriptors, handle EINTR and partial I/O, propagate bounded errors, and reap each child exactly once. Use explicit byte lengths for streams. Keep module boundaries testable. Treat raw wait status as valid only when the API says so.

Build with make and run make test on Linux. Run make test-compiler for Abdullah's suite on the feature branch. make clean removes generated build products. Check the remote, branch, status, staged diff, test evidence and secrets before committing. Use your own identity. Push your own branch and request teammate review. Keep credentials and private email addresses out of tracked files.

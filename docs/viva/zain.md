# Resource limits and grading

Trace `limits.c`, `runner.c`, `verdict.c` and `submission.c` in that order.

1. The child sets RLIMIT_CPU and RLIMIT_AS before exec. CPU seconds exclude
   sleeping. The parent uses CLOCK_MONOTONIC to stop both sleeping and busy
   programs at 500 ms. A parent deadline or SIGXCPU means time limit.
2. RLIMIT_AS bounds virtual mappings. A request for 2 GiB can fail before the
   program touches any pages. The worker uses ptrace only on its own execution
   child. Seccomp requests an event for mmap, mremap or brk. At syscall exit
   the parent checks for ENOMEM or a break below the requested address, marks
   memory_denied and kills the child. An ordinary bad pointer remains Runtime
   Error. A stack overflow or failed executable load can lack this evidence.
3. A failed build gives Compilation Error. For a successful process compare
   lengths and bytes, including the last newline. Output truncation has a
   separate verdict. A setup failure is a service error.
4. An accepted submission contributes once per published problem. Show the
   SQL in backend/src/repositories/labs.ts and explain the unique owner check
   on the detail query in postgres.ts.

Run `make test-limits` and `docker compose exec -T judge python3 tests/integration/sandbox.py`.
For a live edit, add a verdict test with matching bytes and a nonzero exit.
Predict Runtime Error, then run the tests. Never raise production limits for the demo.

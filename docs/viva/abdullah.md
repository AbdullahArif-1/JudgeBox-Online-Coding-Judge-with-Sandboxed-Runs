# Abdullah Arif | CC323L viva

F2024266228 ? UMT Lahore ? Project leader

## Live demonstration

Begin at `core/src/submission.c`. The worker compiles source from stdin once,
then forks a fresh static program per case. `sandbox.c` reduces filesystem
access and filters system calls before exec. Explain why a compiler can
create helpers but a student program cannot. A failed startup travels on
descriptor 3. Close-on-exec means a successful exec closes that descriptor.
The parent feeds stdin and drains stdout and stderr with poll so neither
side waits forever on a full pipe. Show the controlled proof in the README
and the [memory evidence](zain.md). The following terminal exercises use
only the trusted fixture entry points.

## Terminal demonstration

Run from the repository root on Linux with GCC, G++, Make and recent glibc. Tested locally in WSL. Repeat in Codespaces before the viva.

```sh
make
make test-compiler
make build/engine-demo
./build/engine-demo c
./build/engine-demo cpp
```

Point out the real parent PID, compiler exit, Echo input and matching output, child status and cleanup. The two commands start separate parents. Each parent creates a compiler child and then a program child. The demo uses a trusted fixture with zero optional limits. Show the controlled deadline test for enforcement. Never run arbitrary uploads.

## My code and the order it runs

- **tests/compiler_runner/demo.c**. main resolves the approved source, calls jb_compile, runs the resulting program, disposes of it and checks termination. In the daemon, fixture.c selects approved programs and supplies worker-owned paths.
- **core/src/compiler.c**. jb_compile calls jb_compile_to. It checks language, absolute path, regular file and size. Without a caller path, mkdtemp creates a private directory. GCC or G++ receives an argument array with the language, standard and destination. Compiler diagnostics share one bounded stream. A compiler exit other than zero clears the program path even if process management succeeded.
- **core/src/engine_internal.h**. jb_command describes arguments, input bytes, capture buffers, process status and optional policy. Both phases call jb_execute in **core/src/runner.c**.
- **jb_execute** starts a monotonic clock. open_channels creates stdin, output and launch-report channels. fork returns zero in the child and a positive child PID in the parent. A negative result means no child exists. release closes a descriptor and marks it unused.
- **launch** connects descriptors 0, 1 and 2 to input, output and errors. It reserves close-on-exec descriptor 3 for setup errors and closes higher descriptors. It applies the supplied child policy before replacing the child image. launch_failure reports errno and uses _exit(127) without flushing copied parent buffers.
- **supervise_child** closes the parent's copies of child endpoints. supervise alternates reap, deadline checks and I/O. feed advances by bytes actually sent and closes input at the end. drain reads even after capture fills. Waiting indefinitely first could block both sides when a pipe fills. The parent keeps draining after termination until EOF.
- **reap** records raw status, CPU time and peak resident memory when wait4 returns the target PID. CPU time counts execution. Wall time includes waiting and sleeping. A zombie has exited but still needs its status collected. An orphan has lost its parent and is adopted by a subreaper or init. JudgeBox's daemon also handles orphaned compiler helpers.
- **jb_run** validates the executable, input and policy, then repeats the same execution path with separate output and error buffers. jb_dispose_program checks the temporary path shape, unlinks the executable and removes its directory. A caller supplying an output path owns its cleanup.
- **Web work**. The instructor sends a statement, public example and hidden cases. Express rechecks the stored role. The worker receives the student program and server-owned cases. Only public streams and the final verdict return to the student.


## Lab concepts and Linux extensions

| Call | Action and location | Why it matters |
|---|---|---|
| fork | Creates a child in jb_execute | Parent stays alive to supervise |
| execvp | Replaces the child in launch, searching PATH when needed | Without it neither compiler nor program starts |
| waitpid | Collects a specific child after supervision failure | Avoids leaving a zombie |
| wait4 | Collects status and usage in reap | Plain waitpid loses per-child usage |
| getpid | Reads own PID in demo main and fixture.c | Identifies the demo parent and separates worker filenames |
| getppid | Reads parent PID, lab concept only here | Optional for showing ancestry |
| pipe | Creates one-way IPC, lab equivalent | This engine uses pipe2 instead |
| pipe2 | Creates output and report pipes with close-on-exec in open_channels | Avoids unintended inheritance and delayed EOF |
| dup2 | Maps channels to standard descriptors in launch | Otherwise output may reach the terminal |
| read | Receives bytes in drain and reads launch errors | Missing reads lose data and may block writers |
| write | Sends errno in launch_failure | Without it exit 127 is ambiguous |
| close | Drops a descriptor in release | Leaked writers prevent EOF |
| poll | Checks stream readiness in supervise every 10 ms or sooner | A blocking read could miss the deadline |
| socketpair | Creates local stdin endpoints in open_channels | Enables nonblocking send with MSG_NOSIGNAL if the reader exits |
| kill | Sends SIGKILL on deadline or supervision failure | A stuck child could continue running |
| setrlimit | Sets CPU and address-space ceilings in limits.c | Without it those kernel restrictions disappear |

## Zain's policy

jb_apply_limits converts KiB to bytes for RLIMIT_AS and sets RLIMIT_CPU in seconds. jb_deadline_expired checks elapsed time separately. In verdict.c, jb_classify checks infrastructure and compiler outcomes first. A wall timeout or SIGXCPU takes priority over other execution failures. Next come abnormal termination, truncated output, wrong bytes and acceptance. A signal alone cannot prove memory exhaustion.

## 25 quick questions

1. Why fork twice? Compilation and execution are different programs.
2. Does exec make a new PID? No, the process keeps its PID.
3. Does successful exec return? No, only failure returns.
4. Why avoid a shell? Arguments stay separate from shell syntax.
5. What does JB_OK mean? The API operation worked. Check child status separately.
6. When is WEXITSTATUS valid? After collecting status and checking WIFEXITED.
7. What does WIFSIGNALED mean? A signal ended the process.
8. Why WNOHANG? The parent can keep handling streams.
9. What does wait4 returning zero mean here? The child has no collectable status yet.
10. How do we detect leftover children? The isolated test expects ECHILD.
11. What is EINTR? A signal interrupted the call. Retry where safe.
12. Why not retry close on Linux? The descriptor number may already be reused.
13. Why use byte lengths? Binary data may contain zeros.
14. What does a zero pipe read mean? EOF after all writers close and buffered bytes are gone.
15. Why separate stderr? Diagnostics must stay distinct from judged output.
16. Why combine compiler output? Both streams describe the build.
17. What if input is consumed slowly? send can return a partial count or EAGAIN.
18. Why use a monotonic clock? Clock corrections should not change a deadline.
19. Does sleeping use much CPU? No, but wall time advances.
20. Why reap after kill? Sending a signal does not collect status.
21. Why keep reading oversized output? Otherwise the child can block before exit.
22. How does descriptor 3 help? It reports setup errors and closes on successful exec.
23. What protects instructor publishing? Authentication plus a trusted role check and storage recheck.
24. Why use the returned ID? The database assigns it and concurrent inserts can change it.
25. Is this a public sandbox? No. Use a dedicated supervised VM and verify the isolation tests before opening access.

## Practice on a scratch branch

1. In tests/compiler_runner/demo.c main change the greeting in input to Hello UMT.
2. In the same main print (long)getppid() alongside getpid() to show the shell or launcher.
3. In the same main set input to "Lab 6\n" and predict the byte count before running.
4. In tests/compiler_runner/test_engine.c invalid_sources add CHECK(built.process.waited && !built.process.os_error) after compiling invalid.cpp. Run make test-compiler.
5. In demo.c main change the exit label to Normal exit and explain why the WIFEXITED guard matters.

## Two-minute explanation

I am Abdullah Arif. I lead JudgeBox and own the compiler, runner, instructor publication and shared navigation. I will demonstrate a trusted Echo program. The terminal shows my parent process ID. This parent must stay alive because it manages the program and collects its result.

First I validate the source and prepare a private output path. I call fork. The child connects its streams and uses execvp to become GCC or G++. The parent collects diagnostics and checks how the compiler terminated. If the compiler rejects the source, we clean up without trying to execute it.

On success I create another child. The same process code now starts Echo. In judged runs the child applies the configured limits before exec. The parent supplies input and reads standard output and error separately. A pipe has limited space. If I wait for the child first, it may be waiting for me to read. That is why I use poll and a nonblocking wait.

I also check elapsed time. A sleeping program can use almost no CPU and still take too long. When a configured deadline expires, I stop the child and collect its status. This prevents zombies. I close the channels and remove the temporary executable.

Finally, Zain's verdict module checks termination and output. In the browser an instructor can publish a custom exercise. The server checks the role and the browser opens the ID returned by storage. The judge stays behind a private socket.

## Local verification record

The commands above passed before and after the refactor. Both demos returned 0 with 20 bytes out and zero error bytes. The Linux build uses -Werror. The following also passed in WSL.

```sh
make test
timeout 120 valgrind --leak-check=full --track-fds=yes --error-exitcode=99 ./build/test-compiler
```

The first FD check flagged redirected descriptors at failed exec. Closing them explicitly and avoiding copied test output buffers gave zero reported errors. The final compiler suite also checks successful reuse immediately after timeout. See the separate live integration branch for database and browser evidence.

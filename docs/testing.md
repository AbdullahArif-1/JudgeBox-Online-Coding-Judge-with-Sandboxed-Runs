# Linux verification

Use GCC, G++, GNU Make and GNU coreutils on Linux. From the checkout root run:

```sh
make clean
make
make test
```

The foundation builds and executes a public-header contract check. On Abdullah's branch, make test-compiler builds and runs the standalone compiler/runner suite and make test includes it. A 90-second external timeout makes pipe or child-cleanup hangs visible. CI runs the same targets on Ubuntu. Inspect the completed run for the specific commit before reporting a pass.

The engine suite must compile real C and C++ sources, reject invalid sources in both languages, verify exact binary stdin/stdout and separate stderr, wait status after exits and signals, policy hook compatibility, cleanup, FD inheritance, bounded diagnostics/output and invalid inputs. Use only local controlled fixtures. Optional Valgrind check after building the suite: `valgrind --leak-check=full --track-fds=yes --error-exitcode=1 ./build/test-compiler`.

Each remaining owner adds their tests under their directory. Shujaan integrates them into make test. Until then the green foundation or compiler check only certifies the suites named in its log. Inspect source and test output together during review.

## Recorded Linux verification

The [Ubuntu feature PR check](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/47824325248) and [push log](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/actions/runs/47824282918) passed for engine commit f81ff66. GitHub Actions ran make clean, make and make test. The last target ran test-compiler, the contract executable and both demos. Both demonstrations printed Hello from JudgeBox and reported exit 0, 20 bytes on stdout and zero bytes on stderr.

| Acceptance item | Observation or assertion |
| --- | --- |
| Valid C and C++ | Both echo sources built into private executable paths and ran |
| Invalid C and C++ | Both compilers exited unsuccessfully and supplied diagnostics |
| stdin and stdout | Binary input including NUL round-tripped, empty input reached EOF |
| stderr | A stderr-only fixture produced the expected bytes with empty stdout |
| Normal and abnormal exit | Exit 0, 7 and 127 were distinguished from SIGTERM and deadline SIGKILL |
| Child cleanup | Repeated success and launch failure ended with ECHILD |
| FD cleanup | Parent FD count returned to baseline and a deliberately inheritable FD was closed before exec |
| Bounded capture | Exact-capacity echo did not truncate. Oversized stdout, stderr and diagnostics set truncation flags |
| Error handling | Missing files, invalid sizes, bad language, missing callback and setup failure produced distinct errors |
| Integration contract | Public header checks passed. Test hooks exercised parent deadline and child setup paths |
| Interrupted I/O and quiet child | Repeated SIGALRM interrupted supervision. Deadline still terminated a fixture that closed both output streams |

## Socket feature and assembled owner modules

Use the [Sprint 1 guide](sprint-demo.md) to select the exact dependency revisions, run the independent protocol harness, build the daemon and run the full suite with native and container toolchains. The transcripts and the earlier Valgrind descriptor warning are in [Sprint 1 evidence](evidence/sprint-1/README.md).

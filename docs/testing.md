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

## Socket feature and assembled owner modules

Use the [Sprint 1 guide](sprint-demo.md) to select the exact dependency revisions, run the independent protocol harness, build the daemon and run the full suite with native and container toolchains. The transcripts and the earlier Valgrind descriptor warning are in [Sprint 1 evidence](evidence/sprint-1/README.md).

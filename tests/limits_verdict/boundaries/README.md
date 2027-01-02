# Optional Linux boundary tests

From the repository root, run

```sh
bash tests/limits_verdict/boundaries/run.sh
```

The script needs Bash, GCC and GNU coreutils. It builds three temporary C17
programs, stops at the first failure and removes the binaries on exit.
Set `CC` to select another compatible compiler. The default build and
`make test-limits` do not run this suite.

| Test | Inputs | What a failure means |
| --- | --- | --- |
| `test_output.c` | Every output length from 0 through 4096, including embedded NULs | Check comparison lengths, the final byte and whether bytes beyond the declared length affected the verdict. |
| `test_status.c` | All 255 nonzero exit codes and five signals, each with and without the Linux core dump bit | Check whether the classifier distinguished build failures from execution failures and ignored unwaited status values. |
| `test_deadline.c` | Disabled deadlines and each power of two from 1 through 2³¹ ms | Check inclusive expiry and whether the 64-bit elapsed time was narrowed to 32 bits. |

The tests make 16,385 output comparisons, 1,060 status checks and 130 deadline
checks with the current capture limit. These are synthetic inputs to
`jb_classify` and `jb_deadline_expired`. No test submits code, delivers signals,
waits for a real deadline or changes a resource limit. Run `make test-limits`
separately to exercise the compiler, runner and kernel.

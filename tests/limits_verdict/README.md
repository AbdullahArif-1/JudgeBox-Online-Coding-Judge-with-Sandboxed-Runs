# Resource limits and judging verdicts

Sprint 1 contribution for Zain ul Abidin, F2024266933. References: [#5](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/5), [#6](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/6), and [#7](https://github.com/AbdullahArif-1/JudgeBox-Online-Coding-Judge-with-Sandboxed-Runs/issues/7).

## Build and run

From the repository root on Linux:

```sh
make
make test
bash tests/limits_verdict/run.sh
```

The independent runner compiles with C17, `-Wall -Wextra -Wpedantic -Werror`, and runs the policy unit tests, verdict table and actual kernel resource tests. It uses private temporary build storage, removes that storage at exit, and bounds test processes with GNU `timeout`. It needs GCC, Bash and coreutils; it adds no library dependencies. `CC` can select another compatible compiler executable.

## Final viva on the integrated Linux sources

Run `git rev-parse HEAD` and compare with the team's revision. Run `make test-limits` at the root. The compiler and runner must be present for the integration groups. A skipped integration suite does not establish a real verdict.

| Evidence | Reason | Verdict |
| --- | --- | --- |
| The compiler rejects fixtures/invalid.c | No executable is available | Compilation Error |
| C probe reaches its soft CPU cap | Linux delivers SIGXCPU | Time Limit Exceeded |
| W sleeps 300 ms under a 60 ms deadline | The parent records expiry and kills the child | Time Limit Exceeded |
| R exits with 7, or S ends on SIGTERM | The run did not exit successfully | Runtime Error |
| E echoes bytes containing NUL and one later byte differs | The lengths match but memcmp finds a difference | Wrong Answer |
| N prints `ok\n` with exit 0 after the timeout | All three bytes match | Accepted |

The child applies the CPU and address space limits before execvp. The parent drains pipes with poll, checks CLOCK_MONOTONIC and calls wait4 for termination and usage. It reaps the child before the next job. A generic kill signal alone gives no reliable memory diagnosis.

One local Linux run of this revision measured SIGXCPU at 1,235 ms elapsed and 1,233,918 µs CPU. The sleeper reached 61 ms with only 1,983 µs CPU. Its immediate normal successor exited 0 in 2 ms with 1,764 µs CPU. The bounded 128 MiB mapping under a 32 MiB address cap reported ENOMEM. The separate VM assessment cases remain unmeasured.

For a safe live edit use a clean disposable worktree. In the first check in `output_and_status` in test_integration.c, change only the expected bytes from `"ok\n"` to `"OK\n"` and the expected verdict from `JB_ACCEPTED` to `JB_WRONG_ANSWER`. Leave the length at 3. Predict the result before running `make test-limits`. Restore just that file in the practice worktree and confirm a clean diff. The synthetic table in test_verdict.c fabricates statuses. The integration suite runs the real compiler and bounded probes.

## Implementation and units

The public contracts remain [judge.h](../../core/include/judge.h) and [interfaces.md](../../docs/interfaces.md).

| Field or result | Unit and behavior |
| --- | --- |
| `cpu_sec` | CPU seconds. The soft `RLIMIT_CPU` is the requested value; the hard limit is one CPU second later. |
| `memory_kib` | KiB of process virtual address space, converted to bytes for `RLIMIT_AS`. It is not an exact physical-RAM cap. |
| `wall_ms` | Elapsed monotonic milliseconds. Expire when `elapsed_ms >= wall_ms`. |
| `user_us`, `system_us` | CPU microseconds reported by the runner from `wait4`. |
| `max_rss_kib` | Linux peak resident set size in KiB reported by the runner. It differs from virtual address-space size. |
| Zero resource setting | Disables that policy setting. Inherited kernel limits remain in force. |

`jb_apply_limits()` runs in the execution child before `exec`. It validates every enabled conversion before changing limits, returns `EINVAL` for NULL, and returns `EOVERFLOW` if a value cannot fit a finite `rlim_t`. The memory multiplication first widens to `uint64_t`; the maximum public `uint32_t` KiB input becomes exactly 4,398,046,510,080 bytes. Every public numeric input fits the native 64-bit `rlim_t` used for this validation; the narrower-platform rejection cases are conditional tests, not claimed native coverage.

Each `setrlimit()` failure returns its positive `errno`. The child must stop setup and skip execution after any failure, even if the first call succeeded. The hook does not silently relax an inherited hard cap: the kernel can reject an attempted increase with `EPERM`. It uses no allocation, stdio, process launch or output capture. Linux behavior is documented in [setrlimit(2)](https://man7.org/linux/man-pages/man2/setrlimit.2.html).

`jb_deadline_expired()` only compares supplied elapsed time with the configured boundary. Abdullah's runner reads `CLOCK_MONOTONIC`, samples during I/O/waiting, terminates the direct child and reaps it. The hook neither reads a clock nor sends a signal. A NULL direct hook call fails closed; `jb_run` already rejects NULL limits. [clock_gettime(3)](https://man7.org/linux/man-pages/man3/clock_gettime.3.html) explains the monotonic clock; [getrusage(2)](https://man7.org/linux/man-pages/man2/getrusage.2.html) defines the CPU/RSS units.

## Verdict precedence

[`jb_classify()`](../../core/src/verdict.c) returns the verdict from the first matching row.

| Priority | Evidence | Verdict |
| --- | --- | --- |
| 1 | Non-`JB_OK` API status, invalid expected pointer/length, missing build, build infrastructure error, invalid diagnostics length, or missing/nonterminal build status | `JB_INTERNAL_ERROR` |
| 2 | Compiler deadline, signal or nonzero exit | `JB_COMPILE_ERROR`; no run result is required or inspected |
| 3 | After a successful build: missing run, runner infrastructure error, invalid capture length, or missing/nonterminal execution status | `JB_INTERNAL_ERROR` |
| 4 | The runner records an allocation denial (`run->process.memory_denied`), even if the wall deadline also expired | `JB_MEMORY_LIMIT` |
| 5 | Execution deadline flag or `SIGXCPU` | `JB_TIME_LIMIT` |
| 6 | Other execution signal or nonzero exit code | `JB_RUNTIME_ERROR` |
| 7 | Either stdout or stderr was truncated | `JB_OUTPUT_LIMIT` |
| 8 | Stdout length or any byte differs from expected | `JB_WRONG_ANSWER` |
| 9 | Successful execution and exact output | `JB_ACCEPTED` |

Raw statuses are inspected only after `waited` is set. Stopped/continued records are not completed jobs. The implementation uses `WIFEXITED` before `WEXITSTATUS`, and `WIFSIGNALED` before `WTERMSIG`; see [waitpid(2)](https://man7.org/linux/man-pages/man2/waitpid.2.html).

Comparison uses explicit lengths and `memcmp`, with no trimming or normalization. Spaces, tabs, capitalization, CR/LF, trailing newlines, embedded NUL and non-ASCII bytes matter. NULL expected is accepted only at zero length, and `memcmp` is not called for that empty answer. Expected/capture lengths cannot exceed `JB_CAPTURE_MAX` (4096). Ordinary stderr text does not affect an otherwise correct answer, but truncated stderr triggers the output-limit policy. A crash or nonzero exit takes precedence over truncation; a timeout takes precedence over both.

### Evidence limitations

- The traced runner sets `memory_denied` when it observes a failed allocation and then kills the child. A failed build takes priority. After a successful build, an unwaited child or a runner OS error still gives Internal Error.
- A crash alone cannot identify the cause. An invalid pointer can trigger `SIGSEGV`, and the hard CPU limit can send `SIGKILL` to a program that ignores `SIGXCPU`. Without recorded denial or deadline expiry, either signal gives Runtime Error.
- Peak RSS measures resident memory. It cannot prove an allocation failed. The untraced `A` probe handles `ENOMEM` and prints the expected bytes, so it receives Accepted.
- Compiler deadlines/signals classify as Compilation Error after infrastructure checks. Missing/nonterminal statuses classify as Internal Error because completion/reaping evidence is incomplete.
- These are controlled Linux prototype policies. Resource limits do not provide a complete security boundary for arbitrary submissions, descendants or network execution.

## Test structure and recorded verification

| Test file | Kind | Coverage |
| --- | --- | --- |
| `test_limits.c` | Unit test with `--wrap=setrlimit` | 74 checks: disabled and NULL settings, CPU/AS arguments, maximum values, syscall failures and inclusive deadline boundaries. No parent resource mutation. |
| `test_verdict.c` | Table of synthetic Linux result records | 90 cases across all eight verdicts. Covers allocation denial with a timeout, an unwaited child, a runner OS error or a failed build, plus invalid lengths, raw statuses and binary data. |
| `test_resources.c` | Real fork/exec and kernel enforcement | Six groups: unchanged disabled limits, settings surviving exec, ENOMEM under AS cap, soft CPU signal, hard CPU kill, unchanged parent limits and reaping. |
| `test_integration.c` | Real compiler/runner dependency | 20 groups covering compilation, execution, CPU and wall limits, resource units, failures and cleanup. A mismatch at byte 4096 gives Wrong Answer. A matching 4096-byte prefix of 4097 bytes gives Output Limit Exceeded. |
| `fixtures/probe.c` | Trusted compiled fixture | Finite modes for echo, empty output, normal/nonzero exit, signal, bounded CPU work, sleep, mapping failure, usage and capture overflow. No descendants. |
| `fixtures/invalid.c` | Controlled rejected source | Deliberate `#error` for Compilation Error. |

Recorded on 2026-12-08 using Linux x86_64 6.18.64 and GCC 14.2.0:

- `make clean`, `make`, `make test`: passed on this foundation-based feature checkout (public-header contract check).
- `bash tests/limits_verdict/run.sh`: passed 74 checks, 80 synthetic cases and six kernel groups; compiler/runner integration was explicitly skipped because those source files are absent on the foundation.
- `bash tests/limits_verdict/run.sh --engine-dir ../JudgeBox-engine`: all of the above plus 16 real integration groups passed against the pinned engine commit.
- In the unchanged engine worktree, `make clean`, `make`, `make test`: passed the contract test, seven compiler/runner groups and both C/C++ demos.
- Strict warning checks are part of each compilation; warnings are errors. `bash -n tests/limits_verdict/run.sh` and the focused Git whitespace check passed.

One observed integration run measured the one-second CPU fixture at 1,090 ms elapsed and 1,088,602 microseconds of user CPU. The 60 ms sleep policy triggered at 61 ms elapsed while the child used 994 microseconds of CPU. A separate usage fixture reported 4,480 KiB peak RSS both inside the child and through `wait4`. These are observed samples, not exact expected timings for other machines; assertions allow ordinary scheduling variation and compare compatible quantities.

Fixture CPU work has an eight-second self-imposed wall bound. Kernel-test children also have an alarm and parent deadline, and the shell runner bounds each test group. The suite verifies direct-child cleanup and unchanged parent resource limits. Its own temporary build directory is removed at exit. If an external fatal timeout interrupts the integration executable, its `atexit` compiler cleanup cannot be guaranteed, so an engine-created temporary workspace may remain; no forced timeout occurred during the recorded successful runs.

## AI assistance and review

Tool: OpenAI Codex/ChatGPT, 2026-12-08. Task: implement Zain's assigned resource hooks and verdict evaluator, create controlled tests, verify against the existing runner, prepare documentation and the review handoff. AI assistance produced the two source files and this test directory. Automated review corrected fixture feature-test declarations and made cleanup attempt both compilation records even if one cleanup fails. No human code correction or teammate review is claimed. The contributor must inspect and understand this implementation for the viva; reviewer identity and review results belong in the PR record when verified.

The existing [AI disclosure](../../docs/ai-usage.md) requires recording exact tests and reviewer status in each member's PR. The official handbook is still pending under issue #14, so course-specific disclosure requirements must be reconciled when supplied. Shared course documentation was not edited.

## Viva preparation: twenty questions

1. **What does `setrlimit()` do?** It asks the kernel to set a process resource's soft and hard limits. This module sets CPU time and address space in the execution child.
2. **What is `RLIMIT_CPU` measured in?** CPU seconds, not elapsed wall time. Our one-second setting uses soft 1 and hard 2.
3. **Why leave one second between CPU limits?** It allows the usual `SIGXCPU` termination before the final `SIGKILL` if the program ignores that signal.
4. **What does `RLIMIT_AS` restrict?** Virtual address-space size in bytes, including mappings. It is different from resident physical memory.
5. **How are KiB converted safely?** Cast the `uint32_t` input to `uint64_t` before multiplying by 1024, then verify that the result fits a finite `rlim_t`.
6. **Why apply limits before `exec()`?** The executed program inherits them, so its execution starts under the configured restrictions. The `L` fixture verifies the inherited values after exec.
7. **Why set them in the child?** Lowering hard limits can be irreversible for an unprivileged process. Applying them to the parent could restrict later judging jobs.
8. **What does a zero setting mean?** This policy does not change that resource. It does not remove limits inherited from the surrounding environment.
9. **How are setup failures reported?** The child hook returns positive errno. The runner records an infrastructure failure, skips exec and the classifier returns Internal Error.
10. **How does CPU time differ from wall time?** CPU time counts execution; wall time also includes sleeping and scheduling delays. The sleeping fixture demonstrates this difference.
11. **Why use a monotonic clock?** It measures elapsed intervals without discontinuous wall-clock corrections. Abdullah's runner supplies the elapsed milliseconds.
12. **When exactly does the deadline expire?** At or beyond the configured value: 249 ms is allowed for a 250 ms limit; 250 ms requests termination.
13. **Who kills and reaps the child?** Abdullah's runner. The policy hook only reports whether the deadline expired.
14. **Why check `waited` before a status macro?** Until a wait succeeded, the raw status is not valid evidence of the child's termination.
15. **How is normal exit different from signal termination?** Use `WIFEXITED` then `WEXITSTATUS` for an exit code; use `WIFSIGNALED` then `WTERMSIG` for a signal.
16. **Does exit code 127 always mean Internal Error?** No. A program can return 127 itself, which is Runtime Error. A recorded exec/setup OS error makes the result Internal Error.
17. **Why use lengths and `memcmp()`?** Output may contain NUL bytes and meaningful whitespace. String trimming or `strcmp` would not implement this exact binary contract.
18. **What happens if the captured output matches but was truncated?** It is Output Limit Exceeded after higher-priority errors; a matching prefix is not the complete answer.
19. **Why is `SIGSEGV` alone insufficient for Memory Limit Exceeded?** An invalid pointer can cause the same signal. After a successful build and valid run checks, the classifier needs the runner's `memory_denied` flag to return `JB_MEMORY_LIMIT`. A segmentation fault alone gives Runtime Error.
20. **What does the resource test prove about usage units?** It compares child `getrusage` with the runner's `wait4` values: CPU is microseconds and Linux peak RSS is KiB. It also checks monotonic elapsed milliseconds separately.

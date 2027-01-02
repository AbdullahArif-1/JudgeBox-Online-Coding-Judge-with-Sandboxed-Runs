#include "judge.h"
#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>

/* These are synthetic Linux wait-status records, not observed child results.
   The separate integration suite exercises statuses returned by the runner. */
#define EXIT_STATUS(code) ((code) << 8)
#define STOP_STATUS(signal_number) (((signal_number) << 8) | 0x7f)
#define CONTINUED_STATUS 0xffff

enum {
    NO_BUILD = 1U << 0, NO_RUN = 1U << 1,
    BUILD_UNWAITED = 1U << 2, RUN_UNWAITED = 1U << 3,
    BUILD_OS_ERROR = 1U << 4, RUN_OS_ERROR = 1U << 5,
    BUILD_TIMEOUT = 1U << 6, RUN_TIMEOUT = 1U << 7,
    DIAGNOSTICS_TRUNCATED = 1U << 8, DIAGNOSTICS_TOO_LONG = 1U << 9,
    OUT_TRUNCATED = 1U << 10, ERR_TRUNCATED = 1U << 11,
    ERR_TOO_LONG = 1U << 12, STDERR_TEXT = 1U << 13,
    LARGE_USAGE = 1U << 14, MEMORY_DENIED = 1U << 15
};

typedef struct {
    const char *name;
    jb_error status;
    int build_status, run_status;
    unsigned flags;
    const unsigned char *out;
    size_t out_len;
    const unsigned char *expected;
    size_t expected_len;
    jb_verdict want;
} verdict_case;

static const unsigned char answer[] = "answer\n";
static const unsigned char binary[] = {'A', 0, 'B', 0xff, '\n'};
static const unsigned char changed_binary[] = {'A', 0, 'C', 0xff, '\n'};
static const unsigned char zero_byte[] = {0};
static unsigned char full[JB_CAPTURE_MAX], changed_full[JB_CAPTURE_MAX];

int main(void)
{
    memset(full, 'x', sizeof(full));
    memcpy(changed_full, full, sizeof(full));
    changed_full[sizeof(changed_full) - 1] = 'y';

    const verdict_case cases[] = {
        /* Hold stdout fixed to isolate which evidence wins. */
        {.name = "compiler exit beats an apparent CPU timeout", .build_status = EXIT_STATUS(1),
         .run_status = SIGXCPU, .want = JB_COMPILE_ERROR},
        {.name = "exact output before CPU signal", .run_status = SIGXCPU,
         .out = answer, .out_len = 7, .expected = answer, .expected_len = 7,
         .want = JB_TIME_LIMIT},
        {.name = "exact output before parent deadline", .flags = RUN_TIMEOUT,
         .run_status = SIGKILL, .out = answer, .out_len = 7, .expected = answer,
         .expected_len = 7, .want = JB_TIME_LIMIT},
        {.name = "allocation denial before kill", .run_status = SIGKILL,
         .flags = MEMORY_DENIED, .want = JB_MEMORY_LIMIT},
        {.name = "allocation denial precedes wall timeout", .run_status = SIGKILL,
         .flags = MEMORY_DENIED | RUN_TIMEOUT, .want = JB_MEMORY_LIMIT},
        {.name = "unwaited run invalidates allocation denial", .run_status = SIGKILL,
         .flags = MEMORY_DENIED | RUN_UNWAITED, .want = JB_INTERNAL_ERROR},
        {.name = "runner OS error precedes allocation denial", .run_status = SIGKILL,
         .flags = MEMORY_DENIED | RUN_OS_ERROR, .want = JB_INTERNAL_ERROR},
        {.name = "failed build precedes allocation denial", .build_status = EXIT_STATUS(1),
         .run_status = SIGKILL, .flags = MEMORY_DENIED, .want = JB_COMPILE_ERROR},
        {.name = "same kill without deadline evidence", .run_status = SIGKILL,
         .out = answer, .out_len = 7, .expected = answer, .expected_len = 7,
         .want = JB_RUNTIME_ERROR},
        {.name = "nonzero exit despite exact output", .run_status = EXIT_STATUS(7),
         .out = answer, .out_len = 7, .expected = answer, .expected_len = 7,
         .want = JB_RUNTIME_ERROR},
        {.name = "empty stdout and NULL empty expected", .want = JB_ACCEPTED},
        {.name = "exact text", .out = answer, .out_len = sizeof(answer) - 1,
         .expected = answer, .expected_len = sizeof(answer) - 1, .want = JB_ACCEPTED},
        {.name = "exact embedded NUL and non-ASCII byte", .out = binary,
         .out_len = sizeof(binary), .expected = binary, .expected_len = sizeof(binary),
         .want = JB_ACCEPTED},
        {.name = "difference after embedded NUL", .out = binary,
         .out_len = sizeof(binary), .expected = changed_binary,
         .expected_len = sizeof(changed_binary), .want = JB_WRONG_ANSWER},
        {.name = "zero byte differs from empty output", .out = zero_byte,
         .out_len = 1, .want = JB_WRONG_ANSWER},
        {.name = "missing output", .expected = answer,
         .expected_len = sizeof(answer) - 1, .want = JB_WRONG_ANSWER},
        {.name = "unexpected output", .out = answer,
         .out_len = sizeof(answer) - 1, .want = JB_WRONG_ANSWER},
        {.name = "missing trailing newline", .out = answer,
         .out_len = sizeof(answer) - 2, .expected = answer,
         .expected_len = sizeof(answer) - 1, .want = JB_WRONG_ANSWER},
        {.name = "extra trailing newline", .out = (const unsigned char *)"answer\n\n",
         .out_len = 8, .expected = answer, .expected_len = sizeof(answer) - 1,
         .want = JB_WRONG_ANSWER},
        {.name = "extra trailing space", .out = (const unsigned char *)"answer \n",
         .out_len = 8, .expected = answer, .expected_len = sizeof(answer) - 1,
         .want = JB_WRONG_ANSWER},
        {.name = "leading space", .out = (const unsigned char *)" answer\n",
         .out_len = 8, .expected = answer, .expected_len = sizeof(answer) - 1,
         .want = JB_WRONG_ANSWER},
        {.name = "tab is not a space", .out = (const unsigned char *)"a\tb\n",
         .out_len = 4, .expected = (const unsigned char *)"a b\n",
         .expected_len = 4, .want = JB_WRONG_ANSWER},
        {.name = "capitalization matters", .out = (const unsigned char *)"Answer\n",
         .out_len = 7, .expected = answer, .expected_len = sizeof(answer) - 1,
         .want = JB_WRONG_ANSWER},
        {.name = "CRLF is not LF", .out = (const unsigned char *)"answer\r\n",
         .out_len = 8, .expected = answer, .expected_len = sizeof(answer) - 1,
         .want = JB_WRONG_ANSWER},
        {.name = "matching whitespace is preserved", .out = (const unsigned char *)" \t\n",
         .out_len = 3, .expected = (const unsigned char *)" \t\n",
         .expected_len = 3, .want = JB_ACCEPTED},
        {.name = "capture boundary exact match", .out = full, .out_len = sizeof(full),
         .expected = full, .expected_len = sizeof(full), .want = JB_ACCEPTED},
        {.name = "capture boundary last byte differs", .out = full,
         .out_len = sizeof(full), .expected = changed_full,
         .expected_len = sizeof(changed_full), .want = JB_WRONG_ANSWER},
        {.name = "capture boundary different lengths", .out = full,
         .out_len = sizeof(full) - 1, .expected = full,
         .expected_len = sizeof(full), .want = JB_WRONG_ANSWER},
        {.name = "stderr text does not change accepted stdout", .flags = STDERR_TEXT,
         .want = JB_ACCEPTED},
        {.name = "invalid API status", .status = JB_INVALID, .want = JB_INTERNAL_ERROR},
        {.name = "system API failure", .status = JB_SYSTEM, .want = JB_INTERNAL_ERROR},
        {.name = "queue-full status is not execution success", .status = JB_FULL,
         .want = JB_INTERNAL_ERROR},
        {.name = "queue-empty status is not execution success", .status = JB_EMPTY,
         .want = JB_INTERNAL_ERROR},
        {.name = "unknown API status", .status = (jb_error)99, .want = JB_INTERNAL_ERROR},
        {.name = "status failure with no results", .status = JB_SYSTEM,
         .flags = NO_BUILD | NO_RUN, .want = JB_INTERNAL_ERROR},
        {.name = "missing compilation result", .flags = NO_BUILD, .want = JB_INTERNAL_ERROR},
        {.name = "NULL nonempty expected", .expected_len = 1, .want = JB_INTERNAL_ERROR},
        {.name = "oversized expected", .expected = full,
         .expected_len = JB_CAPTURE_MAX + 1, .want = JB_INTERNAL_ERROR},
        {.name = "maximum size_t expected length", .expected = full,
         .expected_len = SIZE_MAX, .want = JB_INTERNAL_ERROR},
        {.name = "expected validation precedes failed build", .build_status = EXIT_STATUS(1),
         .expected_len = 1, .want = JB_INTERNAL_ERROR},
        {.name = "compiler infrastructure error", .flags = BUILD_OS_ERROR,
         .want = JB_INTERNAL_ERROR},
        {.name = "compiler infrastructure error precedes compile failure",
         .flags = BUILD_OS_ERROR, .build_status = EXIT_STATUS(1), .want = JB_INTERNAL_ERROR},
        {.name = "compiler status absent", .flags = BUILD_UNWAITED,
         .build_status = EXIT_STATUS(1), .want = JB_INTERNAL_ERROR},
        {.name = "stopped compiler is not complete", .build_status = STOP_STATUS(SIGSTOP),
         .want = JB_INTERNAL_ERROR},
        {.name = "continued compiler is not complete", .build_status = CONTINUED_STATUS,
         .want = JB_INTERNAL_ERROR},
        {.name = "oversized compiler capture", .flags = DIAGNOSTICS_TOO_LONG,
         .want = JB_INTERNAL_ERROR},
        {.name = "failed compiler needs no execution result", .build_status = EXIT_STATUS(1),
         .flags = NO_RUN, .want = JB_COMPILE_ERROR},
        {.name = "compiler exit 255", .build_status = EXIT_STATUS(255),
         .want = JB_COMPILE_ERROR},
        {.name = "compiler signal", .build_status = SIGKILL, .want = JB_COMPILE_ERROR},
        {.name = "compiler SIGXCPU is a build failure", .build_status = SIGXCPU,
         .want = JB_COMPILE_ERROR},
        {.name = "compiler deadline is a build failure", .flags = BUILD_TIMEOUT,
         .want = JB_COMPILE_ERROR},
        {.name = "failed build ignores unused execution", .build_status = EXIT_STATUS(1),
         .flags = RUN_OS_ERROR | RUN_UNWAITED | ERR_TOO_LONG, .out_len = SIZE_MAX,
         .want = JB_COMPILE_ERROR},
        {.name = "failed build with truncated diagnostics", .build_status = EXIT_STATUS(1),
         .flags = DIAGNOSTICS_TRUNCATED, .want = JB_COMPILE_ERROR},
        {.name = "successful build may have truncated diagnostics",
         .flags = DIAGNOSTICS_TRUNCATED, .want = JB_ACCEPTED},
        {.name = "successful build needs execution result", .flags = NO_RUN,
         .want = JB_INTERNAL_ERROR},
        {.name = "runner infrastructure error", .flags = RUN_OS_ERROR,
         .want = JB_INTERNAL_ERROR},
        {.name = "launch error is not submitted-program exit 127",
         .run_status = EXIT_STATUS(127), .flags = RUN_OS_ERROR, .want = JB_INTERNAL_ERROR},
        {.name = "unwaited execution status", .flags = RUN_UNWAITED,
         .run_status = SIGSEGV, .want = JB_INTERNAL_ERROR},
        {.name = "unreaped timeout is an internal failure", .flags = RUN_UNWAITED | RUN_TIMEOUT,
         .want = JB_INTERNAL_ERROR},
        {.name = "stopped execution is not complete", .run_status = STOP_STATUS(SIGSTOP),
         .want = JB_INTERNAL_ERROR},
        {.name = "continued execution is not complete", .run_status = CONTINUED_STATUS,
         .want = JB_INTERNAL_ERROR},
        {.name = "oversized stdout capture", .out_len = JB_CAPTURE_MAX + 1,
         .want = JB_INTERNAL_ERROR},
        {.name = "maximum size_t stdout capture", .out_len = SIZE_MAX,
         .want = JB_INTERNAL_ERROR},
        {.name = "oversized stderr capture", .flags = ERR_TOO_LONG,
         .want = JB_INTERNAL_ERROR},
        {.name = "malformed capture precedes timeout", .flags = RUN_TIMEOUT,
         .out_len = JB_CAPTURE_MAX + 1, .want = JB_INTERNAL_ERROR},
        {.name = "infrastructure error precedes timeout and truncation",
         .flags = RUN_OS_ERROR | RUN_TIMEOUT | OUT_TRUNCATED, .run_status = SIGKILL,
         .want = JB_INTERNAL_ERROR},
        {.name = "nonzero program exit", .run_status = EXIT_STATUS(1), .want = JB_RUNTIME_ERROR},
        {.name = "program exit 255", .run_status = EXIT_STATUS(255), .want = JB_RUNTIME_ERROR},
        {.name = "program exit 127 without launch error", .run_status = EXIT_STATUS(127),
         .want = JB_RUNTIME_ERROR},
        {.name = "SIGSEGV is not proof of MLE", .run_status = SIGSEGV,
         .want = JB_RUNTIME_ERROR},
        {.name = "core-dumping SIGSEGV", .run_status = SIGSEGV | 0x80,
         .want = JB_RUNTIME_ERROR},
        {.name = "unexplained SIGKILL is not proof of TLE or MLE", .run_status = SIGKILL,
         .want = JB_RUNTIME_ERROR},
        {.name = "SIGABRT", .run_status = SIGABRT, .want = JB_RUNTIME_ERROR},
        {.name = "SIGPIPE", .run_status = SIGPIPE, .want = JB_RUNTIME_ERROR},
        {.name = "SIGXCPU identifies CPU time limit", .run_status = SIGXCPU,
         .want = JB_TIME_LIMIT},
        {.name = "wall deadline identifies timeout despite SIGKILL", .run_status = SIGKILL,
         .flags = RUN_TIMEOUT, .want = JB_TIME_LIMIT},
        {.name = "deadline precedes normal exit", .flags = RUN_TIMEOUT, .want = JB_TIME_LIMIT},
        {.name = "deadline precedes nonzero exit", .run_status = EXIT_STATUS(1),
         .flags = RUN_TIMEOUT, .want = JB_TIME_LIMIT},
        {.name = "deadline precedes another signal", .run_status = SIGSEGV,
         .flags = RUN_TIMEOUT, .want = JB_TIME_LIMIT},
        {.name = "deadline precedes truncation", .flags = RUN_TIMEOUT | OUT_TRUNCATED,
         .want = JB_TIME_LIMIT},
        {.name = "SIGXCPU precedes truncation", .run_status = SIGXCPU,
         .flags = OUT_TRUNCATED, .want = JB_TIME_LIMIT},
        {.name = "signal precedes truncation", .run_status = SIGSEGV,
         .flags = OUT_TRUNCATED, .want = JB_RUNTIME_ERROR},
        {.name = "nonzero exit precedes truncation", .run_status = EXIT_STATUS(1),
         .flags = ERR_TRUNCATED, .want = JB_RUNTIME_ERROR},
        {.name = "stdout truncation", .flags = OUT_TRUNCATED, .want = JB_OUTPUT_LIMIT},
        {.name = "stderr truncation", .flags = ERR_TRUNCATED, .want = JB_OUTPUT_LIMIT},
        {.name = "both streams truncated", .flags = OUT_TRUNCATED | ERR_TRUNCATED,
         .want = JB_OUTPUT_LIMIT},
        {.name = "truncation precedes output mismatch", .flags = OUT_TRUNCATED,
         .expected = answer, .expected_len = sizeof(answer) - 1, .want = JB_OUTPUT_LIMIT},
        {.name = "matching captured prefix is still truncated", .flags = OUT_TRUNCATED,
         .out = full, .out_len = sizeof(full), .expected = full,
         .expected_len = sizeof(full), .want = JB_OUTPUT_LIMIT},
        {.name = "high resource measurements alone are not a violation", .flags = LARGE_USAGE,
         .want = JB_ACCEPTED},
        {.name = "high RSS and SIGSEGV are not reliable MLE evidence", .flags = LARGE_USAGE,
         .run_status = SIGSEGV, .want = JB_RUNTIME_ERROR}
    };

    unsigned failures = 0;
    unsigned observed = 0;
    const size_t count = sizeof(cases) / sizeof(cases[0]);
    for (size_t i = 0; i < count; i++) {
        const verdict_case *test = &cases[i];
        jb_compilation build = {0};
        jb_execution run = {0};
        build.process.waited = !(test->flags & BUILD_UNWAITED);
        build.process.wait_status = test->build_status;
        build.process.os_error = test->flags & BUILD_OS_ERROR ? EIO : 0;
        build.process.deadline_expired = !!(test->flags & BUILD_TIMEOUT);
        build.diagnostics.truncated = !!(test->flags & DIAGNOSTICS_TRUNCATED);
        build.diagnostics.len = test->flags & DIAGNOSTICS_TOO_LONG ? JB_CAPTURE_MAX + 1 : 0;
        run.process.waited = !(test->flags & RUN_UNWAITED);
        run.process.wait_status = test->run_status;
        run.process.os_error = test->flags & RUN_OS_ERROR ? EPERM : 0;
        run.process.memory_denied = !!(test->flags & MEMORY_DENIED);
        run.process.deadline_expired = !!(test->flags & RUN_TIMEOUT);
        if (test->flags & LARGE_USAGE) {
            run.process.elapsed_ms = UINT64_MAX;
            run.process.user_us = UINT64_MAX;
            run.process.system_us = UINT64_MAX;
            run.process.max_rss_kib = UINT64_MAX;
        }
        run.out.len = test->out_len;
        run.out.truncated = !!(test->flags & OUT_TRUNCATED);
        run.err.truncated = !!(test->flags & ERR_TRUNCATED);
        run.err.len = test->flags & ERR_TOO_LONG ? JB_CAPTURE_MAX + 1 : 0;
        if (test->flags & STDERR_TEXT) {
            static const unsigned char diagnostic[] = "diagnostic\n";
            run.err.len = sizeof(diagnostic) - 1;
            memcpy(run.err.data, diagnostic, run.err.len);
        }
        if (test->out && test->out_len <= JB_CAPTURE_MAX)
            memcpy(run.out.data, test->out, test->out_len);

        jb_verdict got = jb_classify(test->status, test->flags & NO_BUILD ? NULL : &build,
                                    test->flags & NO_RUN ? NULL : &run,
                                    test->expected, test->expected_len);
        if (got != test->want) {
            fprintf(stderr, "FAIL verdict case %zu (%s): expected %d, got %d\n",
                    i + 1, test->name, (int)test->want, (int)got);
            failures++;
        }
        if ((unsigned)got <= JB_INTERNAL_ERROR) observed |= 1U << (unsigned)got;
    }
    const unsigned supported = (1U << (JB_INTERNAL_ERROR + 1)) - 1;
    if (observed != supported) {
        fprintf(stderr, "FAIL verdict coverage: expected mask %#x, got %#x\n", supported, observed);
        failures++;
    }
    if (failures) return 1;
    printf("PASS verdict table: %zu synthetic cases; all 8 supported verdicts\n", count);
    return 0;
}

#include "judge.h"
#include <signal.h>
#include <stdio.h>

/* Synthetic Linux wait statuses. No signals are actually sent. */
static int check_status(int status, jb_verdict execution)
{
    const jb_compilation good = {.process.waited = 1};
    const jb_compilation failed = {.process = {.waited = 1, .wait_status = status}};
    jb_execution run = {.process = {.waited = 1, .wait_status = status}};

    /* The same raw status has different meanings at different stages. */
    if (jb_classify(JB_OK, &failed, NULL, NULL, 0) != JB_COMPILE_ERROR) {
        fprintf(stderr, "FAIL compiler status %#x\n", status);
        return 1;
    }
    if (jb_classify(JB_OK, &good, &run, NULL, 0) != execution) {
        fprintf(stderr, "FAIL execution status %#x, expected verdict %d\n", status, execution);
        return 1;
    }

    run.out.truncated = 1;
    if (jb_classify(JB_OK, &good, &run, NULL, 0) != execution) {
        fprintf(stderr, "FAIL truncation masked execution status %#x\n", status);
        return 1;
    }
    run.process.waited = 0;
    if (jb_classify(JB_OK, &good, &run, NULL, 0) != JB_INTERNAL_ERROR) {
        fprintf(stderr, "FAIL unwaited status %#x was trusted\n", status);
        return 1;
    }
    return 0;
}

int main(void)
{
    /* A normal exit code equal to a signal number is still an exit code. */
    for (int code = 1; code <= 255; ++code)
        if (check_status(code << 8, JB_RUNTIME_ERROR)) return 1;

    static const int signals[] = {SIGABRT, SIGFPE, SIGILL, SIGSEGV, SIGXCPU};
    const size_t count = sizeof(signals) / sizeof(signals[0]);
    for (size_t i = 0; i < count; ++i) {
        int sig = signals[i];
        jb_verdict want = sig == SIGXCPU ? JB_TIME_LIMIT : JB_RUNTIME_ERROR;
        /* Bit 7 records a core dump and must not change the signal number. */
        if (check_status(sig, want) || check_status(sig | 0x80, want)) return 1;
    }
    printf("PASS wait statuses: 255 nonzero exits and %zu signals with and without core dumps\n",
           count);
    return 0;
}

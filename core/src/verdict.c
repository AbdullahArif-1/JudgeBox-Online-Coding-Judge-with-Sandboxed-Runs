#include "judge.h"
#include <signal.h>
#include <string.h>
#include <sys/wait.h>

static int has_terminal_status(const jb_process *process)
{
    /* A stopped child is not finished, and an unwaited status is not evidence. */
    return process->waited &&
           (WIFEXITED(process->wait_status) || WIFSIGNALED(process->wait_status));
}

jb_verdict jb_classify(jb_error status, const jb_compilation *build,
                       const jb_execution *run, const unsigned char *expected,
                       size_t expected_len)
{
    /* Invalid judge inputs and infrastructure failures take precedence. */
    if (status != JB_OK || !build || expected_len > JB_CAPTURE_MAX ||
        (expected_len && !expected) || build->process.os_error ||
        build->diagnostics.len > JB_CAPTURE_MAX ||
        !has_terminal_status(&build->process)) return JB_INTERNAL_ERROR;

    /* A failed compiler has no execution result to inspect. Compiler timeouts
       and signals describe a failed build, not submitted-program CPU usage. */
    if (build->process.deadline_expired ||
        !WIFEXITED(build->process.wait_status) ||
        WEXITSTATUS(build->process.wait_status) != 0) return JB_COMPILE_ERROR;

    if (!run || run->process.os_error || run->out.len > JB_CAPTURE_MAX ||
        run->err.len > JB_CAPTURE_MAX ||
        !has_terminal_status(&run->process)) return JB_INTERNAL_ERROR;

    /* Execution precedence: wall deadline / SIGXCPU, other abnormal exits,
       either stream's truncation, byte mismatch, then acceptance. */
    /* Only the parent can tell us its deadline caused a SIGKILL. */
    if (run->process.deadline_expired) return JB_TIME_LIMIT;
    if (WIFSIGNALED(run->process.wait_status)) {
        if (WTERMSIG(run->process.wait_status) == SIGXCPU) return JB_TIME_LIMIT;
        /* SIGKILL/SIGSEGV and peak RSS do not prove RLIMIT_AS exhaustion.
           The current interface has no reliable evidence for JB_MEMORY_LIMIT. */
        return JB_RUNTIME_ERROR;
    }
    if (WEXITSTATUS(run->process.wait_status) != 0) return JB_RUNTIME_ERROR;
    if (run->out.truncated || run->err.truncated) return JB_OUTPUT_LIMIT;

    /* No whitespace normalization: lengths and every byte, including NUL,
       are significant. Avoid passing NULL to memcmp for an empty answer. */
    if (run->out.len != expected_len ||
        (expected_len && memcmp(run->out.data, expected, expected_len)))
        return JB_WRONG_ANSWER;
    return JB_ACCEPTED;
}

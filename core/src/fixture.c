#include "transport.h"
#include "engine_internal.h"
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <unistd.h>

/* Only the daemon operator selects a registry directory. Workers inherit it. */
jb_error jb_execute_fixture(const jb_job *job, jb_response *response)
{
    const char *name = job->fixture_id == 1 ? "echo.c" : "echo.cpp";
    char *source = realpath(name, NULL);
    jb_compilation build = {0};
    const jb_policy policy = {jb_apply_limits, jb_deadline_expired};
    *response = (jb_response){.id = job->id};
    char output[JB_PATH_MAX];
    const char *root = getenv("TMPDIR");
    int len = root ? snprintf(output, sizeof(output), "%s/program-%ld", root, (long)getpid()) : -1;
    if (len < 0 || (size_t)len >= sizeof(output)) { free(source); return JB_SYSTEM; }
    jb_error rc = source ? jb_compile_to(job->language, source, output, &build) : JB_SYSTEM;
    free(source);
    jb_execution *run = &response->execution;
    if (rc == JB_OK && build.program[0]) {
        rc = jb_run(build.program, job->input, job->input_len, &job->limits, &policy, run);
    }
    static const unsigned char expected[] = "JudgeBox\n";
    response->verdict = jb_classify(rc, &build, run, expected, sizeof(expected) - 1);
    if (response->verdict == JB_COMPILE_ERROR) run->err = build.diagnostics;
    if (unlink(output) < 0 && errno != ENOENT) return JB_SYSTEM;
    return rc;
}

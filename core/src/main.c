#include "transport.h"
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
    jb_error rc = source ? jb_compile(job->language, source, &build) : JB_SYSTEM;
    free(source);
    jb_execution *run = &response->execution;
    if (rc == JB_OK && build.program[0]) {
        rc = jb_run(build.program, job->input, job->input_len, &job->limits, &policy, run);
    }
    static const unsigned char expected[] = "JudgeBox\n";
    response->verdict = jb_classify(rc, &build, run, expected, sizeof(expected) - 1);
    if (response->verdict == JB_COMPILE_ERROR) run->err = build.diagnostics;
    if (jb_dispose_program(&build) != JB_OK) return JB_SYSTEM;
    return rc;
}

int main(int argc, char **argv)
{
    if (argc > 2) { fprintf(stderr, "Usage: %s [trusted-fixture-directory]\n", argv[0]); return 2; }
    if (chdir(argc == 2 ? argv[1] : "examples") < 0) { perror("fixture directory"); return 1; }
    return jb_serve();
}

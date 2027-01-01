#include "transport.h"
#include "engine_internal.h"
#include <arpa/inet.h>
#include <dirent.h>
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/wait.h>

struct example {
    uint32_t in_len, out_len;
    const unsigned char *input, *expected;
};

static int cases(const jb_job *job, struct example tests[8])
{
    size_t at = 0;
    int count = 0;
    while (at < job->input_len) {
        if (count == 8 || job->input_len - at < 8) return -1;
        uint32_t sizes[2];
        memcpy(sizes, job->input + at, 8);
        at += 8;
        struct example *t = &tests[count++];
        t->in_len = ntohl(sizes[0]);
        t->out_len = ntohl(sizes[1]);
        if (t->in_len > JB_INPUT_MAX || t->out_len > JB_CAPTURE_MAX ||
            t->in_len + t->out_len > job->input_len - at) return -1;
        t->input = job->input + at;
        t->expected = t->input + t->in_len;
        at += t->in_len + t->out_len;
    }
    return count;
}

/* Landlock permits creation of regular files only, in this fresh directory. */
static int cleanup(const char *path)
{
    DIR *dir = opendir(path);
    if (!dir) return -1;
    int error = 0;
    struct dirent *entry;
    while ((entry = readdir(dir))) {
        if (!strcmp(entry->d_name, ".") || !strcmp(entry->d_name, "..")) continue;
        if (unlinkat(dirfd(dir), entry->d_name, 0)) error = 1;
    }
    if (closedir(dir) || rmdir(path)) error = 1;
    return error;
}

jb_error jb_submit(const jb_job *job, jb_response *response)
{
    struct example tests[8];
    int count = cases(job, tests);
    if (count < 1 || !job->source_len) return JB_INVALID;
    /* This path is a private, size-limited, executable tmpfs in the judge. */
    char directory[] = "/scratch/job-XXXXXX";
    if (!mkdtemp(directory)) return JB_SYSTEM;
    jb_compilation build = {0};
    snprintf(build.program, sizeof(build.program), "%s/program", directory);
    int cpp = job->language == JB_CPP;
    char *argv[] = {cpp ? "/usr/bin/g++" : "/usr/bin/gcc",
                    cpp ? "-std=c++17" : "-std=c17", "-static", "-fmax-errors=5",
                    "-x", cpp ? "c++" : "c", "-", "-o", build.program, NULL};
    const jb_policy policy = {jb_apply_limits, jb_deadline_expired};
    const jb_limits limits = {.cpu_sec = 5, .memory_kib = 524288, .wall_ms = 8000};
    jb_command compile = {
        .argv = argv, .input = job->source, .input_len = job->source_len,
        .out = &build.diagnostics, .process = &build.process, .limits = &limits,
        .policy = &policy, .isolate = jb_isolate_build, .path = directory
    };
    jb_error rc = jb_execute(&compile);
    jb_execution *run = &response->execution;
    if (rc == JB_OK && WIFEXITED(build.process.wait_status) && !WEXITSTATUS(build.process.wait_status)) {
        jb_capture example_out = {0}, example_err = {0};
        for (int i = 0; i < count; ++i) {
            *run = (jb_execution){0};
            char *args[] = {build.program, NULL};
            jb_command execute = {
                .argv = args, .input = tests[i].input, .input_len = tests[i].in_len,
                .out = &run->out, .err = &run->err, .process = &run->process,
                .limits = &job->limits, .policy = &policy, .isolate = jb_isolate_run,
                .path = build.program, .trace_memory = 1
            };
            rc = jb_execute(&execute);
            response->verdict = jb_classify(rc, &build, run, tests[i].expected, tests[i].out_len);
            /* Never return either stream from a hidden case, even on failure. */
            if (i == 0) {
                example_out = run->out;
                example_err = run->err;
            } else {
                run->out = example_out;
                run->err = example_err;
            }
            if (response->verdict != JB_ACCEPTED) break;
        }
    } else {
        response->verdict = jb_classify(rc, &build, NULL, NULL, 0);
        if (rc == JB_OK) run->err = build.diagnostics;
        else run->process.os_error = build.process.os_error;
    }
    if (cleanup(directory)) return JB_SYSTEM;
    return rc;
}

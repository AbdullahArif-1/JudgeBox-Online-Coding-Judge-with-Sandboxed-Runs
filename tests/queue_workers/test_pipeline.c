#include "judge.h"

#include <assert.h>
#include <errno.h>
#include <stdio.h>
#include <string.h>
#include <sys/wait.h>

static char fixtures[2][JB_PATH_MAX];

static jb_error judge_echo(const jb_job *job, jb_response *response)
{
    jb_compilation build;
    jb_error status = jb_compile(job->language, fixtures[job->fixture_id - 1], &build);
    const jb_execution *execution = NULL;
    if (status == JB_OK && build.program[0]) {
        const jb_policy policy = {jb_apply_limits, jb_deadline_expired};
        execution = &response->execution;
        status = jb_run(build.program, job->input, job->input_len, &job->limits,
                        &policy, &response->execution);
    }

    if (jb_dispose_program(&build) != JB_OK)
        status = JB_SYSTEM;
    response->verdict = jb_classify(status, &build, execution, job->input, job->input_len);
    return status;
}

int main(int argc, char **argv)
{
    assert(argc == 2);
    int size = snprintf(fixtures[0], sizeof(fixtures[0]), "%s/echo.c", argv[1]);
    assert(size > 0 && (size_t)size < sizeof(fixtures[0]));
    size = snprintf(fixtures[1], sizeof(fixtures[1]), "%s/echo.cpp", argv[1]);
    assert(size > 0 && (size_t)size < sizeof(fixtures[1]));

    jb_queue *queue;
    jb_pool *pool;
    assert(jb_queue_create(2, &queue) == JB_OK);
    assert(jb_pool_start(2, judge_echo, &pool) == JB_OK);

    const unsigned char input[] = {'j', 0, 'b', '\n'};
    for (uint16_t fixture = 1; fixture <= 2; ++fixture) {
        jb_job job = {
            .id = 1000U + fixture, .fixture_id = fixture,
            .language = fixture == 1 ? JB_C : JB_CPP,
            .limits = {.cpu_sec = 2, .memory_kib = 131072, .wall_ms = 2000},
            .input_len = sizeof(input)
        };
        memcpy(job.input, input, sizeof(input));
        assert(jb_queue_push(queue, &job) == JB_OK);
    }

    jb_job job;
    for (size_t index = 0; index < 2; ++index) {
        assert(jb_queue_pop(queue, &job) == JB_OK && job.id == 1001 + index);
        assert(jb_pool_submit(pool, &job) == JB_OK);
    }

    unsigned seen = 0;
    jb_response response;
    for (size_t index = 0; index < 2; ++index) {
        assert(jb_pool_collect(pool, &response) == JB_OK);
        assert(response.id >= 1001 && response.id <= 1002);
        unsigned bit = 1U << (response.id - 1001);
        assert(!(seen & bit));
        seen |= bit;
        assert(response.verdict == JB_ACCEPTED);
        assert(response.execution.process.waited && !response.execution.process.deadline_expired);
        assert(response.execution.out.len == sizeof(input));
        assert(memcmp(response.execution.out.data, input, sizeof(input)) == 0);
        assert(response.execution.err.len == 0);
    }
    assert(jb_pool_collect(pool, &response) == JB_EMPTY);
    jb_queue_destroy(queue);
    assert(jb_pool_stop(pool) == JB_OK);
    assert(waitpid(-1, NULL, WNOHANG) == -1 && errno == ECHILD);
    puts("PASS FIFO through C and C++ workers, compiler, runner, resource hooks and verdict");
    return 0;
}

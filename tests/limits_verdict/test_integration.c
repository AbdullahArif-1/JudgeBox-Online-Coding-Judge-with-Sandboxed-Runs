#include "judge.h"
#include <dirent.h>
#include <errno.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define CHECK(condition) do { if (!(condition)) { \
    fprintf(stderr, "%s:%d: %s (errno=%d)\n", __FILE__, __LINE__, #condition, errno); \
    exit(EXIT_FAILURE); } } while (0)

static jb_compilation built, rejected;
static const jb_policy policy = {.child_setup = jb_apply_limits, .expired = jb_deadline_expired};
static const jb_limits normal_limits = {.cpu_sec = 2, .memory_kib = 65536, .wall_ms = 1000};
static unsigned groups;

static void cleanup(void)
{
    jb_error built_status = jb_dispose_program(&built);
    jb_error rejected_status = jb_dispose_program(&rejected);
    if (built_status != JB_OK || rejected_status != JB_OK)
        fputs("FAIL: compiler workspace cleanup\n", stderr);
}

static void passed(const char *description)
{
    groups++;
    printf("PASS integration: %s\n", description);
    /* ECHILD confirms the runner reaped every direct child. */
    CHECK(waitpid(-1, NULL, WNOHANG) == -1 && errno == ECHILD);
}

static int descriptor_count(void)
{
    DIR *directory = opendir("/proc/self/fd");
    CHECK(directory != NULL);
    int count = 0;
    while (readdir(directory)) count++;
    CHECK(closedir(directory) == 0);
    return count;
}

static uint64_t milliseconds(void)
{
    struct timespec now;
    CHECK(clock_gettime(CLOCK_MONOTONIC, &now) == 0);
    return (uint64_t)now.tv_sec * 1000 + (uint64_t)now.tv_nsec / 1000000;
}

static jb_execution run_input(const unsigned char *input, size_t length, const jb_limits *limits)
{
    jb_execution result;
    CHECK(jb_run(built.program, input, length, limits, &policy, &result) == JB_OK);
    CHECK(result.process.waited && result.process.os_error == 0);
    return result;
}

static jb_execution run_mode(unsigned char mode, const jb_limits *limits)
{
    return run_input(&mode, 1, limits);
}

static void expect_exit(const jb_execution *result, int code)
{
    CHECK(result->process.waited && WIFEXITED(result->process.wait_status));
    CHECK(WEXITSTATUS(result->process.wait_status) == code);
}

static void output_and_status(void)
{
    jb_execution result = run_mode('N', &normal_limits);
    expect_exit(&result, 0);
    CHECK(!result.process.deadline_expired);
    CHECK(jb_classify(JB_OK, &built, &result, (const unsigned char *)"ok\n", 3) == JB_ACCEPTED);
    CHECK(jb_classify(JB_OK, &built, &result, (const unsigned char *)"ok", 2) == JB_WRONG_ANSWER);
    CHECK(jb_classify(JB_OK, &built, &result, (const unsigned char *)"ok \n", 4) == JB_WRONG_ANSWER);
    passed("fast success, trailing newline and extra-space comparisons");

    const unsigned char input[] = {'E', 'A', 0, 'B', '\n', 0xff};
    result = run_input(input, sizeof(input), &normal_limits);
    CHECK(result.out.len == sizeof(input) - 1);
    CHECK(jb_classify(JB_OK, &built, &result, input + 1, sizeof(input) - 1) == JB_ACCEPTED);
    const unsigned char mismatch[] = {'A', 0, 'C', '\n', 0xff};
    CHECK(jb_classify(JB_OK, &built, &result, mismatch, sizeof(mismatch)) == JB_WRONG_ANSWER);
    passed("equal length, one changed byte after NUL gives Wrong Answer");
    passed("embedded NUL and non-ASCII bytes remain length-delimited");

    result = run_input(NULL, 0, &normal_limits);
    CHECK(jb_classify(JB_OK, &built, &result, NULL, 0) == JB_ACCEPTED);
    passed("empty stdin and empty expected output");

    unsigned char boundary[JB_CAPTURE_MAX + 1];
    boundary[0] = 'E';
    for (size_t i = 1; i < sizeof(boundary); i++) boundary[i] = (unsigned char)i;
    result = run_input(boundary, sizeof(boundary), &normal_limits);
    CHECK(result.out.len == JB_CAPTURE_MAX && !result.out.truncated);
    CHECK(jb_classify(JB_OK, &built, &result, boundary + 1, JB_CAPTURE_MAX) == JB_ACCEPTED);
    passed("exact 4096-byte capture boundary");

    unsigned char expected[JB_CAPTURE_MAX];
    memcpy(expected, boundary + 1, sizeof(expected));
    expected[sizeof(expected) - 1] ^= 1;
    CHECK(jb_classify(JB_OK, &built, &result, expected, sizeof(expected)) == JB_WRONG_ANSWER);
    passed("only the last byte differs at 4096 bytes: Wrong Answer");

    result = run_mode('R', &normal_limits);
    expect_exit(&result, 7);
    CHECK(jb_classify(JB_OK, &built, &result, NULL, 0) == JB_RUNTIME_ERROR);
    result = run_mode('S', &normal_limits);
    CHECK(WIFSIGNALED(result.process.wait_status) && WTERMSIG(result.process.wait_status) == SIGTERM);
    CHECK(jb_classify(JB_OK, &built, &result, NULL, 0) == JB_RUNTIME_ERROR);
    passed("nonzero exit and signal termination are runtime errors");

    result = run_mode('O', &normal_limits);
    expect_exit(&result, 0);
    CHECK(result.out.len == JB_CAPTURE_MAX && result.out.truncated);
    CHECK(jb_classify(JB_OK, &built, &result, NULL, 0) == JB_OUTPUT_LIMIT);
    memset(expected, 'x', sizeof(expected));
    CHECK(memcmp(result.out.data, expected, sizeof(expected)) == 0);
    CHECK(jb_classify(JB_OK, &built, &result, expected, sizeof(expected)) == JB_OUTPUT_LIMIT);
    passed("4097 bytes with a matching 4096-byte prefix: Output Limit Exceeded");

    result = run_mode('D', &normal_limits);
    expect_exit(&result, 0);
    CHECK(result.err.len == JB_CAPTURE_MAX && result.err.truncated);
    CHECK(jb_classify(JB_OK, &built, &result, NULL, 0) == JB_OUTPUT_LIMIT);
    passed("stdout and stderr truncation are output-limit evidence");
}

static void resource_and_deadline(void)
{
    jb_limits limits = normal_limits;
    limits.cpu_sec = 1;
    limits.wall_ms = 7000;
    jb_execution result = run_mode('C', &limits);
    CHECK(!result.process.deadline_expired);
    CHECK(WIFSIGNALED(result.process.wait_status) && WTERMSIG(result.process.wait_status) == SIGXCPU);
    CHECK(jb_classify(JB_OK, &built, &result, NULL, 0) == JB_TIME_LIMIT);
    uint64_t cpu_us = result.process.user_us + result.process.system_us;
    CHECK(cpu_us >= 800000 && cpu_us <= 3000000);
    printf("  CPU evidence: elapsed_ms=%llu user_us=%llu system_us=%llu max_rss_kib=%llu\n",
           (unsigned long long)result.process.elapsed_ms,
           (unsigned long long)result.process.user_us,
           (unsigned long long)result.process.system_us,
           (unsigned long long)result.process.max_rss_kib);
    passed("real CPU enforcement produces a time-limit verdict and microsecond accounting");

    limits = normal_limits;
    limits.wall_ms = 60;
    uint64_t start = milliseconds();
    result = run_mode('W', &limits);
    uint64_t outside_ms = milliseconds() - start;
    CHECK(result.process.deadline_expired);
    CHECK(WIFSIGNALED(result.process.wait_status) && WTERMSIG(result.process.wait_status) == SIGKILL);
    CHECK(result.process.elapsed_ms >= 60 && result.process.elapsed_ms <= outside_ms + 1);
    CHECK(outside_ms <= result.process.elapsed_ms + 2000);
    CHECK(jb_classify(JB_OK, &built, &result, NULL, 0) == JB_TIME_LIMIT);
    printf("  Wall evidence: elapsed_ms=%llu outer_ms=%llu CPU_us=%llu\n",
           (unsigned long long)result.process.elapsed_ms, (unsigned long long)outside_ms,
           (unsigned long long)(result.process.user_us + result.process.system_us));
    passed("sleeping child reaches the 60 ms monotonic wall deadline and is reaped");

    /* Reuse the same compiled program and policy immediately after the kill. */
    result = run_mode('N', &normal_limits);
    expect_exit(&result, 0);
    CHECK(!result.process.deadline_expired);
    CHECK(jb_classify(JB_OK, &built, &result, (const unsigned char *)"ok\n", 3) == JB_ACCEPTED);
    printf("  Recovery evidence: exit=0 elapsed_ms=%llu CPU_us=%llu max_rss_kib=%llu\n",
           (unsigned long long)result.process.elapsed_ms,
           (unsigned long long)(result.process.user_us + result.process.system_us),
           (unsigned long long)result.process.max_rss_kib);
    passed("normal job accepted immediately after wall deadline");

    result = run_mode('W', &normal_limits);
    expect_exit(&result, 0);
    CHECK(!result.process.deadline_expired && result.process.elapsed_ms >= 250);
    CHECK(jb_classify(JB_OK, &built, &result, (const unsigned char *)"awake\n", 6) == JB_ACCEPTED);
    limits.wall_ms = 0;
    result = run_mode('W', &limits);
    expect_exit(&result, 0);
    CHECK(!result.process.deadline_expired);
    passed("same sleeping fixture completes with a larger or disabled wall deadline");

    limits = normal_limits;
    limits.memory_kib = 32768;
    result = run_mode('A', &limits);
    expect_exit(&result, 0);
    CHECK(jb_classify(JB_OK, &built, &result, (const unsigned char *)"ENOMEM\n", 7) == JB_ACCEPTED);
    passed("handled address-space allocation failure is judged by actual output, without guessing MLE");

    result = run_mode('L', &normal_limits);
    expect_exit(&result, 0);
    passed("runner calls the real limits hook before exec");

    result = run_mode('U', &normal_limits);
    expect_exit(&result, 0);
    char report[128];
    CHECK(result.out.len < sizeof(report) && !result.out.truncated);
    memcpy(report, result.out.data, result.out.len);
    report[result.out.len] = '\0';
    unsigned long long self_user_us, self_system_us, self_rss_kib;
    CHECK(sscanf(report, "%llu %llu %llu", &self_user_us, &self_system_us, &self_rss_kib) == 3);
    CHECK(result.process.user_us >= self_user_us && result.process.system_us >= self_system_us);
    CHECK(self_rss_kib > 0 && result.process.max_rss_kib >= self_rss_kib);
    printf("  Usage evidence: self=(%llu,%llu,%llu) wait4=(%llu,%llu,%llu), units=(us,us,KiB)\n",
           self_user_us, self_system_us, self_rss_kib,
           (unsigned long long)result.process.user_us,
           (unsigned long long)result.process.system_us,
           (unsigned long long)result.process.max_rss_kib);
    passed("wait4 CPU and peak RSS agree with child getrusage in the documented units");
}

static int deny_setup(const jb_limits *limits)
{
    (void)limits;
    return EPERM; /* Deliberate fixture: test the runner's infrastructure error channel. */
}

static void failures(const char *fixture_dir)
{
    jb_execution result;
    jb_policy denied = {.child_setup = deny_setup, .expired = jb_deadline_expired};
    jb_error status = jb_run(built.program, NULL, 0, &normal_limits, &denied, &result);
    CHECK(status == JB_SYSTEM && result.process.os_error == EPERM && result.process.waited);
    CHECK(jb_classify(status, &built, &result, NULL, 0) == JB_INTERNAL_ERROR);
    CHECK(result.out.len == 0 && result.err.len == 0);
    passed("injected child-setup failure is an internal error and skips execution");

    char missing[JB_PATH_MAX];
    int length = snprintf(missing, sizeof(missing), "%s.missing", built.program);
    CHECK(length > 0 && (size_t)length < sizeof(missing));
    status = jb_run(missing, NULL, 0, &normal_limits, &policy, &result);
    CHECK(status == JB_SYSTEM && result.process.os_error == ENOENT && result.process.waited);
    CHECK(jb_classify(status, &built, &result, NULL, 0) == JB_INTERNAL_ERROR);
    passed("real exec failure is an internal error");

    char invalid[JB_PATH_MAX];
    length = snprintf(invalid, sizeof(invalid), "%s/invalid.c", fixture_dir);
    CHECK(length > 0 && (size_t)length < sizeof(invalid));
    status = jb_compile(JB_C, invalid, &rejected);
    CHECK(status == JB_OK && rejected.process.waited && WIFEXITED(rejected.process.wait_status));
    CHECK(WEXITSTATUS(rejected.process.wait_status) != 0 && rejected.diagnostics.len > 0);
    CHECK(jb_classify(status, &rejected, NULL, NULL, 0) == JB_COMPILE_ERROR);
    CHECK(jb_dispose_program(&rejected) == JB_OK);
    passed("real compiler rejection is a compilation error and needs no run result");
}

int main(int argc, char **argv)
{
    CHECK(argc == 2 && argv[1][0] == '/');
    CHECK(atexit(cleanup) == 0);
    int baseline = descriptor_count();
    char source[JB_PATH_MAX];
    int length = snprintf(source, sizeof(source), "%s/probe.c", argv[1]);
    CHECK(length > 0 && (size_t)length < sizeof(source));
    CHECK(jb_compile(JB_C, source, &built) == JB_OK);
    CHECK(built.process.waited && WIFEXITED(built.process.wait_status));
    CHECK(WEXITSTATUS(built.process.wait_status) == 0 && built.program[0]);

    output_and_status();
    resource_and_deadline();
    failures(argv[1]);
    CHECK(jb_dispose_program(&built) == JB_OK);
    CHECK(descriptor_count() == baseline);
    passed("compiler workspace cleanup and descriptor/child baselines");
    printf("PASS compiler/runner integration suite: %u groups\n", groups);
    return 0;
}

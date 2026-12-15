#include "judge.h"
#include <errno.h>
#include <inttypes.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>

/* Link with --wrap=setrlimit. No test changes its own resource limits. */
static struct {
    int count;
    int resource[2];
    struct rlimit values[2];
    int fail_on_call;
    int error;
} calls;

static unsigned int checks;

#define CHECK(condition) do { \
    ++checks; \
    if (!(condition)) { \
        fprintf(stderr, "%s:%d: check failed: %s\n", __FILE__, __LINE__, #condition); \
        exit(EXIT_FAILURE); \
    } \
} while (0)

int __wrap_setrlimit(int resource, const struct rlimit *value)
{
    CHECK(calls.count < 2);
    calls.resource[calls.count] = resource;
    calls.values[calls.count] = *value;
    ++calls.count;
    if (calls.count == calls.fail_on_call) {
        errno = calls.error;
        return -1;
    }
    return 0;
}

static void reset_calls(int fail_on_call, int error)
{
    calls.count = 0;
    calls.fail_on_call = fail_on_call;
    calls.error = error;
    errno = 0;
}

static int native_finite(uint64_t value)
{
    return (uintmax_t)(rlim_t)value == (uintmax_t)value &&
           (rlim_t)value != RLIM_INFINITY;
}

static void test_disabled_and_invalid(void)
{
    reset_calls(0, 0);
    CHECK(jb_apply_limits(NULL) == EINVAL);
    CHECK(calls.count == 0);

    jb_limits limits = {0};
    CHECK(jb_apply_limits(&limits) == 0);
    CHECK(calls.count == 0);

    /* A wall deadline is implemented by the parent hook, never setrlimit. */
    limits.wall_ms = UINT32_MAX;
    CHECK(jb_apply_limits(&limits) == 0);
    CHECK(calls.count == 0);
}

static void test_cpu_and_memory_units(void)
{
    reset_calls(0, 0);
    jb_limits limits = {.cpu_sec = 2};
    CHECK(jb_apply_limits(&limits) == 0);
    CHECK(calls.count == 1);
    CHECK(calls.resource[0] == RLIMIT_CPU);
    CHECK(calls.values[0].rlim_cur == 2);
    CHECK(calls.values[0].rlim_max == 3);

    reset_calls(0, 0);
    limits = (jb_limits){.memory_kib = 64 * 1024};
    CHECK(jb_apply_limits(&limits) == 0);
    CHECK(calls.count == 1);
    CHECK(calls.resource[0] == RLIMIT_AS);
    CHECK(calls.values[0].rlim_cur == 64 * UINT64_C(1024) * 1024);
    CHECK(calls.values[0].rlim_max == calls.values[0].rlim_cur);

    reset_calls(0, 0);
    limits = (jb_limits){.cpu_sec = 1, .memory_kib = 1, .wall_ms = 50};
    CHECK(jb_apply_limits(&limits) == 0);
    CHECK(calls.count == 2);
    CHECK(calls.resource[0] == RLIMIT_CPU);
    CHECK(calls.values[0].rlim_cur == 1);
    CHECK(calls.values[0].rlim_max == 2);
    CHECK(calls.resource[1] == RLIMIT_AS);
    CHECK(calls.values[1].rlim_cur == 1024);
    CHECK(calls.values[1].rlim_max == 1024);
}

static void test_conversion_boundaries(void)
{
    reset_calls(0, 0);
    jb_limits limits = {.cpu_sec = UINT32_MAX};
    uint64_t hard_cpu = (uint64_t)UINT32_MAX + 1;
    int cpu_supported = native_finite(UINT32_MAX) && native_finite(hard_cpu);
    CHECK(jb_apply_limits(&limits) == (cpu_supported ? 0 : EOVERFLOW));
    CHECK(calls.count == (cpu_supported ? 1 : 0));
    if (cpu_supported) {
        CHECK((uint64_t)calls.values[0].rlim_cur == UINT32_MAX);
        CHECK((uint64_t)calls.values[0].rlim_max == hard_cpu);
    }

    reset_calls(0, 0);
    limits = (jb_limits){.memory_kib = UINT32_MAX};
    uint64_t largest_bytes = (uint64_t)UINT32_MAX * 1024;
    int memory_supported = native_finite(largest_bytes);
    CHECK(jb_apply_limits(&limits) == (memory_supported ? 0 : EOVERFLOW));
    CHECK(calls.count == (memory_supported ? 1 : 0));
    if (memory_supported) {
        CHECK((uint64_t)calls.values[0].rlim_cur == largest_bytes);
        CHECK((uint64_t)calls.values[0].rlim_max == largest_bytes);
        CHECK(largest_bytes == UINT64_C(4398046510080));
    }

    /* If the native rlim_t is narrow, invalid AS conversion must be detected
     * before a valid CPU setting can mutate the child's inherited limit. */
    reset_calls(0, 0);
    limits.cpu_sec = 1;
    CHECK(jb_apply_limits(&limits) == (memory_supported ? 0 : EOVERFLOW));
    CHECK(calls.count == (memory_supported ? 2 : 0));

    /* On 32-bit rlim_t, UINT32_MAX is commonly RLIM_INFINITY. This additional
     * boundary checks that a finite CPU soft limit cannot use that hard value. */
    reset_calls(0, 0);
    limits = (jb_limits){.cpu_sec = UINT32_MAX - 1};
    int cpu_edge_supported = native_finite(UINT32_MAX - 1) && native_finite(UINT32_MAX);
    CHECK(jb_apply_limits(&limits) == (cpu_edge_supported ? 0 : EOVERFLOW));
    CHECK(calls.count == (cpu_edge_supported ? 1 : 0));

    printf("limits: uint32 maxima CPU=%s, AS=%s on this rlim_t\n",
           cpu_supported ? "finite" : "rejected", memory_supported ? "finite" : "rejected");
}

static void test_system_call_failures(void)
{
    jb_limits limits = {.cpu_sec = 1, .memory_kib = 64 * 1024};
    reset_calls(1, EPERM);
    CHECK(jb_apply_limits(&limits) == EPERM);
    CHECK(calls.count == 1);
    CHECK(calls.resource[0] == RLIMIT_CPU);

    reset_calls(2, EINVAL);
    CHECK(jb_apply_limits(&limits) == EINVAL);
    CHECK(calls.count == 2);
    CHECK(calls.resource[1] == RLIMIT_AS);

    reset_calls(1, ENOMEM);
    limits.cpu_sec = 0;
    CHECK(jb_apply_limits(&limits) == ENOMEM);
    CHECK(calls.count == 1);
    CHECK(calls.resource[0] == RLIMIT_AS);
}

static void test_deadlines(void)
{
    reset_calls(0, 0);
    struct deadline_case {
        uint32_t wall_ms;
        uint64_t elapsed_ms;
        int expected;
    };
    static const struct deadline_case cases[] = {
        {0, 0, 0},
        {0, UINT64_MAX, 0},
        {1, 0, 0},
        {1, 1, 1},
        {1, 2, 1},
        {250, 249, 0},
        {250, 250, 1},
        {250, 251, 1},
        {UINT32_MAX, (uint64_t)UINT32_MAX - 1, 0},
        {UINT32_MAX, UINT32_MAX, 1},
        {UINT32_MAX, (uint64_t)UINT32_MAX + 1, 1},
        {UINT32_MAX, UINT64_MAX, 1}
    };

    CHECK(jb_deadline_expired(NULL, 0) != 0);
    CHECK(jb_deadline_expired(NULL, UINT64_MAX) != 0);
    for (size_t i = 0; i < sizeof(cases) / sizeof(cases[0]); ++i) {
        jb_limits limits = {.wall_ms = cases[i].wall_ms};
        CHECK(jb_deadline_expired(&limits, cases[i].elapsed_ms) == cases[i].expected);
    }
    CHECK(calls.count == 0); /* The deadline hook makes no setrlimit call. */
}

int main(void)
{
    test_disabled_and_invalid();
    test_cpu_and_memory_units();
    test_conversion_boundaries();
    test_system_call_failures();
    test_deadlines();
    printf("PASS: resource policy and deadline tests (%u checks)\n", checks);
    return 0;
}

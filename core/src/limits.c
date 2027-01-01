#include "judge.h"
#include <errno.h>
#include <stdint.h>
#include <sys/resource.h>

/* Reject truncation and RLIM_INFINITY: every enabled limit must stay finite. */
static int finite_limit(uint64_t value, rlim_t *result)
{
    rlim_t converted = (rlim_t)value;
    if ((uintmax_t)converted != (uintmax_t)value || converted == RLIM_INFINITY)
        return EOVERFLOW;
    *result = converted;
    return 0;
}

int jb_apply_limits(const jb_limits *limits)
{
    if (!limits) return EINVAL;

    struct rlimit cpu = {0}, memory = {0};
    int error;

    /* Validate everything before changing either inherited resource limit. */
    if (limits->cpu_sec) {
        error = finite_limit(limits->cpu_sec, &cpu.rlim_cur);
        if (error) return error;
        /* SIGXCPU at the soft limit; SIGKILL one CPU second later if ignored. */
        error = finite_limit((uint64_t)limits->cpu_sec + 1, &cpu.rlim_max);
        if (error) return error;
    }
    if (limits->memory_kib) {
        /* Widen before multiplication. RLIMIT_AS bounds address space, not RSS. */
        uint64_t bytes = (uint64_t)limits->memory_kib * 1024;
        error = finite_limit(bytes, &memory.rlim_cur);
        if (error) return error;
        memory.rlim_max = memory.rlim_cur;
    }

    /* Zero leaves the inherited setting untouched; do not try to remove it.
     * Called only in the execution child, before exec. A setup error must make
     * the runner report an infrastructure failure and skip exec, even if the
     * first setrlimit succeeded before the second failed. */
    /* Charge CPU actually consumed across exec. Sleeping uses wall time. */
    if (limits->cpu_sec && setrlimit(RLIMIT_CPU, &cpu) < 0) return errno;
    /* Cap the child's virtual mappings, including heap and shared libraries. */
    if (limits->memory_kib && setrlimit(RLIMIT_AS, &memory) < 0) return errno;
    return 0;
}

int jb_deadline_expired(const jb_limits *limits, uint64_t elapsed_ms)
{
    /* The runner supplies monotonic elapsed milliseconds and owns kill/wait.
     * It rejects NULL limits. Fail closed if the hook is called incorrectly. */
    if (!limits) return 1;
    return limits->wall_ms != 0 && elapsed_ms >= limits->wall_ms;
}

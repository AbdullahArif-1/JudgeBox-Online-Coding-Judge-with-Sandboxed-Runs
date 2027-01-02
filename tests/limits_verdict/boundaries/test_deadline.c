#include "judge.h"
#include <inttypes.h>
#include <stdio.h>

static int check(const jb_limits *limits, uint64_t elapsed, int want)
{
    int got = jb_deadline_expired(limits, elapsed);
    if (got == want) return 0;
    fprintf(stderr, "FAIL wall=%" PRIu32 " elapsed=%" PRIu64 " expected=%d got=%d\n",
            limits->wall_ms, elapsed, want, got);
    return 1;
}

int main(void)
{
    /* CPU and memory settings must not enable or alter a wall deadline. */
    jb_limits limits = {.cpu_sec = 1, .memory_kib = 65536};
    if (check(&limits, 0, 0) || check(&limits, UINT64_MAX, 0)) return 1;

    /* Probe both sides of every power of two, including the sign bit. */
    for (unsigned bit = 0; bit < 32; ++bit) {
        uint32_t wall = UINT32_C(1) << bit;
        limits.wall_ms = wall;
        if (check(&limits, wall - 1, 0) ||
            check(&limits, wall, 1) ||
            check(&limits, (uint64_t)wall + 1, 1) ||
            /* Narrowing elapsed to 32 bits would put it before the deadline. */
            check(&limits, (UINT64_C(1) << 32) + wall - 1, 1))
            return 1;
    }
    puts("PASS deadlines: disabled and all 32 power-of-two boundaries");
    return 0;
}

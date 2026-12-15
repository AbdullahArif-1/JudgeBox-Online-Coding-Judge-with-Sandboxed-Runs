#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif

#include <errno.h>
#include <signal.h>
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/resource.h>
#include <time.h>
#include <unistd.h>

/* Trusted, bounded modes only. This fixture never creates another process. */
static uint64_t nanoseconds(clockid_t clock)
{
    struct timespec value;
    if (clock_gettime(clock, &value) < 0) return 0;
    return (uint64_t)value.tv_sec * 1000000000 + (uint64_t)value.tv_nsec;
}

static int write_all(int fd, const unsigned char *bytes, size_t length)
{
    while (length) {
        ssize_t count = write(fd, bytes, length);
        if (count < 0 && errno == EINTR) continue;
        if (count <= 0) return 90;
        bytes += (size_t)count;
        length -= (size_t)count;
    }
    return 0;
}

static int echo_input(void)
{
    unsigned char bytes[256];
    for (;;) {
        ssize_t count = read(STDIN_FILENO, bytes, sizeof(bytes));
        if (count < 0 && errno == EINTR) continue;
        if (count < 0) return 91;
        if (count == 0) return 0;
        if (write_all(STDOUT_FILENO, bytes, (size_t)count)) return 90;
    }
}

static int burn_cpu(int ignore_soft_limit)
{
    struct sigaction action = {0};
    action.sa_handler = ignore_soft_limit ? SIG_IGN : SIG_DFL;
    sigemptyset(&action.sa_mask);
    if (sigaction(SIGXCPU, &action, NULL) < 0) return 92;
    uint64_t start = nanoseconds(CLOCK_MONOTONIC);
    if (!start) return 92;
    volatile uint32_t value = 1;
    uint64_t now = start;
    while (now - start < 8000000000ULL) {
        for (unsigned i = 0; i < 100000; i++) value = value * 1664525U + 1013904223U;
        now = nanoseconds(CLOCK_MONOTONIC);
        if (!now) return 92;
    }
    return 93;
}

static int allocation_failure(void)
{
    size_t bytes = 128U * 1024U * 1024U;
    void *memory = mmap(NULL, bytes, PROT_READ | PROT_WRITE,
                        MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (memory != MAP_FAILED) {
        if (munmap(memory, bytes) < 0) return 94;
        return 95; /* A 32 MiB address-space cap should deny this mapping. */
    }
    if (errno != ENOMEM) return 96;
    return write_all(STDOUT_FILENO, (const unsigned char *)"ENOMEM\n", 7);
}

static int report_usage(void)
{
    size_t bytes = 4U * 1024U * 1024U;
    unsigned char *memory = mmap(NULL, bytes, PROT_READ | PROT_WRITE,
                                 MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);
    if (memory == MAP_FAILED) return 94;
    for (size_t offset = 0; offset < bytes; offset += 4096) memory[offset] = 1;
    struct rusage usage;
    int status = getrusage(RUSAGE_SELF, &usage);
    if (munmap(memory, bytes) < 0 || status < 0) return 94;
    unsigned long long user_us = (unsigned long long)usage.ru_utime.tv_sec * 1000000
                               + (unsigned long long)usage.ru_utime.tv_usec;
    unsigned long long system_us = (unsigned long long)usage.ru_stime.tv_sec * 1000000
                                 + (unsigned long long)usage.ru_stime.tv_usec;
    if (printf("%llu %llu %ld\n", user_us, system_us, usage.ru_maxrss) < 0) return 90;
    return 0;
}

static int inherited_limits(void)
{
    struct rlimit cpu, memory;
    if (getrlimit(RLIMIT_CPU, &cpu) < 0 || getrlimit(RLIMIT_AS, &memory) < 0) return 97;
    return cpu.rlim_cur == 2 && cpu.rlim_max == 3 &&
           memory.rlim_cur == 64U * 1024U * 1024U &&
           memory.rlim_max == memory.rlim_cur ? 0 : 98;
}

int main(int argc, char **argv)
{
    unsigned char mode = 0;
    if (argc == 2 && argv[1][0] && argv[1][1] == '\0') mode = (unsigned char)argv[1][0];
    else if (argc == 1) {
        ssize_t count;
        do { count = read(STDIN_FILENO, &mode, 1); } while (count < 0 && errno == EINTR);
        if (count < 0) return 91;
        if (count == 0) return 0;
    } else return 99;

    switch (mode) {
    case 'E': return echo_input();
    case 'Z': return 0;
    case 'N': return write_all(STDOUT_FILENO, (const unsigned char *)"ok\n", 3);
    case 'R': return 7;
    case 'S': return raise(SIGTERM) == 0 ? 99 : 92;
    case 'C': return burn_cpu(0);
    case 'K': return burn_cpu(1);
    case 'A': return allocation_failure();
    case 'L': return inherited_limits();
    case 'U': return report_usage();
    case 'W': {
        struct timespec remaining = {.tv_nsec = 300000000};
        while (nanosleep(&remaining, &remaining) < 0) if (errno != EINTR) return 92;
        return write_all(STDOUT_FILENO, (const unsigned char *)"awake\n", 6);
    }
    case 'O':
    case 'D': {
        unsigned char bytes[4097];
        memset(bytes, 'x', sizeof(bytes));
        return write_all(mode == 'O' ? STDOUT_FILENO : STDERR_FILENO, bytes, sizeof(bytes));
    }
    default: return 99;
    }
}

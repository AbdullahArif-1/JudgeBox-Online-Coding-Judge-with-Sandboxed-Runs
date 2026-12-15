#include "judge.h"
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

#define CHECK(condition) do { if (!(condition)) { \
    fprintf(stderr, "%s:%d: %s (errno=%d)\n", __FILE__, __LINE__, #condition, errno); \
    exit(EXIT_FAILURE); } } while (0)

static pid_t active_child = -1;

static void cleanup(void)
{
    if (active_child > 0) {
        kill(active_child, SIGKILL);
        while (waitpid(active_child, NULL, 0) < 0 && errno == EINTR) {}
    }
}

static uint64_t milliseconds(void)
{
    struct timespec now;
    CHECK(clock_gettime(CLOCK_MONOTONIC, &now) == 0);
    return (uint64_t)now.tv_sec * 1000 + (uint64_t)now.tv_nsec / 1000000;
}

static int wait_bounded(pid_t child)
{
    uint64_t start = milliseconds();
    int status;
    for (;;) {
        pid_t got = waitpid(child, &status, WNOHANG);
        if (got == child) { active_child = -1; return status; }
        if (got < 0 && errno == EINTR) continue;
        CHECK(got == 0);
        CHECK(milliseconds() - start < 10000); /* atexit kills and reaps on failure */
        struct timespec pause = {.tv_nsec = 10000000};
        while (nanosleep(&pause, &pause) < 0) CHECK(errno == EINTR);
    }
}

static int execute(const char *fixture, const char *mode, jb_limits limits)
{
    pid_t child = fork();
    CHECK(child >= 0);
    if (child == 0) {
        alarm(9); /* Test-only backstop, independent of the implementation. */
        int quiet = open("/dev/null", O_WRONLY);
        if (quiet < 0 || dup2(quiet, STDOUT_FILENO) < 0) _exit(119);
        if (quiet != STDOUT_FILENO) close(quiet);
        if (jb_apply_limits(&limits) != 0) _exit(120);
        execl(fixture, fixture, mode, (char *)NULL);
        _exit(121);
    }
    active_child = child;
    return wait_bounded(child);
}

static void expect_exit_zero(int status)
{
    CHECK(WIFEXITED(status));
    CHECK(WEXITSTATUS(status) == 0);
}

static void check_disabled_limits(void)
{
    pid_t child = fork();
    CHECK(child >= 0);
    if (child == 0) {
        alarm(3);
        struct rlimit before_cpu, before_as, after_cpu, after_as;
        jb_limits disabled = {0};
        if (getrlimit(RLIMIT_CPU, &before_cpu) < 0 || getrlimit(RLIMIT_AS, &before_as) < 0 ||
            jb_apply_limits(&disabled) != 0 || getrlimit(RLIMIT_CPU, &after_cpu) < 0 ||
            getrlimit(RLIMIT_AS, &after_as) < 0) _exit(122);
        _exit(before_cpu.rlim_cur == after_cpu.rlim_cur &&
              before_cpu.rlim_max == after_cpu.rlim_max &&
              before_as.rlim_cur == after_as.rlim_cur &&
              before_as.rlim_max == after_as.rlim_max ? 0 : 123);
    }
    active_child = child;
    expect_exit_zero(wait_bounded(child));
}

int main(int argc, char **argv)
{
    CHECK(argc == 2 && argv[1][0] == '/');
    CHECK(atexit(cleanup) == 0);
    struct rlimit parent_cpu, parent_as, after_cpu, after_as;
    CHECK(getrlimit(RLIMIT_CPU, &parent_cpu) == 0 && getrlimit(RLIMIT_AS, &parent_as) == 0);

    check_disabled_limits();
    puts("PASS kernel: zero policy preserves inherited limits");
    expect_exit_zero(execute(argv[1], "L", (jb_limits){.cpu_sec = 2, .memory_kib = 65536}));
    puts("PASS kernel: child CPU and KiB limits survive exec");
    expect_exit_zero(execute(argv[1], "A", (jb_limits){.memory_kib = 32768}));
    puts("PASS kernel: RLIMIT_AS makes a controlled 128 MiB mapping fail with ENOMEM");
    int status = execute(argv[1], "C", (jb_limits){.cpu_sec = 1});
    CHECK(WIFSIGNALED(status) && WTERMSIG(status) == SIGXCPU);
    puts("PASS kernel: one-second CPU soft limit delivers SIGXCPU");
    status = execute(argv[1], "K", (jb_limits){.cpu_sec = 1});
    CHECK(WIFSIGNALED(status) && WTERMSIG(status) == SIGKILL);
    puts("PASS kernel: ignored SIGXCPU reaches the two-second hard limit");

    CHECK(getrlimit(RLIMIT_CPU, &after_cpu) == 0 && getrlimit(RLIMIT_AS, &after_as) == 0);
    CHECK(parent_cpu.rlim_cur == after_cpu.rlim_cur && parent_cpu.rlim_max == after_cpu.rlim_max);
    CHECK(parent_as.rlim_cur == after_as.rlim_cur && parent_as.rlim_max == after_as.rlim_max);
    CHECK(waitpid(-1, NULL, WNOHANG) == -1 && errno == ECHILD);
    puts("PASS kernel: parent limits unchanged and all direct children reaped");
    puts("PASS resource suite: 6 groups");
    return 0;
}

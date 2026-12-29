#include "judge.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <unistd.h>

#define CHECK(expr) do { if (!(expr)) { \
    fprintf(stderr, "%s:%d: %s failed (errno=%d)\n", __FILE__, __LINE__, #expr, errno); \
    exit(1); } } while (0)

static jb_compilation built;
static char source_tmp[] = "/tmp/judgebox-source-XXXXXX";
static const jb_limits unlimited;
static volatile sig_atomic_t alarms;

static void cleanup(void)
{
    jb_dispose_program(&built);
    if (strstr(source_tmp, "XXXXXX") == NULL) unlink(source_tmp);
}

static void compile_fixture(const char *name, jb_language lang)
{
    char *path = realpath(name, NULL);
    CHECK(path != NULL);
    CHECK(jb_compile(lang, path, &built) == JB_OK);
    free(path);
    CHECK(built.process.waited && WIFEXITED(built.process.wait_status));
}

static void expect_build(void)
{
    CHECK(WEXITSTATUS(built.process.wait_status) == 0 && built.program[0]);
    CHECK(access(built.program, X_OK) == 0);
}

static void dispose(void)
{
    char path[JB_PATH_MAX];
    strcpy(path, built.program);
    CHECK(jb_dispose_program(&built) == JB_OK);
    CHECK(access(path, F_OK) < 0 && errno == ENOENT);
    char *slash = strrchr(path, '/');
    CHECK(slash != NULL);
    *slash = '\0';
    CHECK(access(path, F_OK) < 0 && errno == ENOENT);
    CHECK(jb_dispose_program(&built) == JB_OK);
}

static void expect_exit(const jb_execution *r, int code)
{
    CHECK(r->process.waited && WIFEXITED(r->process.wait_status));
    CHECK(WEXITSTATUS(r->process.wait_status) == code && !r->process.os_error);
}

static void run(const unsigned char *input, size_t len, jb_execution *r)
{
    CHECK(jb_run(built.program, input, len, &unlimited, NULL, r) == JB_OK);
}

static void echoes(void)
{
    unsigned char bytes[JB_CAPTURE_MAX];
    for (size_t i = 0; i < sizeof(bytes); i++) bytes[i] = (unsigned char)i;
    for (int pass = 0; pass < 2; pass++) {
        compile_fixture(pass ? "examples/echo.cpp" : "examples/echo.c", pass ? JB_CPP : JB_C);
        expect_build();
        jb_execution r;
        run(bytes, sizeof(bytes), &r);
        expect_exit(&r, 0);
        CHECK(r.out.len == sizeof(bytes) && !r.out.truncated);
        CHECK(!memcmp(bytes, r.out.data, sizeof(bytes)) && !r.err.len);
        run(NULL, 0, &r);
        expect_exit(&r, 0);
        CHECK(r.out.len == 0 && r.err.len == 0);
        dispose();
    }
    puts("PASS valid C and C++, binary stdin/stdout, exact capture boundary and EOF");
}

static void invalid_sources(void)
{
    int fd = mkstemp(source_tmp);
    CHECK(fd >= 0);
    FILE *file = fdopen(fd, "w");
    CHECK(file);
    for (int i = 0; i < 160; i++) CHECK(fprintf(file, "#error controlled diagnostic %d\n", i) > 0);
    CHECK(fclose(file) == 0);
    compile_fixture(source_tmp, JB_C);
    CHECK(WEXITSTATUS(built.process.wait_status) != 0 && !built.program[0]);
    CHECK(built.diagnostics.len == JB_CAPTURE_MAX && built.diagnostics.truncated);
    compile_fixture("tests/compiler_runner/fixtures/invalid.cpp", JB_CPP);
    CHECK(WEXITSTATUS(built.process.wait_status) != 0 && !built.program[0]);
    CHECK(built.diagnostics.len > 0);
    puts("PASS invalid C and C++, bounded merged diagnostics and failed-build cleanup");
}

static int descriptor_count(void)
{
    DIR *directory = opendir("/proc/self/fd");
    CHECK(directory);
    int count = 0;
    while (readdir(directory)) count++;
    CHECK(closedir(directory) == 0);
    return count;
}

static void streams_and_status(void)
{
    jb_execution r;
    run((const unsigned char *)"E", 1, &r);
    expect_exit(&r, 7);
    CHECK(r.out.len == 0 && r.err.len == strlen("fixture stderr\n"));
    CHECK(!memcmp(r.err.data, "fixture stderr\n", r.err.len));
    run((const unsigned char *)"S", 1, &r);
    CHECK(r.process.waited && WIFSIGNALED(r.process.wait_status));
    CHECK(WTERMSIG(r.process.wait_status) == SIGTERM);
    run((const unsigned char *)"X", 1, &r);
    expect_exit(&r, 127);
    unsigned char input[JB_INPUT_MAX] = {'B'};
    run(input, sizeof(input), &r);
    expect_exit(&r, 23);
    CHECK(r.out.len == JB_CAPTURE_MAX && r.out.truncated);
    CHECK(r.err.len == JB_CAPTURE_MAX && r.err.truncated);
    for (size_t i = 0; i < JB_CAPTURE_MAX; i++)
        CHECK(r.out.data[i] == 'o' && r.err.data[i] == 'e');
    input[0] = 'Q';
    run(input, sizeof(input), &r);
    expect_exit(&r, 0);
    puts("PASS separate stderr, exit 7/127, signal, simultaneous oversized streams, early exit");
}

static void on_alarm(int signo)
{
    (void)signo;
    alarms = 1;
}

static int expire(const jb_limits *limits, uint64_t elapsed)
{
    return elapsed >= limits->wall_ms;
}

static int deny_setup(const jb_limits *limits)
{
    return limits->memory_kib == 1 ? EPERM : EINVAL;
}

static void policy_and_interrupts(void)
{
    struct sigaction action = {0}, old;
    action.sa_handler = on_alarm;
    sigemptyset(&action.sa_mask);
    CHECK(sigaction(SIGALRM, &action, &old) == 0);
    struct itimerval timer = {.it_interval = {.tv_usec = 2000}, .it_value = {.tv_usec = 2000}};
    CHECK(setitimer(ITIMER_REAL, &timer, NULL) == 0);
    jb_execution r;
    jb_limits limits = {.wall_ms = 80};
    jb_policy policy = {.expired = expire};
    CHECK(jb_run(built.program, (const unsigned char *)"T", 1, &limits, &policy, &r) == JB_OK);
    timer = (struct itimerval){0};
    CHECK(setitimer(ITIMER_REAL, &timer, NULL) == 0);
    CHECK(sigaction(SIGALRM, &old, NULL) == 0);
    CHECK(alarms && r.process.waited && r.process.deadline_expired);
    CHECK(WIFSIGNALED(r.process.wait_status) && WTERMSIG(r.process.wait_status) == SIGKILL);
    CHECK(r.process.elapsed_ms >= limits.wall_ms);
    CHECK(waitpid(-1, NULL, WNOHANG) == -1 && errno == ECHILD);
    run((const unsigned char *)"F", 1, &r);
    expect_exit(&r, 0);
    limits = (jb_limits){.memory_kib = 1};
    policy = (jb_policy){.child_setup = deny_setup};
    CHECK(jb_run(built.program, NULL, 0, &limits, &policy, &r) == JB_SYSTEM);
    CHECK(r.process.os_error == EPERM && r.process.waited);
    CHECK(jb_run(built.program, NULL, 0, &limits, NULL, &r) == JB_INVALID);
    puts("PASS policy hooks, deadline after stream closure, signal interruptions and launch errors");
}

static void lifecycle(void)
{
    int fd = open("/dev/null", O_RDONLY);
    CHECK(fd >= 0);
    int inherited = fcntl(fd, F_DUPFD, 100);
    CHECK(inherited >= 100 && inherited < 256);
    int count = descriptor_count();
    for (int i = 0; i < 12; i++) {
        jb_execution r;
        run((const unsigned char *)"F", 1, &r);
        expect_exit(&r, 0);
        CHECK(jb_run("/judgebox-missing/program", NULL, 0, &unlimited, NULL, &r) == JB_SYSTEM);
        CHECK(r.process.waited && r.process.os_error == ENOENT);
        CHECK(waitpid(-1, NULL, WNOHANG) == -1 && errno == ECHILD);
    }
    CHECK(descriptor_count() == count);
    CHECK(close(inherited) == 0 && close(fd) == 0);
    puts("PASS repeated success/failure, no waitable children, stable FD count and FD inheritance");
}

static void invalid_arguments(void)
{
    jb_compilation c;
    jb_execution r;
    CHECK(jb_compile(JB_C, "relative.c", &c) == JB_INVALID);
    CHECK(jb_compile((jb_language)99, source_tmp, &c) == JB_INVALID);
    CHECK(jb_compile(JB_C, "/tmp", &c) == JB_INVALID);
    CHECK(jb_compile(JB_C, "/judgebox-missing/source", &c) == JB_SYSTEM && c.process.os_error == ENOENT);
    CHECK(truncate(source_tmp, JB_SOURCE_MAX + 1) == 0);
    CHECK(jb_compile(JB_C, source_tmp, &c) == JB_INVALID);
    CHECK(jb_run("relative", NULL, 0, &unlimited, NULL, &r) == JB_INVALID);
    CHECK(jb_run("/unused", NULL, 1, &unlimited, NULL, &r) == JB_INVALID);
    CHECK(jb_run("/unused", (const unsigned char *)"", JB_INPUT_MAX + 1, &unlimited, NULL, &r) == JB_INVALID);
    CHECK(jb_dispose_program(NULL) == JB_INVALID);
    puts("PASS source, language, path, policy and input validation");
}

int main(void)
{
    /* Do not copy buffered test output into forked children. */
    CHECK(setvbuf(stdout, NULL, _IONBF, 0) == 0);
    CHECK(atexit(cleanup) == 0);
    int baseline = descriptor_count();
    echoes();
    invalid_sources();
    compile_fixture("tests/compiler_runner/fixtures/behaviors.c", JB_C);
    expect_build();
    streams_and_status();
    lifecycle();
    policy_and_interrupts();
    dispose();
    invalid_arguments();
    CHECK(waitpid(-1, NULL, WNOHANG) < 0 && errno == ECHILD);
    CHECK(descriptor_count() == baseline);
    puts("PASS final process and descriptor baseline");
    return 0;
}

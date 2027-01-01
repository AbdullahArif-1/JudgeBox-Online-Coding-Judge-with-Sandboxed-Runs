#include "engine_internal.h"
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <string.h>
#include <sys/resource.h>
#include <sys/ptrace.h>
#include <sys/syscall.h>
#include <sys/user.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

enum { INPUT, OUTPUT, ERRORS, LAUNCH, CHANNELS };
typedef int channels[CHANNELS][2]; /* [channel][0] parent, [channel][1] child */

static void release(int *fd)
{
    if (*fd >= 0) close(*fd); /* Linux releases the descriptor even on EINTR. */
    *fd = -1;
}

static int open_channels(channels fds, int separate_errors)
{
    for (int i = 0; i < CHANNELS; i++) {
        if (i == ERRORS && !separate_errors) continue;
        /* A socket lets send suppress SIGPIPE if stdin closes early.
         * pipe2 sets close-on-exec when each other channel is created. */
        int rc = i == INPUT ? socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, fds[i])
                            : pipe2(fds[i], O_CLOEXEC);
        if (rc < 0) return -1;
        /* Remapping stays safe even when our caller started with closed stdio. */
        for (int j = 0; j < 2; j++) {
            if (fds[i][j] > STDERR_FILENO) continue;
            int copy = fcntl(fds[i][j], F_DUPFD_CLOEXEC, 3);
            if (copy < 0) return -1;
            release(&fds[i][j]);
            fds[i][j] = copy;
        }
    }
    return 0;
}

static void launch_failure(int fd, int error)
{
    ssize_t n;
    do { n = write(fd, &error, sizeof(error)); } while (n < 0 && errno == EINTR);
    /* No exec will close the report pipe on this failure path. */
    close(fd);
    close(STDIN_FILENO);
    close(STDOUT_FILENO);
    close(STDERR_FILENO);
    _exit(127);
}

static void launch(const jb_command *c, channels fds)
{
    int report = fds[LAUNCH][1];
    /* Child: dup2 connects descriptors 0, 1 and 2 before applying limits. */
    int sources[] = {fds[INPUT][1], fds[OUTPUT][1],
                     c->err ? fds[ERRORS][1] : fds[OUTPUT][1]};
    for (int target = 0; target < 3; target++) {
        int rc;
        do { rc = dup2(sources[target], target); } while (rc < 0 && errno == EINTR);
        if (rc < 0) launch_failure(report, errno);
    }
    /* Keep exactly stdio plus one close-on-exec launch-error channel. */
    if (report != 3) {
        int rc;
        do { rc = dup3(report, 3, O_CLOEXEC); } while (rc < 0 && errno == EINTR);
        if (rc < 0) launch_failure(report, errno);
    }
    if (close_range(4, ~0U, 0) < 0) launch_failure(3, errno);
    if (c->policy && c->policy->child_setup) {
        int error = c->policy->child_setup(c->limits);
        if (error) launch_failure(3, error);
    }
    if (c->isolate) {
        int error = c->isolate(c->path);
        if (error) launch_failure(3, error);
    }
    /* Success replaces this process and closes fd 3. Only failure returns. */
    execvp(c->argv[0], c->argv);
    launch_failure(3, errno);
}

static uint64_t milliseconds(struct timespec t)
{
    return (uint64_t)t.tv_sec * 1000 + (uint64_t)t.tv_nsec / 1000000;
}

static uint64_t microseconds(struct timeval t)
{
    return (uint64_t)t.tv_sec * 1000000 + (uint64_t)t.tv_usec;
}

/* Only the sandbox child requests tracing. Seccomp stops on three allocation
 * calls. Continue to the syscall exit to check the actual kernel result. */
struct trace { int started, checking; };

static int resume(pid_t pid, int status, struct trace *trace, jb_process *p)
{
    int sig = WSTOPSIG(status);
    if (!trace->started) {
        if (sig != SIGTRAP) { errno = EPROTO; return -1; }
        long options = PTRACE_O_TRACESECCOMP | PTRACE_O_TRACESYSGOOD | PTRACE_O_EXITKILL;
        if (ptrace(PTRACE_SETOPTIONS, pid, NULL, options) < 0) return -1;
        trace->started = 1;
        sig = 0;
    } else if ((status >> 16) == PTRACE_EVENT_SECCOMP) {
        trace->checking = 1;
        return ptrace(PTRACE_SYSCALL, pid, NULL, NULL);
    } else if (trace->checking && sig == (SIGTRAP | 0x80)) {
        struct user_regs_struct regs;
        if (ptrace(PTRACE_GETREGS, pid, NULL, &regs) < 0) return -1;
        /* Linux brk returns the unchanged break on failure. */
        if (regs.orig_rax == SYS_brk ? regs.rax < regs.rdi : (long)regs.rax == -ENOMEM) {
            p->memory_denied = 1;
            return kill(pid, SIGKILL);
        }
        trace->checking = 0;
        sig = 0;
    }
    return ptrace(PTRACE_CONT, pid, NULL, sig);
}

static int reap(pid_t pid, jb_process *p, struct trace *trace)
{
    /* Unlike waitpid, wait4 also reports CPU and peak memory. WNOHANG
     * leaves the parent free to drain both pipes while the child runs. */
    struct rusage usage;
    pid_t got;
    do { got = wait4(pid, &p->wait_status, WNOHANG, &usage); } while (got < 0 && errno == EINTR);
    if (got == pid) {
        if (trace && WIFSTOPPED(p->wait_status)) {
            if (resume(pid, p->wait_status, trace, p) < 0) return -1;
            return 1;
        }
        p->waited = 1;
        p->user_us = microseconds(usage.ru_utime);
        p->system_us = microseconds(usage.ru_stime);
        p->max_rss_kib = (uint64_t)usage.ru_maxrss;
    }
    return got < 0 ? -1 : 0;
}

static int drain(int *fd, jb_capture *capture)
{
    unsigned char scratch[4096];
    ssize_t n = read(*fd, scratch, sizeof(scratch));
    if (n < 0) return errno == EINTR ? 0 : -1;
    if (!n) {
        release(fd);
        return 0;
    }
    size_t used = (size_t)n;
    /* Keep reading after truncation so the writer cannot block on a full pipe. */
    size_t room = sizeof(capture->data) - capture->len;
    if (used > room) {
        used = room;
        capture->truncated = 1;
    }
    memcpy(capture->data + capture->len, scratch, used);
    capture->len += used;
    return 0;
}

static int feed(int *fd, const jb_command *c, size_t *offset)
{
    ssize_t n = send(*fd, c->input + *offset, c->input_len - *offset,
                     MSG_DONTWAIT | MSG_NOSIGNAL);
    if (n < 0) {
        if (errno == EPIPE || errno == ECONNRESET) release(fd);
        else if (errno != EINTR && errno != EAGAIN && errno != EWOULDBLOCK) return -1;
        return 0;
    }
    *offset += (size_t)n;
    if (*offset == c->input_len) release(fd);
    return 0;
}

static int supervise(const jb_command *c, channels fds, pid_t pid, uint64_t start)
{
    struct trace trace = {0};
    size_t offset = 0;
    if (c->input_len == 0) release(&fds[INPUT][0]);
    for (;;) {
        jb_process *p = c->process;
        int resumed = p->waited ? 0 : reap(pid, p, c->trace_memory ? &trace : NULL);
        if (resumed < 0) return -1;
        struct timespec now;
        if (clock_gettime(CLOCK_MONOTONIC, &now) < 0) return -1;
        p->elapsed_ms = milliseconds(now) - start;
        if (c->isolate && !c->trace_memory && p->elapsed_ms >= c->limits->wall_ms) {
            /* GCC helpers can hold pipe writers even after the driver exits.
             * The subreaper cleans up this worker group before Compose restarts it. */
            _exit(124);
        }
        if (!p->waited && !p->deadline_expired && c->policy && c->policy->expired &&
            c->policy->expired(c->limits, p->elapsed_ms)) {
            if (kill(pid, SIGKILL) < 0) return -1;
            p->deadline_expired = 1;
        }
        if (resumed) continue;
        if (p->waited) release(&fds[INPUT][0]);
        if (fds[OUTPUT][0] < 0 && fds[ERRORS][0] < 0 && p->waited) return 0;
        struct pollfd io[] = {{fds[INPUT][0], POLLOUT, 0}, {fds[OUTPUT][0], POLLIN, 0},
                              {fds[ERRORS][0], POLLIN, 0}};
        int ready = poll(io, 3, c->trace_memory ? 1 : 10); /* Sample deadlines even when the child is quiet. */
        if (ready < 0) {
            if (errno == EINTR) continue;
            return -1;
        }
        if (io[INPUT].revents && feed(&fds[INPUT][0], c, &offset) < 0) return -1;
        if (io[OUTPUT].revents && drain(&fds[OUTPUT][0], c->out) < 0) return -1;
        if (io[ERRORS].revents && drain(&fds[ERRORS][0], c->err) < 0) return -1;
    }
}

static int supervise_child(const jb_command *c, channels fds, pid_t pid, uint64_t start)
{
    /* Parent: keeping a copy of a writer open would prevent EOF. */
    for (int i = 0; i < CHANNELS; i++) release(&fds[i][1]);
    if (supervise(c, fds, pid, start) < 0) {
        int error = errno;
        /* Stop and reap only a child we still own. Preserve the first error. */
        if (!c->process->waited && error != ECHILD) {
            kill(pid, SIGKILL);
            pid_t got;
            do { got = waitpid(pid, &c->process->wait_status, 0); }
            while (got < 0 && errno == EINTR);
            c->process->waited = got == pid;
        }
        return error;
    }

    /* An errno here distinguishes setup failure from a program exiting 127. */
    int child_error;
    ssize_t n;
    do { n = read(fds[LAUNCH][0], &child_error, sizeof(child_error)); }
    while (n < 0 && errno == EINTR);
    if (n < 0) return errno;
    if (n == 0) return 0;
    return n == (ssize_t)sizeof(child_error) ? child_error : EIO;
}

jb_error jb_execute(const jb_command *c)
{
    channels fds = {{-1,-1}, {-1,-1}, {-1,-1}, {-1,-1}};
    int error = 0;
    struct timespec start;
    if (clock_gettime(CLOCK_MONOTONIC, &start) < 0 || open_channels(fds, c->err != NULL) < 0) {
        error = errno;
    } else {
        pid_t pid = fork();
        if (pid < 0) error = errno;
        else if (pid == 0) launch(c, fds);
        else error = supervise_child(c, fds, pid, milliseconds(start));
    }
    /* Also closes partially opened channels if setup or fork failed. */
    for (int i = 0; i < CHANNELS; i++) {
        release(&fds[i][0]);
        release(&fds[i][1]);
    }
    c->process->os_error = error;
    return error ? JB_SYSTEM : JB_OK;
}

jb_error jb_run(const char *program, const unsigned char *input, size_t input_len,
                const jb_limits *limits, const jb_policy *policy, jb_execution *result)
{
    if (!result) return JB_INVALID;
    *result = (jb_execution){0};
    if (!program || program[0] != '/' || strnlen(program, JB_PATH_MAX) == JB_PATH_MAX ||
        input_len > JB_INPUT_MAX || (input_len && !input) || !limits) return JB_INVALID;
    if (((limits->cpu_sec || limits->memory_kib) && (!policy || !policy->child_setup)) ||
        (limits->wall_ms && (!policy || !policy->expired))) return JB_INVALID;
    char *argv[] = {(char *)program, NULL};
    jb_command command = {.argv = argv, .input = input, .input_len = input_len,
                          .limits = limits, .policy = policy, .out = &result->out,
                          .err = &result->err, .process = &result->process};
    return jb_execute(&command);
}

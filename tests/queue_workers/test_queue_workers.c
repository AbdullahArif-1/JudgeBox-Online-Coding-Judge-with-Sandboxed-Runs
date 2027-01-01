#include "judge.h"

#include <assert.h>
#include <dirent.h>
#include <errno.h>
#include <limits.h>
#include <signal.h>
#include <stdatomic.h>
#include <stdio.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <time.h>
#include <unistd.h>

enum { ECHO = 1, GATED, CALLBACK_ERROR, INVALID_CAPTURE, TRUNCATE_FRAME, STOP_WORKER, LOSE_WORKER_WITH_CHILD };
enum { MAX_ATTEMPTS = 200 };

_Static_assert(ATOMIC_INT_LOCK_FREE == 2, "shared test flags must be lock-free");

static struct shared_state {
    atomic_int worker_pid;
    atomic_int release;
    atomic_int helper_pid;
} *shared;

static unsigned fork_calls, socket_calls, fail_fork, fail_socket;
static unsigned send_calls, receive_calls;
static int fail_send, truncate_send;

pid_t __real_fork(void);
int __real_socketpair(int domain, int type, int protocol, int endpoints[2]);
ssize_t __real_send(int fd, const void *buffer, size_t length, int flags);
ssize_t __real_recv(int fd, void *buffer, size_t length, int flags);

pid_t __wrap_fork(void)
{
    if (++fork_calls == fail_fork) {
        errno = EAGAIN;
        return -1;
    }
    return __real_fork();
}

int __wrap_socketpair(int domain, int type, int protocol, int endpoints[2])
{
    if (++socket_calls == fail_socket) {
        errno = EMFILE;
        return -1;
    }
    return __real_socketpair(domain, type, protocol, endpoints);
}

ssize_t __wrap_send(int fd, const void *buffer, size_t length, int flags)
{
    assert(flags & MSG_NOSIGNAL);
    if (fail_send)
        assert(shutdown(fd, SHUT_WR) == 0);
    if (truncate_send && length > 12) {
        if (__real_send(fd, buffer, 12, flags) != 12)
            _exit(2);
        _exit(0);
    }
    if ((++send_calls % 7) == 0) {
        errno = EINTR;
        return -1;
    }
    return __real_send(fd, buffer, length > 701 ? 701 : length, flags);
}

ssize_t __wrap_recv(int fd, void *buffer, size_t length, int flags)
{
    if ((++receive_calls % 5) == 0) {
        errno = EINTR;
        return -1;
    }
    return __real_recv(fd, buffer, length > 509 ? 509 : length, flags);
}

static void pause_briefly(void)
{
    struct timespec delay = {.tv_nsec = 5000000};
    while (nanosleep(&delay, &delay) < 0)
        assert(errno == EINTR);
}

static jb_job job_for(uint32_t id, uint16_t fixture)
{
    jb_job job = {
        .id = id, .fixture_id = fixture, .language = JB_CPP, .limits = {4, 8192, 350},
        .input_len = JB_INPUT_MAX
    };
    for (size_t index = 0; index < job.input_len; ++index)
        job.input[index] = (unsigned char)(index + id);
    return job;
}

static jb_error execute(const jb_job *job, jb_response *response)
{
    assert(job->language == JB_CPP && job->limits.cpu_sec == 4);
    assert(job->limits.memory_kib == 8192 && job->limits.wall_ms == 350);
    assert(job->input_len == JB_INPUT_MAX);
    for (size_t index = 0; index < job->input_len; ++index)
        assert(job->input[index] == (unsigned char)(index + job->id));

    switch (job->fixture_id) {
    case GATED:
        atomic_store(&shared->worker_pid, getpid());
        for (unsigned attempt = 0; attempt < MAX_ATTEMPTS && !atomic_load(&shared->release); ++attempt)
            pause_briefly();
        if (!atomic_load(&shared->release))
            return JB_SYSTEM;
        break;
    case CALLBACK_ERROR:
        return JB_INVALID;
    case INVALID_CAPTURE:
        response->execution.out.len = JB_CAPTURE_MAX + 1;
        return JB_OK;
    case TRUNCATE_FRAME:
        truncate_send = 1;
        break;
    case LOSE_WORKER_WITH_CHILD: {
        pid_t helper = __real_fork();
        assert(helper >= 0);
        if (helper == 0) {
            /* Bounded fallback if the parent fails to terminate our group. */
            for (unsigned attempt = 0; attempt < MAX_ATTEMPTS; ++attempt)
                pause_briefly();
            _exit(15);
        }
        atomic_store(&shared->helper_pid, helper);
        /* The helper keeps the inherited socket open until group cleanup. */
        _exit(0);
    }
    case STOP_WORKER:
        atomic_store(&shared->worker_pid, getpid());
        raise(SIGSTOP);
        return JB_SYSTEM;
    }

    pid_t pid = getpid();
    response->id = job->id + 1; /* The pool must restore the submitted ID. */
    response->verdict = JB_ACCEPTED;
    response->execution.process = (jb_process){
        .waited = 1, .wait_status = 0, .deadline_expired = 1,
        .elapsed_ms = UINT64_C(0x100000001), .user_us = 22, .system_us = 17, .max_rss_kib = 928
    };
    response->execution.out.len = JB_CAPTURE_MAX;
    response->execution.out.truncated = 1;
    memcpy(response->execution.out.data, job->input, JB_CAPTURE_MAX);
    response->execution.err.len = sizeof(pid);
    memcpy(response->execution.err.data, &pid, sizeof(pid));
    return JB_OK;
}

static pid_t check_response(const jb_response *response, uint32_t id)
{
    assert(response->id == id && response->verdict == JB_ACCEPTED);
    const jb_execution *execution = &response->execution;
    assert(execution->process.waited && execution->process.wait_status == 0);
    assert(execution->process.deadline_expired && execution->process.os_error == 0);
    assert(execution->process.elapsed_ms == UINT64_C(0x100000001));
    assert(execution->process.user_us == 22 && execution->process.system_us == 17);
    assert(execution->process.max_rss_kib == 928);
    assert(execution->out.truncated && execution->out.len == JB_CAPTURE_MAX);
    for (size_t index = 0; index < JB_CAPTURE_MAX; ++index)
        assert(execution->out.data[index] == (unsigned char)(index + id));
    pid_t pid;
    assert(!execution->err.truncated && execution->err.len == sizeof(pid));
    memcpy(&pid, execution->err.data, sizeof(pid));
    assert(pid > 0 && pid != getpid());
    return pid;
}

static size_t fd_count(void)
{
    DIR *dir = opendir("/proc/self/fd");
    assert(dir);
    size_t count = 0;
    while (readdir(dir))
        ++count;
    assert(closedir(dir) == 0);
    return count;
}

static void no_children(void)
{
    assert(waitpid(-1, NULL, WNOHANG) == -1 && errno == ECHILD);
}

static pid_t await_worker(void)
{
    for (unsigned attempt = 0; attempt < MAX_ATTEMPTS; ++attempt) {
        int pid = atomic_load(&shared->worker_pid);
        if (pid > 0)
            return (pid_t)pid;
        pause_briefly();
    }
    assert(!"worker never reached its callback");
    return -1;
}

static void test_queue(void)
{
    jb_queue *queue = NULL;
    assert(jb_queue_create(1, NULL) == JB_INVALID);
    assert(jb_queue_create(0, &queue) == JB_INVALID && !queue);
    assert(jb_queue_create(JB_QUEUE_MAX + 1, &queue) == JB_INVALID && !queue);
    assert(jb_queue_create(2, &queue) == JB_OK && queue);
    jb_job next = job_for(100, ECHO);
    jb_job result = {0};
    assert(jb_queue_pop(queue, &result) == JB_EMPTY && result.id == 0);
    assert(jb_queue_push(queue, &next) == JB_OK);
    next.input[0] = 0;
    next.id = 101;
    assert(jb_queue_push(queue, &next) == JB_OK);
    next.id = 102;
    assert(jb_queue_push(queue, &next) == JB_FULL);
    for (uint32_t id = 100; id < 120; ++id) {
        assert(jb_queue_pop(queue, &result) == JB_OK && result.id == id);
        if (id == 100)
            assert(result.input[0] == 100 && result.input_len == JB_INPUT_MAX);
        next.id = id + 2;
        assert(jb_queue_push(queue, &next) == JB_OK);
    }
    assert(jb_queue_pop(queue, &result) == JB_OK && result.id == 120);
    assert(jb_queue_pop(queue, &result) == JB_OK && result.id == 121);
    next.input_len = JB_INPUT_MAX + 1;
    assert(jb_queue_push(queue, &next) == JB_INVALID);
    assert(jb_queue_pop(queue, &result) == JB_EMPTY);
    jb_queue_destroy(queue);
    jb_queue_destroy(NULL);
    assert(jb_queue_create(JB_QUEUE_MAX, &queue) == JB_OK);
    for (uint32_t id = 0; id < JB_QUEUE_MAX; ++id) {
        next = job_for(id, ECHO);
        assert(jb_queue_push(queue, &next) == JB_OK);
    }
    assert(jb_queue_push(queue, &next) == JB_FULL);
    for (uint32_t id = 0; id < JB_QUEUE_MAX; ++id)
        assert(jb_queue_pop(queue, &result) == JB_OK && result.id == id);
    jb_queue_destroy(queue);
    puts("PASS FIFO capacity, empty/full, copy and wraparound");
}

static void test_sequential(void)
{
    jb_pool *pool = NULL;
    jb_response response;
    assert(jb_pool_start(0, execute, &pool) == JB_INVALID && !pool);
    assert(jb_pool_start(JB_WORKERS_MAX + 1, execute, &pool) == JB_INVALID && !pool);
    assert(jb_pool_start(1, NULL, &pool) == JB_INVALID && !pool);
    assert(jb_pool_start(1, execute, &pool) == JB_OK);
    assert(jb_pool_collect(pool, &response) == JB_EMPTY);
    pid_t first = 0;
    for (uint32_t id = UINT32_MAX - 2; id != 0; ++id) {
        jb_job job = job_for(id, ECHO);
        assert(jb_pool_submit(pool, &job) == JB_OK);
        assert(jb_pool_submit(pool, &job) == JB_INVALID);
        ++job.id;
        assert(jb_pool_submit(pool, &job) == JB_FULL);
        assert(jb_pool_collect(pool, &response) == JB_OK);
        pid_t pid = check_response(&response, id);
        assert(!first || first == pid);
        first = pid;
    }
    jb_job job = job_for(15, CALLBACK_ERROR);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    assert(jb_pool_collect(pool, &response) == JB_OK && response.id == 15);
    assert(response.verdict == JB_INTERNAL_ERROR && response.execution.process.os_error == EINVAL);
    job = job_for(16, INVALID_CAPTURE);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    assert(jb_pool_collect(pool, &response) == JB_OK && response.id == 16);
    assert(response.verdict == JB_INTERNAL_ERROR && response.execution.process.os_error == EPROTO);
    assert(jb_pool_stop(pool) == JB_OK);
    no_children();
    puts("PASS single-worker reuse, binary frames, short I/O and EINTR");
}

static void test_reverse_completion(void)
{
    atomic_store(&shared->worker_pid, 0);
    atomic_store(&shared->release, 0);
    jb_pool *pool;
    jb_queue *queue;
    assert(jb_queue_create(2, &queue) == JB_OK);
    assert(jb_pool_start(2, execute, &pool) == JB_OK);
    jb_job first = job_for(31, GATED), second = job_for(32, ECHO);
    assert(jb_queue_push(queue, &first) == JB_OK);
    assert(jb_queue_push(queue, &second) == JB_OK);
    jb_job job;
    assert(jb_queue_pop(queue, &job) == JB_OK && job.id == first.id);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    pid_t slow = await_worker();
    assert(jb_pool_submit(pool, &job) == JB_INVALID);
    assert(jb_queue_pop(queue, &job) == JB_OK && job.id == second.id);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    printf("FIFO dispatch %u %u (two workers)\n", first.id, job.id);

    // Hold the first callback until the parent has checked the second reply.
    jb_response response;
    assert(jb_pool_collect(pool, &response) == JB_OK);
    assert(check_response(&response, second.id) != slow);
    printf("Collected %u\n", response.id);
    atomic_store(&shared->release, 1);
    assert(jb_pool_collect(pool, &response) == JB_OK);
    assert(check_response(&response, first.id) == slow);
    printf("Collected %u\n", response.id);
    assert(jb_pool_collect(pool, &response) == JB_EMPTY);
    assert(jb_pool_stop(pool) == JB_OK);
    jb_queue_destroy(queue);
    no_children();
}

static void test_concurrent(void)
{
    atomic_store(&shared->worker_pid, 0);
    atomic_store(&shared->release, 0);
    jb_pool *pool;
    jb_response response;
    unsigned before = fork_calls;
    assert(jb_pool_start(JB_WORKERS_MAX, execute, &pool) == JB_OK);
    assert(fork_calls == before + JB_WORKERS_MAX);

    jb_job job = job_for(1, GATED);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    pid_t slow = await_worker();
    for (uint32_t id = 2; id <= JB_WORKERS_MAX; ++id) {
        job = job_for(id, ECHO);
        assert(jb_pool_submit(pool, &job) == JB_OK);
    }
    job = job_for(20, ECHO);
    assert(jb_pool_submit(pool, &job) == JB_FULL);
    unsigned seen = 0;
    pid_t pids[JB_WORKERS_MAX] = {slow};
    for (size_t index = 1; index < JB_WORKERS_MAX; ++index) {
        assert(jb_pool_collect(pool, &response) == JB_OK);
        assert(response.id >= 2 && response.id <= JB_WORKERS_MAX);
        assert(!(seen & (1U << response.id)));
        seen |= 1U << response.id;
        pids[index] = check_response(&response, response.id);
        for (size_t prior = 0; prior < index; ++prior)
            assert(pids[index] != pids[prior]);
    }
    atomic_store(&shared->release, 1);
    assert(jb_pool_collect(pool, &response) == JB_OK);
    assert(check_response(&response, 1) == slow);
    assert(jb_pool_collect(pool, &response) == JB_EMPTY);
    assert(fork_calls == before + JB_WORKERS_MAX);
    assert(jb_pool_stop(pool) == JB_OK);
    no_children();
    puts("PASS concurrent worker PIDs, fixed capacity and result ordering by readiness");
}

static void test_failure(void)
{
    atomic_store(&shared->worker_pid, 0);
    atomic_store(&shared->release, 0);
    jb_pool *pool;
    jb_response response;
    assert(jb_pool_start(2, execute, &pool) == JB_OK);
    jb_job job = job_for(41, GATED);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    pid_t lost = await_worker();
    assert(kill(lost, SIGKILL) == 0);
    assert(jb_pool_collect(pool, &response) == JB_OK && response.id == 41);
    assert(response.verdict == JB_INTERNAL_ERROR && response.execution.process.os_error == EPIPE);
    assert(jb_pool_collect(pool, &response) == JB_EMPTY);

    job = job_for(42, ECHO);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    assert(jb_pool_collect(pool, &response) == JB_OK && check_response(&response, 42) != lost);

    job = job_for(43, TRUNCATE_FRAME);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    assert(jb_pool_collect(pool, &response) == JB_OK && response.id == 43);
    assert(response.verdict == JB_INTERNAL_ERROR && response.execution.process.os_error == EPIPE);
    assert(jb_pool_collect(pool, &response) == JB_EMPTY);
    job = job_for(44, ECHO);
    assert(jb_pool_submit(pool, &job) == JB_SYSTEM);
    assert(jb_pool_stop(pool) == JB_OK);
    no_children();

    struct sigaction before, after;
    assert(sigaction(SIGPIPE, NULL, &before) == 0);
    assert(jb_pool_start(1, execute, &pool) == JB_OK);
    fail_send = 1;
    assert(jb_pool_submit(pool, &job) == JB_OK);
    fail_send = 0;
    assert(jb_pool_collect(pool, &response) == JB_OK && response.id == 44);
    assert(response.verdict == JB_INTERNAL_ERROR && response.execution.process.os_error == EPIPE);
    assert(jb_pool_collect(pool, &response) == JB_EMPTY);
    assert(jb_pool_stop(pool) == JB_OK);
    assert(sigaction(SIGPIPE, NULL, &after) == 0 && before.sa_handler == after.sa_handler);
    no_children();
    puts("PASS lost worker, truncated reply, broken send and continuing on a survivor");
}

static void test_worker_group(void)
{
    /* Only the test harness adopts the helper after its worker dies, so it
     * can verify both the termination signal and ownership of the wait. */
    assert(prctl(PR_SET_CHILD_SUBREAPER, 1, 0, 0, 0) == 0);
    jb_pool *pool;
    assert(jb_pool_start(1, execute, &pool) == JB_OK);
    jb_job job = job_for(61, LOSE_WORKER_WITH_CHILD);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    jb_response response;
    assert(jb_pool_collect(pool, &response) == JB_OK && response.id == 61);
    assert(response.verdict == JB_INTERNAL_ERROR && response.execution.process.os_error == EPIPE);
    pid_t helper = atomic_load(&shared->helper_pid);
    int status;
    assert(helper > 0 && waitpid(helper, &status, 0) == helper);
    assert(WIFSIGNALED(status) && WTERMSIG(status) == SIGKILL);
    assert(jb_pool_stop(pool) == JB_OK);
    assert(prctl(PR_SET_CHILD_SUBREAPER, 0, 0, 0, 0) == 0);
    no_children();
    puts("PASS worker group cleanup when a helper still holds the IPC socket");
}

static void test_cleanup(void)
{
    size_t baseline = fd_count();
    jb_pool *pool;
    for (unsigned attempt = 0; attempt < 4; ++attempt) {
        assert(jb_pool_start(2, execute, &pool) == JB_OK);
        assert(fd_count() == baseline + 2);
        assert(jb_pool_stop(pool) == JB_OK);
        assert(fd_count() == baseline);
        no_children();
    }

    fail_fork = fork_calls + 2;
    assert(jb_pool_start(3, execute, &pool) == JB_SYSTEM && !pool);
    fail_fork = 0;
    assert(fd_count() == baseline);
    no_children();
    fail_socket = socket_calls + 2;
    assert(jb_pool_start(3, execute, &pool) == JB_SYSTEM && !pool);
    fail_socket = 0;
    assert(fd_count() == baseline);
    no_children();

    /* A child outside the pool remains waitable after pool shutdown. */
    pid_t unrelated = __real_fork();
    assert(unrelated >= 0);
    if (unrelated == 0)
        _exit(47);
    assert(jb_pool_start(1, execute, &pool) == JB_OK);
    atomic_store(&shared->worker_pid, 0);
    jb_job job = job_for(83, STOP_WORKER);
    assert(jb_pool_submit(pool, &job) == JB_OK);
    pid_t stopped = await_worker();
    int status;
    assert(waitpid(stopped, &status, WUNTRACED) == stopped && WIFSTOPPED(status));
    assert(jb_pool_stop(pool) == JB_OK);
    assert(waitpid(unrelated, &status, 0) == unrelated && WIFEXITED(status) && WEXITSTATUS(status) == 47);
    assert(fd_count() == baseline);
    no_children();
    puts("PASS failed startup rollback, FD balance, stopped-worker cleanup and owned reaping");
}

int main(void)
{
    shared = mmap(NULL, sizeof(*shared), PROT_READ | PROT_WRITE,
                  MAP_SHARED | MAP_ANONYMOUS, -1, 0);
    assert(shared != MAP_FAILED);
    atomic_init(&shared->release, 0);
    atomic_init(&shared->worker_pid, 0);
    atomic_init(&shared->helper_pid, 0);

    test_queue();
    test_sequential();
    test_reverse_completion();
    test_concurrent();
    test_failure();
    test_worker_group();
    test_cleanup();

    assert(munmap(shared, sizeof(*shared)) == 0);
    return 0;
}

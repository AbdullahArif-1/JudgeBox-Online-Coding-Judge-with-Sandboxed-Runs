#include "transport.h"
#include <dirent.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <semaphore.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/wait.h>
#include <sys/socket.h>
#include <sys/stat.h>
#include <sys/syscall.h>
#include <unistd.h>

enum { WORKERS = 2, QUEUED = 4, CONNECTIONS = WORKERS + QUEUED };
static volatile sig_atomic_t stopping, child_exited;
static sem_t *finished;
static volatile sig_atomic_t worker_fds[WORKERS] = {-1, -1};

struct client {
    int fd;
    uint32_t id;
    int64_t dispatched;
};

struct daemon {
    jb_queue *queue;
    jb_pool *pool;
    unsigned active;
    struct client clients[CONNECTIONS];
};

static void on_signal(int sig)
{
    if (sig == SIGALRM) {
        /* Bound the blocking public collect API if a worker is stopped after
           posting its notification but before finishing the private IPC write. */
        int saved = errno;
        for (size_t i = 0; i < WORKERS; ++i)
            if (worker_fds[i] >= 0)
                (void)syscall(SYS_pidfd_send_signal, (int)worker_fds[i], SIGKILL, NULL, 0);
        child_exited = 1;
        errno = saved;
    } else if (sig == SIGCHLD) child_exited = 1;
    else stopping = 1;
}

/* At startup the only direct children of this single-threaded process are
   the pool workers. Keep stable Linux process handles across PID recycling. */
static int watch_workers(void)
{
    FILE *list = fopen("/proc/thread-self/children", "re");
    if (!list) return -1;
    int rc = 0;
    for (size_t i = 0; i < WORKERS; ++i) {
        int pid;
        if (fscanf(list, "%d", &pid) != 1 || pid <= 0 ||
            (worker_fds[i] = (int)syscall(SYS_pidfd_open, pid, 0)) < 0) {
            rc = -1;
            break;
        }
    }
    fclose(list);
    return rc;
}

static jb_error execute(const jb_job *job, jb_response *result)
{
    jb_error rc = job->source_len ? jb_submit(job, result) : jb_execute_fixture(job, result);
    /* One notification per completion; pool_collect retrieves the actual frame. */
    if (sem_post(finished) < 0) return JB_SYSTEM;
    return rc;
}

static struct client *find(struct daemon *d, uint32_t id)
{
    for (size_t i = 0; i < CONNECTIONS; ++i)
        if (d->clients[i].fd >= 0 && d->clients[i].id == id) return &d->clients[i];
    return NULL;
}

static void reject(int fd, uint32_t id, const char *reason)
{
    jb_response r = {.id = id, .verdict = JB_INTERNAL_ERROR};
    r.execution.err.len = strlen(reason);
    memcpy(r.execution.err.data, reason, r.execution.err.len);
    (void)jb_write_response(fd, &r);
    close(fd);
}

static void receive_job(struct daemon *d, int fd)
{
    jb_job job;
    if (jb_read_request(fd, &job) != JB_OK) { close(fd); return; }
    if (find(d, job.id)) { reject(fd, job.id, "duplicate job ID\n"); return; }
    job.limits = (jb_limits){.cpu_sec = 1, .memory_kib = 131072, .wall_ms = 500};
    for (size_t i = 0; i < CONNECTIONS; ++i) {
        if (d->clients[i].fd >= 0) continue;
        jb_error rc = jb_queue_push(d->queue, &job);
        if (rc != JB_OK) break;
        d->clients[i] = (struct client){.fd = fd, .id = job.id};
        return;
    }
    reject(fd, job.id, "queue full\n");
}

static int schedule(struct daemon *d)
{
    while (d->active < WORKERS) {
        jb_job job;
        jb_error rc = jb_queue_pop(d->queue, &job);
        if (rc == JB_EMPTY) break;
        if (rc != JB_OK || jb_pool_submit(d->pool, &job) != JB_OK) return -1;
        struct client *c = find(d, job.id);
        if (!c) return -1;
        c->dispatched = jb_now_ms();
        ++d->active;
    }
    return 0;
}

static int collect_ready(struct daemon *d)
{
    while (d->active) {
        if (sem_trywait(finished) < 0) {
            if (errno == EINTR) continue;
            if (errno == EAGAIN) break;
            return -1;
        }
        jb_response r;
        alarm(3);
        jb_error rc = jb_pool_collect(d->pool, &r);
        alarm(0);
        if (rc != JB_OK || child_exited) return -1;
        struct client *c = find(d, r.id);
        if (!c || !c->dispatched) return -1;
        fprintf(stderr, "job=%u verdict=%d errno=%d wall_ms=%llu user_us=%llu system_us=%llu max_rss_kib=%llu\n",
                r.id, r.verdict, r.execution.process.os_error, (unsigned long long)r.execution.process.elapsed_ms,
                (unsigned long long)r.execution.process.user_us,
                (unsigned long long)r.execution.process.system_us,
                (unsigned long long)r.execution.process.max_rss_kib);
        (void)jb_write_response(c->fd, &r);
        close(c->fd);
        c->fd = -1;
        --d->active;
    }
    int64_t now = jb_now_ms();
    for (size_t i = 0; i < CONNECTIONS; ++i) {
        struct client *c = &d->clients[i];
        if (c->fd >= 0 && c->dispatched && now - c->dispatched >= 15000) {
            errno = ETIMEDOUT;
            return -1;
        }
    }
    return 0;
}

static int run(struct daemon *d, int listener)
{
    for (;;) {
        if (child_exited) { errno = ECHILD; return -1; }
        if (collect_ready(d) < 0 || schedule(d) < 0) return -1;
        if (stopping && !d->active) return 0;
        /* Drain admitted jobs on shutdown. A worker callback can notify before
           its IPC write, so only one serialized parent ever calls pool_collect. */
        struct pollfd p = {.fd = stopping ? -1 : listener, .events = POLLIN};
        int ready = poll(&p, 1, d->active ? 10 : 100);
        if (ready < 0 && errno == EINTR) continue;
        if (ready < 0 || (p.revents & (POLLERR | POLLHUP | POLLNVAL))) return -1;
        if (!ready || stopping) continue;
        int fd = accept4(listener, NULL, NULL, SOCK_CLOEXEC | SOCK_NONBLOCK);
        if (fd >= 0) receive_job(d, fd);
        else if (errno != EINTR && errno != EAGAIN && errno != ECONNABORTED) return -1;
    }
}

static int same_entry(const struct stat *a, const struct stat *b)
{
    return a->st_dev == b->st_dev && a->st_ino == b->st_ino;
}

/* The pool terminates a dead worker's process group. As Linux subreaper,
   the daemon owns the waits for any orphaned compiler helpers. */
static int reap_adopted(void)
{
    int64_t end = jb_now_ms() + 2000;
    for (;;) {
        pid_t pid = waitpid(-1, NULL, WNOHANG);
        if (pid > 0 || (pid < 0 && errno == EINTR)) continue;
        if (pid < 0) return errno == ECHILD ? 0 : -1;
        if (jb_now_ms() >= end) return -1;
        (void)poll(NULL, 0, 10);
    }
}

static int remove_scratch(int parent, DIR *scratch)
{
    int fd = dirfd(scratch), rc = 0;
    struct stat held, current;
    for (;;) {
        errno = 0;
        struct dirent *e = readdir(scratch);
        if (!e) { if (errno) rc = -1; break; }
        if (!strcmp(e->d_name, ".") || !strcmp(e->d_name, "..")) continue;
        /* Only files in our freshly created, still-open build directory.
           unlinkat never follows a leaf symlink or descends into directories. */
        if (unlinkat(fd, e->d_name, 0) < 0) rc = -1;
    }
    if (fstat(fd, &held) < 0 || fstatat(parent, "build", &current, AT_SYMLINK_NOFOLLOW) < 0 ||
        !same_entry(&held, &current) || unlinkat(parent, "build", AT_REMOVEDIR) < 0) rc = -1;
    if (closedir(scratch) < 0) rc = -1;
    return rc;
}

int jb_serve(void)
{
    struct daemon d = {0};
    for (size_t i = 0; i < CONNECTIONS; ++i) d.clients[i].fd = -1;
    char directory[] = "/tmp/judgebox-run-XXXXXX";
    char path[sizeof(directory) + 16];
    struct sockaddr_un addr;
    struct stat dir_info, socket_info, current;
    DIR *scratch = NULL;
    int listener = -1, dirfd = -1, owned_dir = 0, owned_socket = 0, sem_ready = 0, status = 1;
    umask(0077);
    struct sigaction sa = {.sa_handler = on_signal, .sa_flags = SA_NOCLDSTOP};
    sigemptyset(&sa.sa_mask);
    if (sigaction(SIGINT, &sa, NULL) || sigaction(SIGTERM, &sa, NULL) ||
        sigaction(SIGCHLD, &sa, NULL) || sigaction(SIGALRM, &sa, NULL)) { perror("sigaction"); return 1; }
    finished = mmap(NULL, sizeof(*finished), PROT_READ | PROT_WRITE,
                    MAP_SHARED | MAP_ANONYMOUS, -1, 0);
    if (finished == MAP_FAILED) { perror("mmap"); return 1; }
    if (sem_init(finished, 1, 0) < 0) goto done;
    sem_ready = 1;
    if (!mkdtemp(directory) || lstat(directory, &dir_info) < 0) goto done;
    owned_dir = 1;
    dirfd = open(directory, O_RDONLY | O_DIRECTORY | O_NOFOLLOW | O_CLOEXEC);
    if (dirfd < 0 || fstat(dirfd, &current) < 0 || !same_entry(&dir_info, &current)) goto done;
    if (mkdirat(dirfd, "build", 0700) < 0) goto done;
    int buildfd = openat(dirfd, "build", O_DIRECTORY | O_NOFOLLOW | O_RDONLY | O_CLOEXEC);
    if (buildfd < 0 || !(scratch = fdopendir(buildfd))) {
        if (buildfd >= 0) close(buildfd);
        (void)unlinkat(dirfd, "build", AT_REMOVEDIR);
        goto done;
    }
    snprintf(path, sizeof(path), "%s/build", directory);
    if (setenv("TMPDIR", path, 1) < 0 || prctl(PR_SET_CHILD_SUBREAPER, 1L, 0L, 0L, 0L) < 0 ||
        jb_queue_create(QUEUED, &d.queue) != JB_OK ||
        jb_pool_start(WORKERS, execute, &d.pool) != JB_OK || watch_workers() < 0) goto done;
    snprintf(path, sizeof(path), "%s/judge.sock", directory);
    if (jb_address(path, &addr) < 0) goto done;
    listener = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC | SOCK_NONBLOCK, 0);
    if (listener < 0 || bind(listener, (struct sockaddr *)&addr, sizeof(addr)) < 0) goto done;
    if (fstatat(dirfd, "judge.sock", &socket_info, AT_SYMLINK_NOFOLLOW) < 0 ||
        !S_ISSOCK(socket_info.st_mode)) goto done;
    owned_socket = 1;
    if (listen(listener, 16) < 0) goto done;
    puts(path);
    fflush(stdout);
    status = run(&d, listener) == 0 ? 0 : 1;
done:
    if (status && errno) perror("judge daemon");
    if (listener >= 0) close(listener);
    if (owned_socket && fstatat(dirfd, "judge.sock", &current, AT_SYMLINK_NOFOLLOW) == 0 &&
        same_entry(&socket_info, &current) && unlinkat(dirfd, "judge.sock", 0) < 0) status = 1;
    for (size_t i = 0; i < CONNECTIONS; ++i)
        if (d.clients[i].fd >= 0) reject(d.clients[i].fd, d.clients[i].id, "worker unavailable\n");
    if (d.pool && jb_pool_stop(d.pool) != JB_OK) status = 1;
    if (reap_adopted() < 0) status = 1;
    if (scratch && remove_scratch(dirfd, scratch) < 0) status = 1;
    if (owned_dir && lstat(directory, &current) == 0 && same_entry(&dir_info, &current) &&
        rmdir(directory) < 0) status = 1;
    if (dirfd >= 0) close(dirfd);
    for (size_t i = 0; i < WORKERS; ++i)
        if (worker_fds[i] >= 0) close(worker_fds[i]);
    jb_queue_destroy(d.queue);
    if (sem_ready) sem_destroy(finished);
    munmap(finished, sizeof(*finished));
    return status;
}

#include "judge.h"

#include <arpa/inet.h>
#include <errno.h>
#include <fcntl.h>
#include <poll.h>
#include <signal.h>
#include <stdlib.h>
#include <string.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <sys/wait.h>
#include <unistd.h>

/* Private local IPC, version 2. Headers contain explicit big-endian words.
 * Each frame has fixed-size byte storage, with explicit lengths for used bytes. */
enum { WORKER_IPC_VERSION = 2, JOB_FRAME = 1, RESPONSE_FRAME = 2 };
enum {
    VERSION, KIND, ID, FIXTURE, LANGUAGE, CPU, MEMORY, WALL, INPUT_LEN, SOURCE_LEN, JOB_WORDS
};
enum {
    VERDICT = ID + 1, WAITED, WAIT_STATUS, OS_ERROR, DEADLINE, ELAPSED, USER = ELAPSED + 2,
    SYSTEM = USER + 2, RSS = SYSTEM + 2, OUT_LEN = RSS + 2, ERR_LEN, FLAGS, RESPONSE_WORDS
};

enum {
    JOB_HEADER = JOB_WORDS * sizeof(uint32_t), RESPONSE_HEADER = RESPONSE_WORDS * sizeof(uint32_t),
    JOB_FRAME_BYTES = JOB_HEADER + JB_INPUT_MAX + JB_SOURCE_MAX,
    RESPONSE_FRAME_BYTES = RESPONSE_HEADER + 2 * JB_CAPTURE_MAX
};

struct worker {
    pid_t pid;
    int fd;
    int busy;
    uint32_t job_id;
    int failure;
    size_t received;
    unsigned char incoming[RESPONSE_FRAME_BYTES];
};

struct jb_pool {
    size_t count;
    struct worker workers[JB_WORKERS_MAX];
};

static int valid_job(const jb_job *job)
{
    return job && job->fixture_id != 0 &&
           (job->language == JB_C || job->language == JB_CPP) &&
           job->input_len <= JB_INPUT_MAX && job->source_len <= JB_SOURCE_MAX;
}

static int write_frame(int fd, const void *frame, size_t length)
{
    const unsigned char *bytes = frame;
    while (length) {
        /* A worker can disappear during send. Leave the caller's SIGPIPE alone. */
        ssize_t count = send(fd, bytes, length, MSG_NOSIGNAL);
        if (count < 0 && errno == EINTR)
            continue;
        if (count <= 0)
            return count == 0 ? EPIPE : errno;
        bytes += count;
        length -= (size_t)count;
    }
    return 0;
}

static int read_frame(int fd, void *frame, size_t length)
{
    unsigned char *bytes = frame;
    while (length) {
        ssize_t count = recv(fd, bytes, length, 0);
        if (count < 0 && errno == EINTR)
            continue;
        if (count <= 0)
            return count == 0 ? EPIPE : errno;
        bytes += count;
        length -= (size_t)count;
    }
    return 0;
}

static void encode_job(const jb_job *job, unsigned char *frame)
{
    const uint32_t words[JOB_WORDS] = {
        [VERSION] = htonl(WORKER_IPC_VERSION), [KIND] = htonl(JOB_FRAME), [ID] = htonl(job->id),
        [FIXTURE] = htonl(job->fixture_id), [LANGUAGE] = htonl(job->language),
        [CPU] = htonl(job->limits.cpu_sec), [MEMORY] = htonl(job->limits.memory_kib),
        [SOURCE_LEN] = htonl((uint32_t)job->source_len),
        [WALL] = htonl(job->limits.wall_ms), [INPUT_LEN] = htonl((uint32_t)job->input_len)
    };
    memcpy(frame, words, sizeof(words));
    memset(frame + JOB_HEADER, 0, JB_INPUT_MAX + JB_SOURCE_MAX);
    memcpy(frame + JOB_HEADER + JB_INPUT_MAX, job->source, job->source_len);
    memcpy(frame + JOB_HEADER, job->input, job->input_len);
}

static int decode_job(const unsigned char *frame, jb_job *job)
{
    uint32_t words[JOB_WORDS];
    memcpy(words, frame, sizeof(words));
    uint32_t fixture = ntohl(words[FIXTURE]);
    uint32_t language = ntohl(words[LANGUAGE]);
    if (ntohl(words[VERSION]) != WORKER_IPC_VERSION || ntohl(words[KIND]) != JOB_FRAME ||
        fixture > UINT16_MAX || (language != JB_C && language != JB_CPP))
        return EPROTO;

    *job = (jb_job){
        .id = ntohl(words[ID]), .fixture_id = (uint16_t)fixture, .language = (jb_language)language,
        .limits = {ntohl(words[CPU]), ntohl(words[MEMORY]), ntohl(words[WALL])},
        .source_len = ntohl(words[SOURCE_LEN]),
        .input_len = ntohl(words[INPUT_LEN])
    };
    if (!valid_job(job))
        return EPROTO;
    memcpy(job->source, frame + JOB_HEADER + JB_INPUT_MAX, job->source_len);
    memcpy(job->input, frame + JOB_HEADER, job->input_len);
    return 0;
}

static void encode_u64(uint32_t words[2], uint64_t value)
{
    words[0] = htonl((uint32_t)(value >> 32));
    words[1] = htonl((uint32_t)value);
}

static uint64_t decode_u64(const uint32_t words[2])
{
    return ((uint64_t)ntohl(words[0]) << 32) | ntohl(words[1]);
}

static void encode_response(const jb_response *response, unsigned char *frame)
{
    const jb_execution *execution = &response->execution;
    const jb_process *process = &execution->process;
    uint32_t words[RESPONSE_WORDS] = {
        [VERSION] = htonl(WORKER_IPC_VERSION), [KIND] = htonl(RESPONSE_FRAME),
        [ID] = htonl(response->id), [VERDICT] = htonl(response->verdict),
        [WAITED] = htonl(process->waited != 0), [WAIT_STATUS] = htonl((uint32_t)process->wait_status),
        [OS_ERROR] = htonl((uint32_t)process->os_error), [DEADLINE] = htonl(process->deadline_expired != 0),
        [OUT_LEN] = htonl((uint32_t)execution->out.len), [ERR_LEN] = htonl((uint32_t)execution->err.len),
        [FLAGS] = htonl((execution->out.truncated != 0) | ((execution->err.truncated != 0) << 1))
    };
    encode_u64(&words[ELAPSED], process->elapsed_ms);
    encode_u64(&words[USER], process->user_us);
    encode_u64(&words[SYSTEM], process->system_us);
    encode_u64(&words[RSS], process->max_rss_kib);
    memcpy(frame, words, sizeof(words));
    memset(frame + RESPONSE_HEADER, 0, 2 * JB_CAPTURE_MAX);
    memcpy(frame + RESPONSE_HEADER, execution->out.data, execution->out.len);
    memcpy(frame + RESPONSE_HEADER + JB_CAPTURE_MAX, execution->err.data, execution->err.len);
}

static int decode_response(const struct worker *worker, jb_response *response)
{
    const unsigned char *frame = worker->incoming;
    uint32_t words[RESPONSE_WORDS];
    memcpy(words, frame, sizeof(words));
    uint32_t verdict = ntohl(words[VERDICT]);
    uint32_t out_len = ntohl(words[OUT_LEN]);
    uint32_t err_len = ntohl(words[ERR_LEN]);
    uint32_t flags = ntohl(words[FLAGS]);
    if (ntohl(words[VERSION]) != WORKER_IPC_VERSION || ntohl(words[KIND]) != RESPONSE_FRAME ||
        ntohl(words[ID]) != worker->job_id || verdict > JB_INTERNAL_ERROR ||
        out_len > JB_CAPTURE_MAX || err_len > JB_CAPTURE_MAX || flags > 3)
        return EPROTO;

    *response = (jb_response){
        .id = worker->job_id, .verdict = (jb_verdict)verdict,
        .execution = {
            .process = {
                .waited = (int)ntohl(words[WAITED]), .wait_status = (int)ntohl(words[WAIT_STATUS]),
                .os_error = (int)ntohl(words[OS_ERROR]), .deadline_expired = (int)ntohl(words[DEADLINE]),
                .elapsed_ms = decode_u64(&words[ELAPSED]), .user_us = decode_u64(&words[USER]),
                .system_us = decode_u64(&words[SYSTEM]), .max_rss_kib = decode_u64(&words[RSS])
            },
            .out = {.len = out_len, .truncated = (flags & 1) != 0},
            .err = {.len = err_len, .truncated = (flags & 2) != 0}
        }
    };
    memcpy(response->execution.out.data, frame + RESPONSE_HEADER, out_len);
    memcpy(response->execution.err.data, frame + RESPONSE_HEADER + JB_CAPTURE_MAX, err_len);
    return 0;
}

static jb_response failed_job(uint32_t id, int error)
{
    return (jb_response){
        .id = id, .verdict = JB_INTERNAL_ERROR, .execution.process.os_error = error
    };
}

static void work(int fd, jb_execute_job execute)
{
    unsigned char request[JOB_FRAME_BYTES];
    while (read_frame(fd, request, sizeof(request)) == 0) {
        jb_job job;
        if (decode_job(request, &job))
            break;

        jb_response response = {.id = job.id, .verdict = JB_INTERNAL_ERROR};
        jb_error result = execute(&job, &response);
        response.id = job.id;
        if (result != JB_OK) {
            response.verdict = JB_INTERNAL_ERROR;
            if (!response.execution.process.os_error)
                response.execution.process.os_error = result == JB_INVALID ? EINVAL : EIO;
        }
        if ((unsigned)response.verdict > JB_INTERNAL_ERROR ||
            response.execution.out.len > JB_CAPTURE_MAX ||
            response.execution.err.len > JB_CAPTURE_MAX)
            response = failed_job(job.id, EPROTO);

        unsigned char reply[RESPONSE_FRAME_BYTES];
        encode_response(&response, reply);
        if (write_frame(fd, reply, sizeof(reply)))
            break;
    }
    close(fd);
    _exit(0);
}

static void close_channel(struct worker *worker)
{
    if (worker->fd >= 0) {
        close(worker->fd);
        worker->fd = -1;
    }
}

static int stop_worker_group(pid_t pid)
{
    if (kill(-pid, SIGKILL) == 0)
        return 0;
    if (errno != ESRCH)
        return -1;

    /* A child that failed before setpgid may have no private group yet. */
    return kill(pid, SIGKILL) < 0 && errno != ESRCH ? -1 : 0;
}

static int reap_worker(struct worker *worker, int options)
{
    if (worker->pid == 0)
        return 0;

    /* Observe exit without releasing the PID. The private group may still
     * have compiler or runner processes if the worker died mid-callback. */
    siginfo_t state = {0};
    int observed;
    do {
        observed = waitid(P_PID, (id_t)worker->pid, &state, WEXITED | WNOWAIT | options);
    } while (observed < 0 && errno == EINTR);
    if (observed < 0) {
        if (errno == ECHILD)
            worker->pid = 0;
        return -1;
    }
    if (state.si_pid == 0)
        return 0;

    int cleanup = stop_worker_group(worker->pid);
    pid_t result;
    do {
        result = waitpid(worker->pid, NULL, 0);
    } while (result < 0 && errno == EINTR);
    if (result > 0 || (result < 0 && errno == ECHILD))
        worker->pid = 0;
    return result < 0 ? -1 : cleanup;
}

static int start_worker(struct worker *worker, jb_execute_job execute)
{
    int endpoints[2];
    if (socketpair(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0, endpoints) < 0)
        return -1;

    /* Closed standard descriptors must stay closed in the child. The
     * callback must never mistake an IPC descriptor for stdin or stdout. */
    for (size_t index = 0; index < 2; ++index) {
        if (endpoints[index] >= 3)
            continue;
        int replacement = fcntl(endpoints[index], F_DUPFD_CLOEXEC, 3);
        if (replacement < 0) {
            close(endpoints[0]);
            close(endpoints[1]);
            return -1;
        }
        close(endpoints[index]);
        endpoints[index] = replacement;
    }

    /* Bound the startup handshake and dispatch if a child is stopped
     * with its socket still open. Collection uses nonblocking reads. */
    const struct timeval startup_timeout = {.tv_sec = 2};
    if (setsockopt(endpoints[0], SOL_SOCKET, SO_RCVTIMEO,
                   &startup_timeout, sizeof(startup_timeout)) < 0 ||
        setsockopt(endpoints[0], SOL_SOCKET, SO_SNDTIMEO,
                   &startup_timeout, sizeof(startup_timeout)) < 0) {
        close(endpoints[0]);
        close(endpoints[1]);
        return -1;
    }

    pid_t pid = fork();
    if (pid < 0) {
        close(endpoints[0]);
        close(endpoints[1]);
        return -1;
    }
    if (pid == 0) {
        if (setpgid(0, 0) < 0)
            _exit(1);
        const int fd = endpoints[1];
        /* The ranges also close endpoints[0]. Keep only standard streams
         * and this worker's private socket.
         * Otherwise a sibling or a listener inherited across fork can hold
         * a socket open after its actual owner has gone away. */
        if ((fd > 3 && close_range(3, (unsigned)fd - 1, 0) < 0) ||
            close_range((unsigned)fd + 1, ~0U, 0) < 0)
            _exit(1);
        const unsigned char ready = WORKER_IPC_VERSION;
        if (write_frame(fd, &ready, sizeof(ready)))
            _exit(1);
        work(fd, execute);
    }

    close(endpoints[1]);
    worker->fd = endpoints[0];
    worker->pid = pid;
    unsigned char ready;
    return read_frame(worker->fd, &ready, sizeof(ready)) == 0 &&
           ready == WORKER_IPC_VERSION ? 0 : -1;
}

jb_error jb_pool_start(size_t count, jb_execute_job execute, jb_pool **out)
{
    if (!out)
        return JB_INVALID;
    *out = NULL;
    if (!execute || count == 0 || count > JB_WORKERS_MAX)
        return JB_INVALID;

    jb_pool *pool = calloc(1, sizeof(*pool));
    if (!pool)
        return JB_SYSTEM;
    pool->count = count;
    for (size_t index = 0; index < count; ++index)
        pool->workers[index].fd = -1;

    for (size_t index = 0; index < count; ++index) {
        if (start_worker(&pool->workers[index], execute) < 0) {
            jb_pool_stop(pool);
            return JB_SYSTEM;
        }
    }
    *out = pool;
    return JB_OK;
}

jb_error jb_pool_submit(jb_pool *pool, const jb_job *job)
{
    if (!pool || !valid_job(job))
        return JB_INVALID;

    struct worker *available = NULL;
    int outstanding = 0;
    for (size_t index = 0; index < pool->count; ++index) {
        struct worker *worker = &pool->workers[index];
        if (worker->busy) {
            if (worker->job_id == job->id)
                return JB_INVALID;
            outstanding = 1;
            continue;
        }
        (void)reap_worker(worker, WNOHANG);
        if (!worker->pid)
            close_channel(worker);
        if (worker->fd >= 0 && !available)
            available = worker;
    }
    if (!available)
        return outstanding ? JB_FULL : JB_SYSTEM;

    unsigned char frame[JOB_FRAME_BYTES];
    encode_job(job, frame);
    available->job_id = job->id;
    available->busy = 1;
    /* The idle child is waiting for its request. No other request shares
     * this socket, so there is no cycle between a sender and a collector. */
    available->failure = write_frame(available->fd, frame, sizeof(frame));
    if (available->failure) {
        if (available->failure == EAGAIN)
            available->failure = ETIMEDOUT;
        close_channel(available);
    }
    return JB_OK;
}

static int read_response(struct worker *worker)
{
    unsigned char *bytes = worker->incoming;
    while (worker->received < sizeof(worker->incoming)) {
        ssize_t count = recv(worker->fd, bytes + worker->received,
                             sizeof(worker->incoming) - worker->received, MSG_DONTWAIT);
        if (count < 0 && errno == EINTR)
            continue;
        if (count <= 0)
            return count == 0 ? EPIPE : errno;
        worker->received += (size_t)count;
    }
    return 0;
}

static jb_error finish_response(struct worker *worker, jb_response *response, int error)
{
    if (error) {
        close_channel(worker);
        *response = failed_job(worker->job_id, error);
    }
    (void)reap_worker(worker, WNOHANG);
    worker->busy = 0;
    worker->failure = 0;
    worker->received = 0;
    if (!worker->pid)
        close_channel(worker);
    return JB_OK;
}

jb_error jb_pool_collect(jb_pool *pool, jb_response *response)
{
    if (!pool || !response)
        return JB_INVALID;

    for (;;) {
        struct pollfd ready[JB_WORKERS_MAX];
        int outstanding = 0;
        for (size_t index = 0; index < pool->count; ++index) {
            struct worker *worker = &pool->workers[index];
            (void)reap_worker(worker, WNOHANG);
            ready[index] = (struct pollfd){.fd = -1, .events = POLLIN};
            if (!worker->busy) {
                if (!worker->pid)
                    close_channel(worker);
                continue;
            }
            outstanding = 1;
            if (worker->failure)
                return finish_response(worker, response, worker->failure);
            ready[index].fd = worker->fd;
        }
        if (!outstanding)
            return JB_EMPTY;

        /* Periodically reap the direct child even if a callback's child
         * briefly inherited its endpoint before exec. */
        int result = poll(ready, pool->count, 100);
        if (result < 0) {
            if (errno == EINTR)
                continue;
            return JB_SYSTEM;
        }
        for (size_t index = 0; index < pool->count; ++index) {
            struct worker *worker = &pool->workers[index];
            if (!worker->busy || (!ready[index].revents && worker->pid))
                continue;
            int error = read_response(worker);
            if (error == EAGAIN) {
                if (worker->pid)
                    continue;
                error = EPIPE;
            }
            if (!error)
                error = decode_response(worker, response);
            return finish_response(worker, response, error);
        }
    }
}

jb_error jb_pool_stop(jb_pool *pool)
{
    if (!pool)
        return JB_INVALID;

    for (size_t index = 0; index < pool->count; ++index)
        close_channel(&pool->workers[index]);

    /* EOF lets idle workers exit and gives a running callback time to
     * finish its own cleanup. A stopped or wedged worker gets a bounded grace period. */
    jb_error status = JB_OK;
    for (int attempt = 0; attempt < 100; ++attempt) {
        int running = 0;
        for (size_t index = 0; index < pool->count; ++index) {
            struct worker *worker = &pool->workers[index];
            if (reap_worker(worker, WNOHANG) < 0)
                status = JB_SYSTEM;
            running |= worker->pid != 0;
        }
        if (!running)
            break;
        (void)poll(NULL, 0, 10);
    }

    for (size_t index = 0; index < pool->count; ++index) {
        struct worker *worker = &pool->workers[index];
        if (worker->pid && stop_worker_group(worker->pid) < 0)
            status = JB_SYSTEM;
    }
    for (size_t index = 0; index < pool->count; ++index) {
        if (reap_worker(&pool->workers[index], 0) < 0)
            status = JB_SYSTEM;
    }
    free(pool);
    return status;
}

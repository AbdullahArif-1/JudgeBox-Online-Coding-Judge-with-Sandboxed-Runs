#include "transport.h"
#include <arpa/inet.h>
#include <errno.h>
#include <poll.h>
#include <string.h>
#include <sys/socket.h>
#include <time.h>

enum { FRAME_MS = 1000 };

int64_t jb_now_ms(void)
{
    struct timespec now;
    if (clock_gettime(CLOCK_MONOTONIC, &now) < 0) return -1;
    return (int64_t)now.tv_sec * 1000 + now.tv_nsec / 1000000;
}

int jb_address(const char *path, struct sockaddr_un *addr)
{
    if (!path || path[0] != '/' || strlen(path) >= sizeof(addr->sun_path)) {
        errno = EINVAL;
        return -1;
    }
    *addr = (struct sockaddr_un){.sun_family = AF_UNIX};
    strcpy(addr->sun_path, path);
    return 0;
}

/* A single absolute deadline covers header and body, including slow trickles. */
static jb_error transfer(int fd, void *dst, const void *src, size_t len, int64_t end)
{
    /* A stream is a sequence of bytes. One write may need several reads.
       Keep the offset and the original deadline when retrying. */
    size_t at = 0;
    while (at < len) {
        int64_t now = jb_now_ms();
        if (now < 0) return JB_SYSTEM;
        if (now >= end) { errno = ETIMEDOUT; return JB_INVALID; }
        struct pollfd p = {.fd = fd, .events = src ? POLLOUT : POLLIN};
        int n = poll(&p, 1, (int)(end - now));
        if (n < 0 && errno == EINTR) continue;
        if (n < 0) return JB_SYSTEM;
        if (n == 0) { errno = ETIMEDOUT; return JB_INVALID; }
        /* Like write/read, but never block after poll. A closed peer
           must give us an error instead of killing us with SIGPIPE. */
        ssize_t got;
        if (src)
            got = send(fd, (const char *)src + at, len - at, MSG_NOSIGNAL | MSG_DONTWAIT);
        else
            got = recv(fd, (char *)dst + at, len - at, MSG_DONTWAIT);
        if (got < 0 && (errno == EINTR || errno == EAGAIN || errno == EWOULDBLOCK)) continue;
        if (got == 0 || (got < 0 && (errno == ECONNRESET || errno == EPIPE))) return JB_INVALID;
        if (got < 0) return JB_SYSTEM;
        at += (size_t)got;
    }
    return JB_OK;
}

static uint32_t get32(const unsigned char *p)
{
    uint32_t n;
    memcpy(&n, p, sizeof(n));
    return ntohl(n);
}

static void put32(unsigned char *p, uint32_t value)
{
    value = htonl(value);
    memcpy(p, &value, sizeof(value));
}

jb_error jb_read_request(int fd, jb_job *job)
{
    unsigned char h[16];
    if (fd < 0 || !job) return JB_INVALID;
    int64_t end = jb_now_ms() + FRAME_MS;
    jb_error rc = transfer(fd, h, NULL, sizeof(h), end);
    if (rc != JB_OK) return rc;
    int submission = !memcmp(h, "JBOX\1\3", 6);
    if ((!submission && memcmp(h, "JBOX\1\1", 6)) || h[6] || (h[7] != 1 && h[7] != 2) ||
        get32(h + 12) > JB_INPUT_MAX) return JB_INVALID;
    *job = (jb_job){.id = get32(h + 8), .fixture_id = h[7],
                    .language = h[7] == 1 ? JB_C : JB_CPP, .input_len = get32(h + 12)};
    if (submission) {
        unsigned char size[4];
        rc = transfer(fd, size, NULL, sizeof(size), end);
        if (rc != JB_OK) return rc;
        job->source_len = get32(size);
        if (!job->source_len || job->source_len > JB_SOURCE_MAX) return JB_INVALID;
        rc = transfer(fd, job->source, NULL, job->source_len, end);
        if (rc != JB_OK) return rc;
    }
    return transfer(fd, job->input, NULL, job->input_len, end);
}

jb_error jb_write_request(int fd, const jb_job *job)
{
    if (fd < 0 || !job || (job->fixture_id != 1 && job->fixture_id != 2) ||
        job->input_len > JB_INPUT_MAX || job->source_len > JB_SOURCE_MAX) return JB_INVALID;
    unsigned char h[16] = "JBOX\1\1";
    if (job->source_len) h[5] = 3;
    h[7] = (unsigned char)job->fixture_id;
    put32(h + 8, job->id);
    put32(h + 12, (uint32_t)job->input_len);
    int64_t end = jb_now_ms() + FRAME_MS;
    jb_error rc = transfer(fd, NULL, h, sizeof(h), end);
    if (rc == JB_OK && job->source_len) {
        unsigned char size[4];
        put32(size, (uint32_t)job->source_len);
        rc = transfer(fd, NULL, size, sizeof(size), end);
        if (rc == JB_OK) rc = transfer(fd, NULL, job->source, job->source_len, end);
    }
    if (rc == JB_OK) rc = transfer(fd, NULL, job->input, job->input_len, end);
    return rc;
}

jb_error jb_receive_result(int fd, jb_response *r, int timeout_ms)
{
    if (fd < 0 || !r || timeout_ms <= 0) return JB_INVALID;
    unsigned char h[20];
    int64_t end = jb_now_ms() + timeout_ms;
    jb_error rc = transfer(fd, h, NULL, sizeof(h), end);
    if (rc != JB_OK) return rc;
    if (memcmp(h, "JBOX\1\2", 6) || h[6] > JB_INTERNAL_ERROR || h[7] > 3 ||
        get32(h + 12) > JB_CAPTURE_MAX || get32(h + 16) > JB_CAPTURE_MAX) return JB_INVALID;
    *r = (jb_response){.id = get32(h + 8), .verdict = (jb_verdict)h[6]};
    jb_capture *out = &r->execution.out, *err = &r->execution.err;
    out->len = get32(h + 12);
    err->len = get32(h + 16);
    out->truncated = h[7] & 1;
    err->truncated = (h[7] >> 1) & 1;
    rc = transfer(fd, out->data, NULL, out->len, end);
    if (rc == JB_OK) rc = transfer(fd, err->data, NULL, err->len, end);
    return rc;
}

jb_error jb_read_response(int fd, jb_response *r)
{
    return jb_receive_result(fd, r, FRAME_MS);
}

jb_error jb_write_response(int fd, const jb_response *r)
{
    if (fd < 0 || !r || (unsigned)r->verdict > JB_INTERNAL_ERROR) return JB_INVALID;
    const jb_capture *out = &r->execution.out, *err = &r->execution.err;
    if (out->len > JB_CAPTURE_MAX || err->len > JB_CAPTURE_MAX) return JB_INVALID;
    unsigned char h[20] = "JBOX\1\2";
    h[6] = (unsigned char)r->verdict;
    h[7] = (out->truncated != 0) | ((err->truncated != 0) << 1);
    put32(h + 8, r->id);
    put32(h + 12, (uint32_t)out->len);
    put32(h + 16, (uint32_t)err->len);
    int64_t end = jb_now_ms() + FRAME_MS;
    jb_error rc = transfer(fd, NULL, h, sizeof(h), end);
    if (rc == JB_OK) rc = transfer(fd, NULL, out->data, out->len, end);
    if (rc == JB_OK) rc = transfer(fd, NULL, err->data, err->len, end);
    return rc;
}

#include "transport.h"
#include <errno.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/random.h>
#include <sys/socket.h>
#include <unistd.h>

static const char *const names[] = {
    "Accepted", "Wrong Answer", "Compilation Error", "Runtime Error",
    "Time Limit Exceeded", "Memory Limit Exceeded", "Output Limit Exceeded", "Internal Error"
};

int main(int argc, char **argv)
{
    if (argc < 4 || argc > 5 || (strcmp(argv[2], "c") && strcmp(argv[2], "cpp"))) {
        fprintf(stderr, "Usage: %s /absolute/socket c|cpp INPUT [JOB_ID]\n", argv[0]);
        return 2;
    }
    jb_job job = {.fixture_id = !strcmp(argv[2], "c") ? 1 : 2, .input_len = strlen(argv[3])};
    if (job.input_len > JB_INPUT_MAX) { fputs("input too long\n", stderr); return 2; }
    memcpy(job.input, argv[3], job.input_len);
    if (argc == 5) {
        char *end;
        errno = 0;
        unsigned long id = strtoul(argv[4], &end, 10);
        if (!argv[4][0] || strspn(argv[4], "0123456789") != strlen(argv[4]) ||
            *end || errno || id > UINT32_MAX) { fputs("invalid job ID\n", stderr); return 2; }
        job.id = (uint32_t)id;
    } else {
        ssize_t n;
        do { n = getrandom(&job.id, sizeof(job.id), 0); } while (n < 0 && errno == EINTR);
        if (n != sizeof(job.id)) { perror("getrandom"); return 1; }
    }
    struct sockaddr_un addr;
    if (jb_address(argv[1], &addr) < 0) { perror("socket path"); return 2; }
    int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    if (fd < 0) { perror("socket"); return 1; }
    int rc = 1;
    if (connect(fd, (struct sockaddr *)&addr, sizeof(addr)) < 0) {
        perror("connect");
    } else {
        jb_response result;
        if (jb_write_request(fd, &job) != JB_OK ||
            jb_receive_result(fd, &result, 60000) != JB_OK || result.id != job.id) {
            fputs("missing, invalid or mismatched response\n", stderr);
        } else {
            printf("Job %u | %s\n", result.id, names[result.verdict]);
            if (result.execution.out.len) fwrite(result.execution.out.data, 1, result.execution.out.len, stdout);
            if (result.execution.err.len) fwrite(result.execution.err.data, 1, result.execution.err.len, stderr);
            if (result.execution.out.truncated || result.execution.err.truncated)
                fputs("\n[capture truncated]\n", stderr);
            rc = ferror(stdout) || ferror(stderr) || fflush(stdout) == EOF ? 1 : 0;
        }
    }
    /* Success, timeout and bad replies all release the same descriptor. */
    close(fd);
    return rc;
}

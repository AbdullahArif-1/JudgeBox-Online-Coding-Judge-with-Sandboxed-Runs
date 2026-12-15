/* Test-only peer for an inherited socketpair endpoint. No jobs are executed. */
#include "judge.h"
#include <stdlib.h>
#include <unistd.h>

int main(int argc, char **argv)
{
    if (argc != 2) return 2;
    int fd = atoi(argv[1]);
    jb_job job;
    jb_error rc = jb_read_request(fd, &job);
    if (rc == JB_OK) {
        jb_response r = {.id = job.id, .verdict = JB_WRONG_ANSWER};
        r.execution.out.data[0] = (unsigned char)job.language;
        r.execution.out.len = 1;
        r.execution.err.len = job.input_len < JB_CAPTURE_MAX ? job.input_len : JB_CAPTURE_MAX;
        r.execution.err.truncated = job.input_len > r.execution.err.len;
        for (size_t n = 0; n < r.execution.err.len; n++) r.execution.err.data[n] = job.input[n];
        rc = jb_write_response(fd, &r);
    }
    close(fd);
    return rc == JB_OK ? 0 : rc == JB_INVALID ? 1 : 2;
}

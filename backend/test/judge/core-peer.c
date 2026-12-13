/* Standalone transport test. Node supplies a connected stream on descriptor 3.
 * Use the real v1 codec and judging callback without starting a listener. */
#include "transport.h"
#include <fcntl.h>
#include <unistd.h>

int main(void)
{
    const int fd = 3;
    jb_job job;
    jb_response response;
    if (fcntl(fd, F_SETFD, FD_CLOEXEC) < 0 || jb_read_request(fd, &job) != JB_OK)
        return 1;
    job.limits = (jb_limits){.cpu_sec = 1, .memory_kib = 131072, .wall_ms = 500};
    if (jb_execute_fixture(&job, &response) != JB_OK)
        return 2;
    if (jb_write_response(fd, &response) != JB_OK)
        return 3;
    return close(fd) != 0;
}

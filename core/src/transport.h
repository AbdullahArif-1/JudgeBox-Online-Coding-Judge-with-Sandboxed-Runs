#ifndef JUDGEBOX_TRANSPORT_H
#define JUDGEBOX_TRANSPORT_H
#include "judge.h"
#include <sys/un.h>

/* The public header defines the v1 frame. These helpers are local to the CLI. */
int jb_address(const char *path, struct sockaddr_un *addr);
int64_t jb_now_ms(void);
jb_error jb_receive_result(int fd, jb_response *response, int timeout_ms);
jb_error jb_execute_fixture(const jb_job *job, jb_response *response);
int jb_serve(void);
int jb_isolate_build(const char *directory);
int jb_isolate_run(const char *program);
jb_error jb_submit(const jb_job *job, jb_response *response);
#endif

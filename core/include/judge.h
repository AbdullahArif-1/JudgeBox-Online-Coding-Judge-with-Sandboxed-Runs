#ifndef JUDGEBOX_JUDGE_H
#define JUDGEBOX_JUDGE_H

#include <stddef.h>
#include <stdint.h>

enum {
    JB_INPUT_MAX = 32768, JB_CAPTURE_MAX = 4096, JB_SOURCE_MAX = 65536,
    JB_PATH_MAX = 4096, JB_QUEUE_MAX = 32, JB_WORKERS_MAX = 4,
    JB_PROTOCOL_VERSION = 1
};

typedef enum {
    JB_OK, JB_INVALID, JB_SYSTEM, JB_FULL, JB_EMPTY
} jb_error;
typedef enum { JB_C = 1, JB_CPP = 2 } jb_language;
typedef struct { uint32_t cpu_sec, memory_kib, wall_ms; } jb_limits;

typedef struct {
    uint32_t id;
    uint16_t fixture_id;
    jb_language language;
    jb_limits limits;
    size_t source_len;
    unsigned char source[JB_SOURCE_MAX];
    size_t input_len;
    unsigned char input[JB_INPUT_MAX];
} jb_job;

typedef struct {
    size_t len;
    int truncated;
    unsigned char data[JB_CAPTURE_MAX];
} jb_capture;

typedef struct {
    int waited;                 /* wait_status is valid when waited is set. */
    int wait_status;
    int os_error;               /* errno for infrastructure failures. */
    int deadline_expired;
    int memory_denied; /* observed allocation failure in the execution child */
    uint64_t elapsed_ms, user_us, system_us, max_rss_kib;
} jb_process;

typedef struct {
    jb_process process;
    jb_capture diagnostics;
    char program[JB_PATH_MAX];  /* Owned only after successful compilation. */
} jb_compilation;

typedef struct {
    jb_process process;
    jb_capture out, err;
} jb_execution;

typedef struct {
    int (*child_setup)(const jb_limits *limits); /* 0 or positive errno */
    int (*expired)(const jb_limits *limits, uint64_t elapsed_ms);
} jb_policy;

typedef enum {
    JB_ACCEPTED = 0, JB_WRONG_ANSWER, JB_COMPILE_ERROR, JB_RUNTIME_ERROR,
    JB_TIME_LIMIT, JB_MEMORY_LIMIT, JB_OUTPUT_LIMIT, JB_INTERNAL_ERROR
} jb_verdict;

typedef struct {
    uint32_t id;
    jb_verdict verdict;
    jb_execution execution;
} jb_response;

jb_error jb_compile(jb_language language, const char *source, jb_compilation *result);
jb_error jb_dispose_program(jb_compilation *result);
jb_error jb_run(const char *program, const unsigned char *input, size_t input_len,
                const jb_limits *limits, const jb_policy *policy, jb_execution *result);

/* Zain */
int jb_apply_limits(const jb_limits *limits);
int jb_deadline_expired(const jb_limits *limits, uint64_t elapsed_ms);
jb_verdict jb_classify(jb_error status, const jb_compilation *build,
                       const jb_execution *run, const unsigned char *expected,
                       size_t expected_len);

/* Mobeen */
typedef struct jb_queue jb_queue;
typedef struct jb_pool jb_pool;
typedef jb_error (*jb_execute_job)(const jb_job *job, jb_response *response);
jb_error jb_queue_create(size_t capacity, jb_queue **out);
jb_error jb_queue_push(jb_queue *queue, const jb_job *job);
jb_error jb_queue_pop(jb_queue *queue, jb_job *job);
void jb_queue_destroy(jb_queue *queue);
jb_error jb_pool_start(size_t count, jb_execute_job execute, jb_pool **out);
jb_error jb_pool_submit(jb_pool *pool, const jb_job *job);
jb_error jb_pool_collect(jb_pool *pool, jb_response *response);
jb_error jb_pool_stop(jb_pool *pool);

/* Shujaan */
jb_error jb_read_request(int fd, jb_job *job);
jb_error jb_write_request(int fd, const jb_job *job);
jb_error jb_read_response(int fd, jb_response *response);
jb_error jb_write_response(int fd, const jb_response *response);

#endif

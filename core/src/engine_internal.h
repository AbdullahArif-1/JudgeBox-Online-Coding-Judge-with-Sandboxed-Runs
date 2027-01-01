#ifndef JUDGEBOX_ENGINE_INTERNAL_H
#define JUDGEBOX_ENGINE_INTERNAL_H
#include "judge.h"

/* A NULL err merges stderr into out for compiler diagnostics. */
typedef struct {
    char *const *argv;
    const unsigned char *input;
    size_t input_len;
    const jb_limits *limits;
    const jb_policy *policy;
    jb_capture *out, *err;
    jb_process *process;
    int (*isolate)(const char *path);
    const char *path;
    int trace_memory;
} jb_command;
jb_error jb_execute(const jb_command *command);
/* Optional output in a private directory owned by the caller. With a
 * supplied path, the caller removes even a partial compiler output. */
jb_error jb_compile_to(jb_language language, const char *source, const char *output,
                       jb_compilation *result);
#endif

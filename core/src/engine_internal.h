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
} jb_command;
jb_error jb_execute(const jb_command *command);
#endif

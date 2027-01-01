#include "engine_internal.h"
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <unistd.h>

static const char workspace[] = "/tmp/judgebox-XXXXXX";
static const char suffix[] = "/program";

jb_error jb_dispose_program(jb_compilation *result)
{
    if (!result) return JB_INVALID;
    if (!result->program[0]) return JB_OK;
    /* Only remove paths shaped like our own mkdtemp workspace. */
    size_t len = sizeof(workspace) - 1;
    if (strnlen(result->program, JB_PATH_MAX) != len + sizeof(suffix) - 1 ||
        strncmp(result->program, workspace, len - 6) ||
        memchr(result->program + len - 6, '/', 6) ||
        strcmp(result->program + len, suffix)) return JB_INVALID;

    char dir[sizeof(workspace)];
    memcpy(dir, result->program, len);
    dir[len] = '\0';
    if ((unlink(result->program) < 0 && errno != ENOENT) ||
        (rmdir(dir) < 0 && errno != ENOENT)) {
        result->process.os_error = errno;
        return JB_SYSTEM;
    }
    result->program[0] = '\0';
    return JB_OK;
}

jb_error jb_compile_to(jb_language language, const char *source, const char *output,
                       jb_compilation *result)
{
    if (!result) return JB_INVALID;
    *result = (jb_compilation){0};
    if ((language != JB_C && language != JB_CPP) || !source || source[0] != '/' ||
        strnlen(source, JB_PATH_MAX) == JB_PATH_MAX) return JB_INVALID;

    struct stat st;
    int rc;
    do { rc = stat(source, &st); } while (rc < 0 && errno == EINTR);
    if (rc < 0) {
        result->process.os_error = errno;
        return JB_SYSTEM;
    }
    if (!S_ISREG(st.st_mode) || st.st_size > JB_SOURCE_MAX) return JB_INVALID;

    if (output) {
        if (output[0] != '/' || strnlen(output, JB_PATH_MAX) == JB_PATH_MAX) return JB_INVALID;
        strcpy(result->program, output);
    } else {
        char dir[sizeof(workspace)];
        memcpy(dir, workspace, sizeof(dir));
        if (!mkdtemp(dir)) {
            result->process.os_error = errno;
            return JB_SYSTEM;
        }
        snprintf(result->program, sizeof(result->program), "%s%s", dir, suffix);
    }
    /* Pass arguments directly to execvp. No shell parses the source path. */
    char *argv[] = {language == JB_C ? "gcc" : "g++",
                    language == JB_C ? "-std=c17" : "-std=c++17",
                    "-x", language == JB_C ? "c" : "c++",
                    "-o", result->program, (char *)source, NULL};
    jb_command command = {.argv = argv, .out = &result->diagnostics,
                          .process = &result->process};
    jb_error status = jb_execute(&command);
    /* A compiler can launch correctly and still reject the source. */
    if (status != JB_OK || !WIFEXITED(result->process.wait_status) ||
        WEXITSTATUS(result->process.wait_status) != 0) {
        if (output) result->program[0] = '\0';
        else if (jb_dispose_program(result) != JB_OK) return JB_SYSTEM;
    }
    return status;
}

jb_error jb_compile(jb_language language, const char *source, jb_compilation *result)
{
    return jb_compile_to(language, source, NULL, result);
}

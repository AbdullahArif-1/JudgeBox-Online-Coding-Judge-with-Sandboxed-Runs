#include "judge.h"
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/wait.h>

int main(int argc, char **argv)
{
    if (argc != 2 || (strcmp(argv[1], "c") && strcmp(argv[1], "cpp"))) {
        fputs("Usage: ./build/engine-demo c|cpp\n", stderr);
        return 2;
    }
    jb_language language = strcmp(argv[1], "c") == 0 ? JB_C : JB_CPP;
    char *source = realpath(language == JB_C ? "examples/echo.c" : "examples/echo.cpp", NULL);
    if (!source) { perror("fixture"); return 1; }
    jb_compilation build;
    jb_error status = jb_compile(language, source, &build);
    free(source);
    if (status != JB_OK || !build.program[0]) {
        fwrite(build.diagnostics.data, 1, build.diagnostics.len, stderr);
        fprintf(stderr, "Compilation failed (API %d, errno %d)\n", status, build.process.os_error);
        jb_dispose_program(&build);
        return 1;
    }
    static const unsigned char input[] = "Hello from JudgeBox\n";
    jb_limits limits = {0};
    jb_execution run;
    status = jb_run(build.program, input, sizeof(input) - 1, &limits, NULL, &run);
    int failed = jb_dispose_program(&build) != JB_OK;
    if (status != JB_OK || !run.process.waited || !WIFEXITED(run.process.wait_status)) {
        fprintf(stderr, "Run failed (API %d, errno %d)\n", status, run.process.os_error);
        return 1;
    }
    fwrite(run.out.data, 1, run.out.len, stdout);
    fwrite(run.err.data, 1, run.err.len, stderr);
    printf("Exit %d, stdout %zu bytes, stderr %zu bytes\n",
           WEXITSTATUS(run.process.wait_status), run.out.len, run.err.len);
    return failed || WEXITSTATUS(run.process.wait_status) != 0;
}

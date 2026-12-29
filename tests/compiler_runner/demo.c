#include "judge.h"
#include <stdio.h>
#include <unistd.h>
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
    printf("Parent PID %ld compiling %s with %s in a child\n", (long)getpid(),
           language == JB_C ? "echo.c" : "echo.cpp", language == JB_C ? "gcc" : "g++");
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
    printf("Compiler child reaped, exit %d. Running Echo in a new child.\n",
           WEXITSTATUS(build.process.wait_status));
    printf("Input: %s", input);
    fflush(stdout);
    jb_limits limits = {0};
    jb_execution run;
    status = jb_run(build.program, input, sizeof(input) - 1, &limits, NULL, &run);
    int failed = jb_dispose_program(&build) != JB_OK;
    if (failed) fputs("Cleanup failed\n", stderr);
    if (status != JB_OK || !run.process.waited || !WIFEXITED(run.process.wait_status)) {
        fprintf(stderr, "Run failed (API %d, errno %d)\n", status, run.process.os_error);
        return 1;
    }
    fputs("Output: ", stdout);
    fwrite(run.out.data, 1, run.out.len, stdout);
    fwrite(run.err.data, 1, run.err.len, stderr);
    printf("Child reaped. Exit %d, stdout %zu bytes, stderr %zu bytes\n",
           WEXITSTATUS(run.process.wait_status), run.out.len, run.err.len);
    if (!failed) puts("Temporary program and directory cleaned up.");
    return failed || WEXITSTATUS(run.process.wait_status) != 0;
}

#include "judge.h"
#include <stdio.h>
#include <string.h>

/* Sweep all legal lengths. Bytes beyond out.len must never affect a verdict. */
int main(void)
{
    const jb_compilation build = {.process.waited = 1};
    jb_execution run = {.process.waited = 1};
    unsigned char expected[JB_CAPTURE_MAX];
    size_t checks = 0;
    for (size_t i = 0; i < sizeof(expected); ++i)
        expected[i] = (unsigned char)i;  /* Includes NULs and bytes above 127. */

    for (size_t len = 0; len <= sizeof(expected); ++len) {
        run.out.len = len;
        memcpy(run.out.data, expected, len);
        if (len < sizeof(expected)) run.out.data[len] = expected[len] ^ 1;
        if (jb_classify(JB_OK, &build, &run, expected, len) != JB_ACCEPTED) {
            fprintf(stderr, "FAIL equal binary output at length %zu\n", len);
            return 1;
        }
        ++checks;
        if (!len) continue;

        if (jb_classify(JB_OK, &build, &run, expected, len - 1) != JB_WRONG_ANSWER) {
            fprintf(stderr, "FAIL extra stdout byte at length %zu\n", len);
            return 1;
        }
        run.out.len = len - 1;
        if (jb_classify(JB_OK, &build, &run, expected, len) != JB_WRONG_ANSWER) {
            fprintf(stderr, "FAIL missing stdout byte at length %zu\n", len);
            return 1;
        }
        run.out.len = len;
        run.out.data[len - 1] ^= 1;
        if (jb_classify(JB_OK, &build, &run, expected, len) != JB_WRONG_ANSWER) {
            fprintf(stderr, "FAIL final byte mismatch at length %zu\n", len);
            return 1;
        }
        checks += 3;
    }
    printf("PASS binary output: %zu checks over lengths 0..%d\n", checks, JB_CAPTURE_MAX);
    return 0;
}

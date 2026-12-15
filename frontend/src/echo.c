#include <stdio.h>
int main(void)
{
    int c;
    while ((c = getchar()) != EOF) {
        if (putchar(c) == EOF) return 1;
    }
    return ferror(stdin) || fflush(stdout) == EOF;
}

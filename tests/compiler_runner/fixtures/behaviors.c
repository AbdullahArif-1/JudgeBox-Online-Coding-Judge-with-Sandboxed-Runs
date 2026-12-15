#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <stdio.h>
#include <string.h>
#include <unistd.h>

int main(void)
{
    int mode = getchar();
    if (mode == 'S') return raise(SIGTERM);
    if (mode == 'X') return 127;
    if (mode == 'Q') return 0;
    if (mode == 'T') {
        close(STDOUT_FILENO);
        close(STDERR_FILENO);
        sleep(2);
        return 0;
    }
    if (mode == 'F') {
        for (int fd = 3; fd < 256; fd++) {
            if (fcntl(fd, F_GETFD) != -1 || errno != EBADF) return 3;
        }
        return 0;
    }
    if (mode == 'B') {
        char out[4096], err[4096];
        memset(out, 'o', sizeof(out));
        memset(err, 'e', sizeof(err));
        for (int i = 0; i < 32; i++) {
            if (fwrite(out, 1, sizeof(out), stdout) != sizeof(out) ||
                fwrite(err, 1, sizeof(err), stderr) != sizeof(err)) return 1;
        }
        size_t count = 1;
        while (getchar() != EOF) count++;
        return count == 32768 ? 23 : 2;
    }
    fputs("fixture stderr\n", stderr);
    return 7;
}

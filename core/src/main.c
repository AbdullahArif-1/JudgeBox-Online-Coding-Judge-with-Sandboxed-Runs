#include "transport.h"
#include <stdio.h>
#include <unistd.h>

int main(int argc, char **argv)
{
    if (argc > 2) { fprintf(stderr, "Usage: %s [trusted-fixture-directory]\n", argv[0]); return 2; }
    if (chdir(argc == 2 ? argv[1] : "examples") < 0) { perror("fixture directory"); return 1; }
    return jb_serve();
}

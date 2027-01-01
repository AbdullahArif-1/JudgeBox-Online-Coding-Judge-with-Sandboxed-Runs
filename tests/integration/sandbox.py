"""Only inside the disposable, non-root Compose judge. No unbounded process fan-out."""
import os
import socket
import struct
import time
from pathlib import Path

assert os.getuid() != 0 and Path("/.dockerenv").exists()
assert Path("/sys/fs/cgroup/pids.max").read_text().strip() == "64"
names = ["Accepted", "Wrong Answer", "Compilation Error", "Runtime Error",
         "Time Limit Exceeded", "Memory Limit Exceeded", "Output Limit Exceeded"]
job = 1000000


def check(source, verdict, language=1, hidden=False):
    global job
    job += 1
    start = time.monotonic()
    data = source.encode()
    cases = struct.pack("!II", 2, 2) + b"2\n4\n"
    if hidden:
        cases += struct.pack("!II", 2, 2) + b"3\n6\n"
    with socket.socket(socket.AF_UNIX) as channel:
        channel.settimeout(14)
        channel.connect("/tmp/live.sock")
        channel.sendall(struct.pack("!6sHIII", b"JBOX\1\3", language, job, len(cases), len(data))
                        + data + cases)
        response = channel.makefile("rb").read(8213)
    magic, actual, flags, ident, out, err = struct.unpack("!6sBBIII", response[:20])
    assert magic == b"JBOX\1\2" and ident == job and len(response) == 20 + out + err
    assert actual == verdict, (actual, response)
    print(names[verdict], round((time.monotonic() - start) * 1000), "ms including compile", flush=True)
    if hidden:
        assert response[20:] == b"4\n" and err == flags == 0


double = '#include <stdio.h>\nint main(void){int x;scanf("%d",&x);printf("%d\\n",2*x);}'
check(double, 0, hidden=True)
check('#include <iostream>\nint main(){int n;std::cin>>n;std::cout<<2*n<<"\\n";}', 0, 2, True)
check('#include <stdio.h>\nint main(){int x=getchar();if(x==51)fputs("private",stderr);puts("4");}', 1, hidden=True)
check('int main( {', 2)
check('int main(){return 7;}', 3)
check('int main(){for(;;){}}', 4)
# Only the original process can attempt up to eight forks. The very first
# syscall must be stopped. No child can loop, even if the filter regresses.
check('#include <unistd.h>\nint main(){for(int i=0;i<8;i++)if(fork()==0)_exit(0);}', 3)
check('#include <stdlib.h>\nint main(){void *volatile p=malloc(2147483648ULL);return !p;}', 5)
check('#include <sys/socket.h>\nint main(){socket(AF_INET,SOCK_STREAM,0);}', 3)
check('#include "/etc/hostname"\nint main(){}', 2)
check('#include <stdio.h>\nint main(){if(fopen("/etc/hostname","r"))return 1;puts("4");}', 0)
check('#include <stdio.h>\nint main(){for(int i=0;i<5000;i++)putchar(65);}', 6)
check('#include <stdlib.h>\nint main(){for(int i=0;i<150;i++){void *volatile p=malloc(1048576);if(!p)return 1;}}', 5)
check(double, 0)
assert not list(Path("/scratch").iterdir())
print("PASS sandbox and recovery")

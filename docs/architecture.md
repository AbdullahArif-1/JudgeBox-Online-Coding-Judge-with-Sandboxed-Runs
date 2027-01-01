# JudgeBox architecture

```mermaid
flowchart LR
    T[Instructor] --> UI[React and Monaco]
    S[Student] --> UI
    UI -->|JSON and bearer token| A[Express]
    A <-->|accounts, cases, attempts, rankings| D[(PostgreSQL)]
    A -->|private Unix socket| P[Linux daemon]
    P --> Q[Four waiting FIFO slots]
    Q --> W[Two worker processes]
    W -->|fork and exec| B[GCC or G++]
    B -->|static program in private tmpfs| R[Fresh child per case]
    R -->|pipes and wait4| W
    W -->|verdict and ID| P
    P -->|one reply| A
```

A persistent daemon owns queue order, process groups and the fixed worker count.
Express records a pending ID before dispatch and checks the reply ID before
finalizing it once. A lost reply never triggers automatic resubmission.
History filters by the authenticated user. Lab scores count distinct accepted
published problems per student. Publication checks the instructor role again
in the SQL statement that inserts the problem and both language rows.

## Boundaries

The judge runs without network, capabilities or application secrets. The app
mounts only the IPC volume read-only from the judge. They use the same numeric
UID for the owner-only socket. The compiler sees a clean environment, a private
job directory on a 128 MiB tmpfs and read access to toolchain paths. Landlock
limits filesystem access. A syscall filter allows GCC helpers and denies
network operations. GCC gets 512 MiB of virtual space, five CPU seconds,
eight wall seconds and 16 MiB per regular file. A stalled toolchain causes
worker-group cleanup and automatic restart of the judge container.

A successful build runs once per case under a tighter policy. The static
executable cannot create processes, open files or create sockets.
The parent owns all expected bytes. It drains both streams even after
4096 bytes, samples a monotonic deadline and reaps the child with wait4.
An abnormal worker exit fails outstanding jobs, terminates worker groups
and causes the daemon to reap adopted descendants. Compose starts a fresh
pool. Check failed IDs before submitting again.

The live path requires x86-64 Linux, Landlock ABI 3+, seccomp and tracing
of a direct child. Setup errors fail closed. These controls share the host
kernel. Keep the host patched and dedicated to the class. The trusted
terminal fixtures use the original compiler and runner entry points.
Never point a fixture directory at an upload directory.

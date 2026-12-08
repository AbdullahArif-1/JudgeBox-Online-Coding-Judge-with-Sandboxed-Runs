# Architecture

```mermaid
flowchart LR
    C[Terminal client] -->|private AF_UNIX stream| S[Server and fixture registry]
    S --> Q[Parent FIFO]
    Q --> P[Worker process]
    P --> B[GCC or G++ child]
    B -->|private executable| R[Execution child]
    L[Resource policy] --> R
    R -->|streams and wait status| V[Verdict]
    V -->|job ID and result| S
```

The assembled backend links the three owner modules in one checkout. A request selects a local fixture by ID. The server validates it and resolves the fixture's language, source, expected bytes and teacher-controlled limits. The client supplies bounded input. Each worker uses its own executable path inside the daemon's private build directory. GCC writes temporary files there as well. On worker loss the pool terminates the worker process group. The daemon acts as a Linux child subreaper, waits for orphaned compiler helpers and removes its scratch files before exiting.

Each worker is single-threaded. The compiler and runner own each direct child from fork through wait. The child sets up streams and closes inherited descriptors before exec. A successful exec closes its error-report descriptor automatically. GCC may launch its own compiler tools. The runner fixtures must terminate and must have no descendants. Child output is drained through EOF even when captured storage is full. No remote submission upload, filesystem isolation, privilege isolation or general sandbox is part of this prototype.

The parent owns the queue and the worker pool. Serialize submit and collect calls in the parent event loop. Each worker owns one active job. Dedicated IPC channels isolate workers and preserve response IDs. Shutdown stops intake, accounts for pending work, closes channels and reaps workers. The socket protocol uses explicit fields and network byte order. Never transmit a C struct image.

# Architecture

```mermaid
flowchart LR
    C[Terminal client] -->|loopback TCP| S[Server and fixture registry]
    S --> Q[Parent FIFO]
    Q --> P[Worker process]
    P --> B[GCC or G++ child]
    B -->|private executable| R[Execution child]
    L[Resource policy] --> R
    R -->|streams and wait status| V[Verdict]
    V -->|job ID and result| S
```

The feature branch exercises the compiler and runner directly. The server, queue, pool, limits and verdict are planned owner modules. A request selects a local fixture by ID. The server validates it and resolves the fixture's language, absolute source path, expected bytes and teacher-controlled limits. The client supplies bounded input. A worker owns the compilation result from compilation through final cleanup.

Each worker is single-threaded. The compiler and runner own each direct child from fork through wait. The child sets up streams and closes inherited descriptors before exec. A successful exec closes its error-report descriptor automatically. GCC may launch its own compiler tools. The runner fixtures must terminate and must have no descendants. Child output is drained through EOF even when captured storage is full. No remote submission upload, filesystem isolation, privilege isolation or general sandbox is part of this prototype.

The parent owns the queue and the worker pool. Serialize submit and collect calls in the parent event loop. Each worker owns one active job. Dedicated IPC channels isolate workers and preserve response IDs. Shutdown stops intake, accounts for pending work, closes channels and reaps workers. The TCP protocol uses explicit fields and network byte order. Never transmit a C struct image.

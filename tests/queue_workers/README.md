# Queue and worker tests

Run `bash tests/queue_workers/run.sh` from a Linux checkout. The suite compiles
the queue and pool directly. It forces short sends, short reads and EINTR, and
exercises full queues, result IDs, worker concurrency, loss of a worker, broken
sockets, failed startup and shutdown. It checks waitable children and counts
descriptors through `/proc/self/fd`.

For the full pipeline before the other feature branches are integrated, run
`bash tests/queue_workers/run.sh ENGINE_CHECKOUT LIMITS_CHECKOUT`. The test uses
the checked-in C and C++ echo fixtures, passes binary input through the parent
FIFO, executes both jobs through the real worker callback and asserts both
accepted verdicts. Once both dependencies are present in the same checkout,
the runner detects them automatically.

The queue and pool are separate. A serialized parent event loop holds waiting
jobs in the FIFO and submits only when a worker slot is available. A slot stays
occupied until its response is collected. The parent associates each slot
with the submitted ID, including when a worker disconnects. A failed worker
is retired and the surviving slots continue. If no workers remain, the caller
can stop and restart the pool after collecting outstanding responses.

Callers should collect wanted responses before shutdown. Workers have private
process groups so the parent can terminate any remaining group members after
worker loss or a forced shutdown. The pool waits only for its own worker
PIDs. During normal execution the callback still owns reaping the compiler
and runner children it starts. The test callback in
`test_pipeline.c` demonstrates the existing compiler, runner and verdict
contract with reviewed, terminating fixtures. The terminal and server still
need to connect requests to the FIFO and worker pool.

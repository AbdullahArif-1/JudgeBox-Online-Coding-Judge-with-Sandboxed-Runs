# Shujaan’s OS viva guide

Abdullah Arif completed the remaining integration work while covering Shujaan’s absence, assisted by OpenAI Codex. Use this guide to explain and reproduce the behaviour yourself.

## Follow one job

1. React sends the selected problem ID and student source to Express. The server loads the published cases and records the submitted source digest. The database assigns a submission ID. Two attempts on one problem have different submission IDs.
2. The backend judge adapter connects to /ipc/live.sock. For a terminal demonstration, core/src/client.c opens its own AF_UNIX stream instead. Both clients speak JBOX v1. A socket is a two-way local byte stream. Its pathname lets another process find the listening endpoint.
3. core/src/server.c accepts a new descriptor and retains the listener. core/src/socket.c reads a 16-byte header, checks magic, version, type, fixture and length, then reads exactly that many input bytes. Integers use network byte order. Kind 3 adds a four-byte length and up to 65536 source bytes before the 32768-byte case block.
4. The parent associates a client descriptor with the job ID. It rejects duplicate active IDs. Workers may finish out of order. The parent matches the result to the waiting client, sends a 20-byte header followed by bounded stdout and stderr, then closes that connection. The client checks the ID too. The API saves the outcome under the original submission ID.
5. A short read is normal. Advance by the actual count. Zero on a nonempty read means EOF. EOF halfway through a header is failure. poll waits for readiness, then nonblocking recv or send moves bytes. Recompute remaining time from one monotonic deadline, including after EINTR. Otherwise a slow sender could reset the timer with each byte. The request budget is one second. The terminal client allows 60 seconds for a judged reply.

## Pipes and descriptors

A descriptor is a small integer in one process. Standard input, output and error normally use 0, 1 and 2. A pipe has a read end and a write end. After fork both processes inherit both ends. For a child sending one byte to its parent, trace these operations in order.

```c
// Teaching sketch for the successful path
int p[2];
if (pipe(p) == -1) return 1;
pid_t pid = fork();
if (pid == 0) {
    close(p[0]);
    ssize_t n = write(p[1], "A", 1);
    close(p[1]);
    _exit(n == 1 ? 0 : 1);
}
close(p[1]);
if (pid < 0) { close(p[0]); return 1; }
char byte;
ssize_t n = read(p[0], &byte, 1);
close(p[0]);
int status;
while (waitpid(pid, &status, 0) < 0)
    if (errno != EINTR) return 1;
return !(n == 1 && byte == 'A' && WIFEXITED(status) && WEXITSTATUS(status) == 0);
```

In full code retry interrupted I/O and bound waits. A forgotten write end can prevent EOF. Study core/src/runner.c for child stream redirection with dup2 and parent collection. The socket code uses send with MSG_NOSIGNAL to handle a disconnected reader without dying. tests/protocol/test_wire.py splits frames deliberately. tests/integration/run.py checks the real daemon and compares /proc descriptor counts.

## Second module ? Mobeen?s FIFO

core/src/queue.c stores copies in a bounded circular array. With capacity three, push A, B, C. Pop A and push D. The tail wraps to index zero because (head + size) % capacity is (1 + 2) % 3. The remaining order is B, C, D. A full queue refuses another push. Only the parent changes the queue. core/src/worker.c dispatches work to processes. FIFO describes dispatch order, while execution time determines completion order.

## Docker and GitHub Actions

compose.yaml connects services. demo/Dockerfile builds this checkout. demo/prepare.sh generates persistent secrets, demo/init.mjs migrates and seeds, demo/judge.sh publishes the socket link and demo/live.mjs serves the application. The database has no host port. The judge has no network. CI workflows in .github/workflows run Linux tests, Valgrind, PostgreSQL, frontend and a real Compose rehearsal. Inspect a failing step before repeating a run.

## Twenty quick questions

1. What is IPC? Processes exchanging data.
2. Why use IPC? Separate processes normally have separate address spaces.
3. What does pipe return on success? Zero, with two descriptors in the array.
4. Which end reads? Index zero.
5. What does fork return to the child? Zero.
6. Why close unused ends? To release references and allow EOF.
7. Can one read receive half a header? Yes, streams have no message boundaries.
8. How do we know body size? Read and validate the length field.
9. Why limit input? To bound memory and work.
10. What is EINTR? A signal interrupted a call.
11. Why use poll? To wait for readiness with a time limit.
12. Why monotonic time? Wall clock adjustments cannot move the deadline.
13. What is AF_UNIX? A local socket address family.
14. What does accept return? A new connected descriptor.
15. Why a job ID? To route out-of-order replies correctly.
16. What does dup2 do? Makes one descriptor refer to the same open file as another.
17. Why waitpid? To collect child status and reap the child.
18. What is FIFO? The oldest queued job leaves first.
19. Why use volumes? To preserve data or share the local socket across containers.
20. What does CI prove? The specified checks passed on the tested revision and environment.

## Five short exercises

1. Compile the pipe sketch with unistd.h, errno.h and sys/wait.h inside main. Change both copies of A to B and check the exit status.
2. Write two bytes in separate calls and loop until the parent reads both.
3. In a local test copy, split a request after byte three. Run make test-protocol.
4. Send a response with a different job ID and explain the client failure.
5. Trace a capacity-two queue across push, push, pop, push. Check the order with make test-queue.

## Two-minute demonstration

**0–30 seconds.** Show docker compose ps and the private forwarded port. Explain that the browser speaks HTTP to Express and the judge listens only on a Linux socket. Sign in privately and open an Echo problem.

**30–60 seconds.** Submit the unchanged C starter. Point out the problem ID and new submission ID. Explain how the parent reads a bounded frame and places the job in the FIFO. A worker compiles and runs the submitted program with redirected streams.

**60–90 seconds.** Show the verdict and reopen the same ID from Submissions. Explain why the ID matters when two workers finish in reverse order. Show the leaderboard and explain why repeating an acceptance earns no extra point.

**90?120 seconds.** Show make test-protocol and point to the partial-frame test. Explain how a deadline releases a stalled reader, why closing a pipe matters and how a later valid request succeeds. Sign out.

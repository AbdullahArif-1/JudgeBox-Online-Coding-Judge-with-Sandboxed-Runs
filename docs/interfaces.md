# Shared interfaces

The complete public declarations are in [judge.h](../core/include/judge.h). Inputs and result pointers are borrowed for the duration of a call. Each call needs distinct input and output storage. Results may be stack or heap allocated. Streams are binary and length-delimited. One worker runs one job at a time.

| API | Contract |
| --- | --- |
| jb_compile(language, source, result) | Use a NUL-terminated absolute path shorter than 4096 bytes to a stable trusted regular file up to 65536 bytes. The language selects GCC C17 or G++ C++17. Combined diagnostics use one 4096-byte capture. A compiler exit, including source rejection, yields JB_OK with waited and raw wait_status. A successful build returns an absolute private executable path. |
| jb_dispose_program(result) | Release the executable and private directory created by the compiler. Call after every build attempt, including infrastructure errors. Preserve the result and retry on cleanup errors. An empty program path is already disposed. |
| jb_run(program, input, input_len, limits, policy, result) | Execute an absolute local compiler output. Supply 0–32768 bytes. NULL input is allowed at length zero. Capture up to 4096 bytes independently on stdout and stderr. Truncation reports additional bytes consumed. Return JB_OK for ordinary exits and signals, JB_INVALID for invalid arguments, JB_SYSTEM for OS errors. |
| jb_apply_limits(limits) | Child hook. Return zero or a positive errno. Use CPU seconds and peak-address-space limit in KiB. Zero disables the respective limit. |
| jb_deadline_expired(limits, elapsed_ms) | Parent hook. A nonzero result requests termination of the direct child. Wall time uses monotonic milliseconds. Zero wall_ms disables the deadline. |
| jb_classify(status, build, run, expected, expected_len) | Return a verdict using infrastructure status first, then build outcome, then run evidence and byte-exact stdout comparison. run may be NULL after build failure. NULL expected is valid for zero length. Enforce expected_len <= JB_CAPTURE_MAX. Define and test precedence in Zain's PR. |

Supply limits for every run. A NULL policy is valid with all limits disabled. Nonzero CPU or memory requires child_setup, nonzero wall time requires expired. Hook functions run synchronously. The child hook must be safe after fork. The parent samples elapsed time during I/O and while waiting for child exit. Zain owns policy decisions. Abdullah owns termination and reaping. The caller interprets WIFEXITED/WEXITSTATUS or WIFSIGNALED/WTERMSIG only if waited is set. elapsed_ms includes setup, user_us and system_us use microseconds and max_rss_kib is Linux wait4 peak RSS for the waited process. Resource totals follow Linux child accounting. Truncation and abnormal exit are raw evidence.

| API | Contract |
| --- | --- |
| jb_queue_create(capacity, out) | Allocate a parent-owned FIFO with capacity 1–32. On failure set *out to NULL when provided. |
| jb_queue_push(queue, job) / jb_queue_pop(queue, job) | Copy a complete validated job by value, return JB_FULL or JB_EMPTY without mutation on capacity errors. |
| jb_queue_destroy(queue) | Free storage, NULL is allowed. |
| jb_pool_start(count, execute, out) | Fork 1–4 workers with the supplied job callback. Roll back partial startup. Return the handle to the parent. |
| jb_pool_submit(pool, job) | Accept a job by value or return JB_FULL under backpressure. Parent supplies unique IDs until collected. |
| jb_pool_collect(pool, response) | Block for any outstanding response, return JB_EMPTY when none. Match IDs even on worker failure. |
| jb_pool_stop(pool) | Caller collects desired responses first. Stop workers, close endpoints, reap and release pool. |
| jb_read_request(fd, job) / jb_write_request(fd, job) | Read/write exactly one request, handling partial I/O, EINTR and disconnects. The server supplies limits from its registry. |
| jb_read_response(fd, response) / jb_write_response(fd, response) | Read/write one bounded result. Transport borrows fd. Caller closes it. |

Core transport helpers return JB_INVALID for malformed or truncated frames and JB_SYSTEM for local OS failures. Dedicated worker IPC can use versioned local framing. The version 1 stream frame is independent of ABI padding.

## Stream protocol version 1

One request and response per connection. Unsigned multibyte fields are big-endian. Request header in order is magic (4 ASCII bytes JBOX), version (u8 = 1), kind (u8 = 1), fixture_id (u16), job id (u32), input_len (u32), then input bytes. Fixture 1 selects a reviewed C echo program and fixture 2 selects a reviewed C++ echo program. Future registry changes require agreement. Reject unknown IDs and lengths beyond JB_INPUT_MAX before allocating or reading a payload. The reader fills language from the registry. The client cannot set limits or choose filesystem paths.

Response header is magic JBOX, version (u8 = 1), kind (u8 = 2), verdict (u8, header enum values 0–7), flags (u8, bit 0 stdout truncated, bit 1 stderr truncated), job id (u32), stdout_len (u32), stderr_len (u32). Append stdout then stderr bytes. Each length is at most JB_CAPTURE_MAX. Reject reserved flags. The wire response carries no raw wait status or accounting. Initialize those local fields to zero when decoding. Close malformed connections without dispatch. A server may enforce stricter per-connection deadlines and must bound its error reporting.

## Sprint 1 Unix socket binding

The framing above also operates on the private AF_UNIX stream used by the terminal program. The daemon creates a new owner-only directory under /tmp and prints its absolute socket path. It checks filesystem identity at removal. Existing pathnames cannot be supplied as a bind destination.

IDs are chosen by clients and must be unique among admitted jobs. A duplicate or full queue returns Internal Error with the same request ID and a bounded stderr reason. Invalid framing closes the connection. No grading callback runs for rejected requests. The daemon admits two executing and four queued jobs. A worker-completion semaphore wakes the scheduling logic during its 10 ms polling cycle. The parent serializes FIFO and pool calls and uses the returned ID to select the waiting connection.

The operator selects a trusted directory containing echo.c and echo.cpp. The answer for this exercise is the exact byte sequence `JudgeBox\n`. Each exercise uses 1 CPU second, 131072 KiB address space and a 500 ms wall deadline. The client selects the exercise that supplies those settings. The public v1 wire format does not encode caller-selected expectations, limits or measurements. Timing and usage appear in the daemon log. Queue admission and duplicate messages use the existing verdict range.

A frame has a one-second transfer deadline. The CLI allows 60 seconds for its result. Executing jobs have a 15-second supervisor budget beyond the normal 500 ms run deadline. After a worker's completion notice, a three-second watchdog bounds blocking pool collection using Linux pidfds. SIGTERM and SIGINT stop intake and drain admitted work. Unexpected worker exit fails outstanding requests, stops the pool and exits the service.

## Student submissions

The web adapter uses version 1, kind 3. Bytes 6–7 select C (1) or C++ (2).
The ID and case-block length follow at offsets 8 and 12. Offset 16 holds a
32-bit source length. Send 1–65536 source bytes, then 1–8 cases in up to
32768 bytes total. Each case contains two 32-bit lengths followed by input
and expected stdout. All integers are unsigned big-endian. The first case
is public. Kind 2 returns only that case's streams or compiler diagnostics,
with the verdict of the first failed case or Accepted. No expected bytes
go to the executable. Hidden cases can affect the verdict and total time.

The FIFO copies jb_job.source and source_len alongside the case block in
input. Worker IPC v2 uses explicit lengths and fixed storage. Kind 1 still
serves local fixtures. In jb_process, memory_denied records a traced
allocation failure before classification. The worker sends verdict 5 when
this flag is set. Neither a high RSS nor SIGSEGV sets the flag.

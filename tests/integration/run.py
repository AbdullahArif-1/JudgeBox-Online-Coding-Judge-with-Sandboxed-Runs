"""Real AF_UNIX -> FIFO -> fixed pool -> GCC/G++ -> runner -> verdict tests."""
import argparse
import contextlib
import os
from pathlib import Path
import re
import select
import shutil
import signal
import socket
import struct
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[2]
CLIENT = ROOT / "build/judge-client"
DAEMON = ROOT / "build/judged"
CASES = ROOT / "tests/integration/fixtures"
EXPECTED = b"JudgeBox\n"
MEMCHECK = bool(os.getenv("MEMCHECK"))
REQUEST = struct.Struct("!4sBBHII")
RESPONSE = struct.Struct("!4sBBBBIII")


def children(pid):
    path = Path(f"/proc/{pid}/task/{pid}/children")
    return [int(x) for x in path.read_text().split()] if path.exists() else []


def check_logs(directory, pids):
    logs = [Path(directory) / f"vg.{pid}" for pid in pids]
    for log in logs:
        data = log.read_text()
        # A worker inherits the parent's reachable FIFO/pool allocations across fork.
        assert "ERROR SUMMARY: 0 errors" in data, data
        descriptors = re.search(r"FILE DESCRIPTORS: (\d+) open \(3 (?:std|inherited)\) at exit\.", data)
        assert descriptors, data
        # Valgrind 3.22 can list its own --log-file as an inherited FD.
        # Check the exact path and provenance of every descriptor beyond stdio.
        extra = re.findall(r"Open file descriptor (\d+): ([^\n]+)\n==\d+==\s+<inherited from parent>", data)
        assert int(descriptors[1]) == 3 + len(extra), data
        assert all(int(fd) > 2 and Path(path) in (logs[0], log) for fd, path in extra), data
        assert "definitely lost: 0 bytes" in data or "All heap blocks were freed" in data, data
        print(log.name, *(line.split("== ", 1)[-1].strip() for line in data.splitlines()
                          if any(x in line for x in ("FILE DESCRIPTORS", "ERROR SUMMARY", "definitely lost:", "still reachable:", "All heap blocks"))))


@contextlib.contextmanager
def server(fixtures=ROOT / "examples", *, failure=False, env=None):
    with tempfile.TemporaryDirectory(prefix="judgebox-vg-") as directory:
        prefix = ["valgrind", "--trace-children=no", "--child-silent-after-fork=no",
                  "--leak-check=full", "--errors-for-leak-kinds=definite,indirect,possible",
                  "--track-fds=yes", "--error-exitcode=98", f"--log-file={directory}/vg.%p"] if MEMCHECK else []
        with subprocess.Popen([*prefix, DAEMON, fixtures], stdout=subprocess.PIPE, text=True, env=env) as proc:
            path = None
            workers = []
            try:
                assert select.select([proc.stdout], [], [], 15)[0], "daemon startup timed out"
                path = Path(proc.stdout.readline().strip())
                assert path.is_socket(), path
                assert path.parent.stat().st_mode & 0o777 == 0o700
                workers = children(proc.pid)
                assert len(workers) == 2, workers
                yield proc, str(path), workers
            finally:
                if proc.poll() is None:
                    proc.terminate()
                try:
                    status = proc.wait(10)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    for pid in workers:
                        with contextlib.suppress(ProcessLookupError):
                            os.killpg(pid, signal.SIGKILL)
                    raise
                assert status == (1 if failure else 0), status
                if path:
                    assert not path.is_socket()
                assert all(not Path(f"/proc/{pid}").exists() for pid in workers), workers
                if MEMCHECK:
                    check_logs(directory, [proc.pid, *workers])


def exact(conn, length):
    data = bytearray()
    while len(data) < length:
        chunk = conn.recv(length - len(data))
        assert chunk, "missing response bytes"
        data.extend(chunk)
    return bytes(data)


def connect(path):
    conn = socket.socket(socket.AF_UNIX)
    conn.settimeout(12)
    conn.connect(path)
    return conn


def submit(path, job, data=EXPECTED):
    conn = connect(path)
    conn.sendall(REQUEST.pack(b"JBOX", 1, 1, 1, job, len(data)) + data)
    return conn


def result(conn, job):
    magic, version, kind, verdict, flags, got, out_n, err_n = RESPONSE.unpack(exact(conn, 20))
    assert (magic, version, kind, got) == (b"JBOX", 1, 2, job)
    assert flags < 4 and out_n <= 4096 and err_n <= 4096
    return verdict, exact(conn, out_n), exact(conn, err_n), flags


def cli(path, lang, data, job, verdict):
    done = subprocess.run([CLIENT, path, lang, data, str(job)], capture_output=True, timeout=15)
    assert done.returncode == 0, done.stderr
    assert done.stdout.splitlines()[0] == f"Job {job} | {verdict}".encode(), done.stdout
    print(done.stdout.decode().strip())
    if done.stderr:
        print(done.stderr.decode().strip())
    return done


def queue_test(path, workers):
    with contextlib.ExitStack() as stack:
        for pid in workers:
            os.kill(pid, signal.SIGSTOP)
            stack.callback(os.kill, pid, signal.SIGCONT)
        batch = [stack.enter_context(submit(path, 100 + i)) for i in range(6)]
        with submit(path, 100) as dup:
            assert result(dup, 100)[:3] == (7, b"", b"duplicate job ID\n")
        with submit(path, 106) as excess:
            assert result(excess, 106)[:3] == (7, b"", b"queue full\n")
        for pid in workers:
            os.kill(pid, signal.SIGCONT)
        until = time.monotonic() + 5
        while not all(children(pid) for pid in workers):
            assert time.monotonic() < until, "did not observe simultaneous worker children"
            time.sleep(.003)
        subprocess.run(["pstree", "-p", str(os.getpid())], check=True)
        for i in reversed(range(len(batch))):
            assert result(batch[i], 100 + i)[:2] == (0, EXPECTED)
    print("PASS two simultaneous worker children, four waiting jobs, duplicate and overflow responses, six IDs")


def interrupted_compilation():
    # A FIFO included by the real compiler holds its preprocessor in place.
    # This makes worker death reproducible after GCC has allocated scratch space.
    with tempfile.TemporaryDirectory(prefix="judgebox-compile-test-") as directory:
        fifo = Path(directory) / "header"
        os.mkfifo(fifo)
        wrapper = Path(directory) / "gcc"
        wrapper.write_text('#!/bin/sh\nexec "$REAL_GCC" -include "$TEST_HEADER" "$@"\n')
        wrapper.chmod(0o700)
        env = dict(os.environ, REAL_GCC=shutil.which("gcc"), TEST_HEADER=str(fifo),
                   PATH=directory + os.pathsep + os.environ["PATH"])
        with server(failure=True, env=env) as (proc, path, workers):
            runtime = Path(path).parent
            scratch = runtime / "build"
            with submit(path, 82) as pending:
                deadline = time.monotonic() + 5
                while True:
                    active = [(worker, gcc, helper) for worker in workers
                              for gcc in children(worker) for helper in children(gcc)]
                    if active and any(scratch.iterdir()):
                        break
                    assert time.monotonic() < deadline, "GCC did not reach compilation"
                    time.sleep(.01)
                worker, gcc, helper = active[0]
                os.kill(worker, signal.SIGKILL)
                assert result(pending, 82)[:3] == (7, b"", b"worker unavailable\n")
                assert proc.wait(timeout=5) == 1
        assert not runtime.exists(), runtime
        assert all(not Path(f"/proc/{pid}").exists() for pid in (gcc, helper))
    print("PASS worker killed during real GCC compilation: job ID, child reaping and scratch cleanup")


def main(demo):
    print("Testing real teammate modules", flush=True)
    with server() as (proc, path, workers):
        baseline = len(list(Path(f"/proc/{proc.pid}/fd").iterdir()))
        worker_fds = [set(p.name for p in Path(f"/proc/{pid}/fd").iterdir()) for pid in workers]
        if not MEMCHECK:
            assert all(len(fds) == 4 for fds in worker_fds), worker_fds
        assert cli(path, "c", EXPECTED.decode(), 41, "Accepted").stdout.endswith(EXPECTED)
        cli(path, "cpp", EXPECTED.decode(), 42, "Accepted")
        subprocess.run(["ps", "-o", "pid,ppid,stat,comm", "-p", ",".join(map(str, [proc.pid, *workers]))], check=True)
        if not MEMCHECK:
            queue_test(path, workers)
        if not demo:
            with submit(path, 321, b"") as conn:
                assert result(conn, 321)[:2] == (1, b"")
            with submit(path, 322, b"a" * 5000) as conn:
                verdict, out, _, flags = result(conn, 322)
                assert (verdict, flags, len(out)) == (6, 1, 4096)
            for frame in (b"JB", REQUEST.pack(b"JBOX", 1, 1, 9, 1, 0),
                          REQUEST.pack(b"JBOX", 1, 1, 1, 1, 32769)):
                with connect(path) as conn:
                    conn.sendall(frame)
                    conn.shutdown(socket.SHUT_WR)
                    assert conn.recv(1) == b""
            with connect(path) as conn:
                conn.sendall(b"J")
                assert conn.recv(1) == b""
            submit(path, 324).close()
            with submit(path, 325) as conn:
                assert result(conn, 325)[0] == 0
            until = time.monotonic() + 10
            while len(list(Path(f"/proc/{proc.pid}/fd").iterdir())) != baseline or any(children(pid) for pid in workers):
                assert time.monotonic() < until, "descriptor or child did not return to baseline"
                time.sleep(.02)
            print("PASS oversized, incomplete and idle clients, disconnect, output limit, FD and child baselines")
            for pid, original in zip(workers, worker_fds):
                assert {p.name for p in Path(f"/proc/{pid}/fd").iterdir()} == original
            print("FD counts before and after jobs:", baseline, "daemon;", [len(fds) for fds in worker_fds], "workers")
        with submit(path, 326) as conn:
            # The preceding connect need not have been accepted when SIGTERM arrives.
            assert result(conn, 326)[0] == 0
        print("PASS daemon and worker cleanup checked on context exit", flush=True)
    for name, verdict in (("wrong","Wrong Answer"), ("compile","Compilation Error"),
                          ("timeout","Time Limit Exceeded"), ("runtime","Runtime Error")):
        with server(CASES / name) as (_, path, _):
            cli(path, "c", EXPECTED.decode(), 50, verdict)
            if name == "compile":
                cli(path, "cpp", "", 51, "Internal Error")  # No registered source on disk.
    if not demo and not MEMCHECK:
        interrupted_compilation()
        # Hold workers before execution so admission and shutdown are observable.
        with server() as (proc, path, workers), contextlib.ExitStack() as stack:
            with contextlib.ExitStack() as paused:
                for pid in workers:
                    os.kill(pid, signal.SIGSTOP)
                    paused.callback(os.kill, pid, signal.SIGCONT)
                jobs = [stack.enter_context(submit(path, i)) for i in (70, 71, 72)]
                with submit(path, 72) as check:
                    assert result(check, 72)[2] == b"duplicate job ID\n"
                proc.terminate()
            for i, conn in enumerate(jobs, 70):
                assert result(conn, i)[:2] == (0, EXPECTED)
        print("PASS SIGTERM drains admitted queued and in-flight jobs")
        with server(failure=True) as (proc, path, workers):
            for pid in workers:
                os.kill(pid, signal.SIGSTOP)
            try:
                with submit(path, 81) as pending, submit(path, 81) as check:
                    assert result(check, 81)[2] == b"duplicate job ID\n"
                    os.kill(workers[0], signal.SIGKILL)
                    os.kill(workers[1], signal.SIGCONT)
                    assert result(pending, 81)[:3] == (7, b"", b"worker unavailable\n")
            finally:
                for pid in workers:
                    with contextlib.suppress(ProcessLookupError):
                        os.kill(pid, signal.SIGCONT)
            assert proc.wait(timeout=5) == 1
        with server(failure=True) as (_, path, _):
            Path(path).unlink()
            Path(path).write_text("preserve")
        assert Path(path).read_text() == "preserve"
        Path(path).unlink()
        Path(path).parent.rmdir()
        print("PASS worker death with an admitted job, mapped failure, peer reaping, replacement entry preserved")
    print("PASS real socket, process, compiler, policy and verdict pipeline")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--demo", action="store_true")
    main(parser.parse_args().demo)

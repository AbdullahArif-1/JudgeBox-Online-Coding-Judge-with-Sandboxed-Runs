"""Independent v1 bytes and terminal-client checks. No judging backend is used."""
import os
from pathlib import Path
import socket
import struct
import subprocess
import tempfile
import time

CLIENT = "./build/judge-client"
CHECK = ["valgrind", "--leak-check=full", "--track-fds=yes", "--error-exitcode=98"] if os.getenv("MEMCHECK") else []
REQ = struct.Struct("!4sBBHII")
RES = struct.Struct("!4sBBBBIII")


def exact(conn, size):
    result = bytearray()
    while len(result) < size:
        data = conn.recv(size - len(result))
        assert data, "unexpected EOF"
        result.extend(data)
    return bytes(result)


def exchange(listener, path, response, valid=False, truncate=False):
    with subprocess.Popen(CHECK + [CLIENT, path, "cpp", "hello", "123456"],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE) as child:
        try:
            conn, _ = listener.accept()
            with conn:
                conn.settimeout(3)
                assert exact(conn, 21) == REQ.pack(b"JBOX", 1, 1, 2, 123456, 5) + b"hello"
                for part in (response[:1], response[1:9], response[9:]):
                    conn.sendall(part)
                    time.sleep(.005)
            out, err = child.communicate(timeout=10)
        finally:
            if child.poll() is None:
                child.kill()
        assert child.returncode == (0 if valid else 1), (child.returncode, err)
        if valid:
            assert out == b"Job 123456 | Wrong Answer\nout\x00"
            assert b"detail" in err
            assert (b"capture truncated" in err) == truncate
        if CHECK:
            assert b"ERROR SUMMARY: 0 errors" in err and b"All heap blocks were freed" in err, err
            assert b"3 open (3 " in err or b"0 open" in err, err
            print(next(line.decode() for line in err.splitlines() if b"ERROR SUMMARY" in line))


def main():
    for index, value in [(0, b"BORK"), (1, 2), (2, 2), (3, 0), (3, 257), (5, 32769)]:
        fields = [b"JBOX", 1, 1, 1, 0, 0]
        fields[index] = value
        peer(REQ.pack(*fields))
    # Keep our write end open so only the frame deadline can stop the reader.
    a, b = socket.socketpair()
    with a, b, subprocess.Popen(["./build/protocol-peer", str(b.fileno())],
                                pass_fds=(b.fileno(),)) as child:
        b.close()
        start = time.monotonic()
        a.sendall(REQ.pack(b"JBOX", 1, 1, 1, 42, 2) + b"x")
        assert child.wait(4) == 1
        assert time.monotonic() - start >= .9
        assert a.recv(1) == b""
    peer(b"JBOX")
    peer(REQ.pack(b"JBOX", 1, 1, 1, 0, 2) + b"x")
    for fixture, payload in [(1, b""), (2, b"x\x00y"), (1, b"q" * 32768)]:
        frame = REQ.pack(b"JBOX", 1, 1, fixture, 0xffffffff, len(payload)) + payload
        captured = payload[:4096]
        reply = RES.pack(b"JBOX", 1, 2, 1, 2 if len(payload) > 4096 else 0,
                         0xffffffff, 1, len(captured)) + bytes([fixture]) + captured
        peer(frame, reply)
    print("PASS server codec: malformed/short requests, fragmented binary input, maximum payload, exact reply")
    with tempfile.TemporaryDirectory(prefix="judgebox-peer-") as directory:
        path = str(Path(directory) / "peer.sock")
        fail = subprocess.run([CLIENT, path, "c", ""], capture_output=True, timeout=3)
        assert fail.returncode == 1 and b"connect" in fail.stderr
        with socket.socket(socket.AF_UNIX) as listener:
            listener.bind(path)
            listener.listen()
            listener.settimeout(10)
            header = (b"JBOX", 1, 2, 1, 3, 123456, 4, 6)
            exchange(listener, path, RES.pack(*header) + b"out\x00detail", True, True)
            for index, value in [(0,b"BORK"), (1,2), (2,1), (3,8), (4,4), (5,7), (6,4097), (7,4097)]:
                fields = list(header)
                fields[index] = value
                exchange(listener, path, RES.pack(*fields))
            exchange(listener, path, RES.pack(*header) + b"x")
            exchange(listener, path, b"JBOX")
            exchange(listener, path, b"")
            # A complete but unrelated response must also fail.
            exchange(listener, path, RES.pack(b"JBOX", 1, 2, 1, 0, 7, 0, 0))
            exchange(listener, path, RES.pack(*header) + b"out\x00detail", True, True)
        print("PASS independent peer: exact client request, fragmented binary response, ID, flags, verdict, bounds, truncation, connection failure")


def peer(frame, expected=None):
    a, b = socket.socketpair()
    with a, b, subprocess.Popen(["./build/protocol-peer", str(b.fileno())],
                                pass_fds=(b.fileno(),)) as child:
        b.close()
        a.settimeout(3)
        a.sendall(frame[:2])
        time.sleep(.005)
        a.sendall(frame[2:])
        a.shutdown(socket.SHUT_WR)
        if expected is not None:
            assert exact(a, len(expected)) == expected
        assert a.recv(1) == b""
        assert child.wait(3) == (0 if expected is not None else 1)


if __name__ == "__main__":
    main()

# Sprint 1 terminal demonstration

Use Bash on x86-64 Linux with procfs, GCC/G++, Make, Python 3, coreutils, psmisc and Valgrind. Build and fetch dependencies before the presentation. All program sources are controlled local fixtures. Use an ordinary Linux user.

## Prepare the pinned cross-branch checkout

The socket PR targets the foundation. The owner commits below were tested together while their PRs remained open. From a new clone run the following once. In an integrated checkout containing all six owner modules, omit the worktrees and environment exports.

```bash
git switch feat/11-13-socket-client
git fetch origin
git worktree add --detach ../judgebox-engine c51cd306f726b2bc9978a8921d095e5d5be27042
git worktree add --detach ../judgebox-policy 34ec089b51825f7e77157db7aae0865010cfa42c
git worktree add --detach ../judgebox-pool 8d555caaa004f173f1b38de6e3fdf66e6c7a7a52
export ENGINE_DIR=../judgebox-engine POLICY_DIR=../judgebox-policy POOL_DIR=../judgebox-pool
```

## Eight-minute sequence

| Time | Presenter action |
| --- | --- |
| 0–1 min | Show the shared header, compile with warnings as errors and start the daemon. |
| 1–2 min | Inspect the private socket, process tree and actual C/C++ client response. |
| 2–4 min | Run the scripted demo. Identify the two simultaneous compilers under different workers, surviving job IDs, rejected program, bad source and wall timeout. |
| 4–6 min | Run the automated suites and explain the worker-loss and queue-capacity checks. |
| 6–7 min | Show Valgrind summaries and before/after descriptor counts. |
| 7–8 min | Open the PR's Actions result and explain the remaining review and release gates. |

```bash
make clean && make
(
  set -eu
  info=$(mktemp)
  ./build/judged >"$info" &
  daemon=$!
  trap 'kill -TERM "$daemon" 2>/dev/null || :; wait "$daemon" 2>/dev/null || :; rm -f "$info"' EXIT
  for i in {1..100}; do test -s "$info" && break; sleep .05; done
  sock=$(cat "$info")
  test -S "$sock"
  stat -c '%a %F %n' "$(dirname "$sock")" "$sock"
  ./build/judge-client "$sock" c $'JudgeBox\n' 501
  ./build/judge-client "$sock" cpp $'JudgeBox\n' 502
  ps -o pid,ppid,stat,comm --ppid "$daemon" -p "$daemon"
  pstree -p "$daemon"
  kill -TERM "$daemon"
  wait "$daemon"
  test ! -e "$sock"
  trap - EXIT
  rm -f "$info"
)
make demo
make test
make memcheck
gh run list --branch feat/11-13-socket-client --workflow ci.yml --limit 3
```

The demo starts a fresh daemon for each operator-selected fixture directory and prints real compiler diagnostics, verdicts and process trees. Input for Accepted is exactly nine bytes, including the final newline. The wrong-program fixture emits a different string. The timeout fixture sleeps for two seconds under a 500 ms wall limit. Linux tests additionally drive output overflow, missing source, duplicate IDs, a full queue and worker loss. A completed compile/execute path logs wall milliseconds, CPU microseconds and peak RSS in KiB to daemon stderr. A v1 client receives the verdict and captured streams.

## Docker Compose

The image provides the Linux toolchain and Valgrind. The development service runs as UID 1000 with a read-only source mount, a temporary writable build directory, all capabilities dropped and networking disabled at runtime. Set the three path variables for this pre-merge checkout. An integrated checkout can use their defaults.

```bash
export JUDGEBOX_ENGINE_DIR=../judgebox-engine JUDGEBOX_POLICY_DIR=../judgebox-policy JUDGEBOX_POOL_DIR=../judgebox-pool
docker compose build core-dev
docker compose run --rm -T core-dev bash -ec 'make clean && make test && make demo && make memcheck'
```

## Individual targets

`make test-protocol` uses a controlled peer and independent Python frame encoding. `make test-compiler`, `make test-queue` and `make test-limits` run each owner's actual suite. `make test-integration` starts the linked daemon and CLI. `make test-system` requires all owner sources and fails when dependencies are unavailable. `make test` in a foundation-only checkout runs contract and protocol checks and reports its reduced scope. Python drives tests and inspects Linux state. GCC/G++ and the Linux processes perform judging.

## Website

In the separate workspace checkout containing `frontend/package.json`, run `cd frontend`, `npm ci` and `npm run dev -- --port 5173 --strictPort`. Open `http://127.0.0.1:5173`. Use `npm run build` and `npm test` for the TypeScript/Vite build and browser suite. The existing website is local prototype work. Its submissions and worker monitor use mock data.

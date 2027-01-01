#!/usr/bin/env bash
# Use only in a disposable, idle Compose project.
set -euo pipefail
cd "$(dirname "$0")/.."
old=$(docker compose exec -T judge readlink /tmp/live.sock)
# The daemon can terminate the container before the exec client exits.
docker compose exec -T judge python3 - <<'PY' || { rc=$?; [[ $rc == 137 || $rc == 143 ]] || exit "$rc"; }
import os, signal
from pathlib import Path
processes = [p for p in Path("/proc").glob("[0-9]*")
             if (p / "comm").read_text().strip() == "judged"]
assert len(processes) == 3
for parent in processes:
    children = (parent / "task" / parent.name / "children").read_text().split()
    if len(children) == 2 and set(children) == {p.name for p in processes if p != parent}:
        os.kill(int(children[0]), signal.SIGKILL)
        break
else:
    raise RuntimeError("No idle judge pool")
PY
for i in {1..45}; do
  sleep 1
  new=$(docker compose exec -T judge readlink /tmp/live.sock 2>/dev/null || true)
  if [[ -n $new && $new != "$old" ]]; then
    docker compose exec -T judge python3 tests/integration/sandbox.py
    echo "PASS replacement pool after worker loss"
    exit 0
  fi
done
echo "No replacement judge" >&2
exit 1

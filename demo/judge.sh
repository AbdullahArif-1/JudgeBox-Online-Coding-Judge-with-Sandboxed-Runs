#!/usr/bin/env bash
set -eu
# The daemon chooses a private random directory. Publish only its relative path.
umask 077
coproc JUDGE { exec /work/build/judged /work/examples; }
pid=$JUDGE_PID
trap 'kill -TERM "$pid" 2>/dev/null || true; wait "$pid"; exit' TERM INT
read -r socket <&"${JUDGE[0]}"
[[ "$socket" == /tmp/judgebox-run-*/judge.sock && -S "$socket" ]]
ln -sfn "${socket#/tmp/}" /tmp/live.sock
wait "$pid"

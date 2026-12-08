#!/usr/bin/env bash
set -euo pipefail

suite_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(cd -- "$suite_dir/../.." && pwd)
compiler=${CC:-gcc}
flags=(-D_GNU_SOURCE -std=c17 -Wall -Wextra -Wpedantic -Werror -O2 -g -I"$repo_dir/core/include")
if [[ ${SANITIZE:-0} == 1 ]]; then
    flags+=(-fsanitize=address,undefined -fno-omit-frame-pointer -no-pie)
fi
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/judgebox-queue-workers.XXXXXX")
trap 'rm -rf -- "$build_dir"' EXIT
ulimit -c 0

"$compiler" "${flags[@]}" "$suite_dir/test_queue_workers.c" \
    "$repo_dir/core/src/queue.c" "$repo_dir/core/src/worker.c" \
    -Wl,--wrap=fork,--wrap=socketpair,--wrap=send,--wrap=recv -o "$build_dir/test-queue-workers"
timeout --kill-after=2s 20s "$build_dir/test-queue-workers"

if [[ $# == 2 ]]; then
    engine_dir=$(cd -- "$1" && pwd)
    limits_dir=$(cd -- "$2" && pwd)
elif [[ $# == 0 ]]; then
    engine_dir=$repo_dir
    limits_dir=$repo_dir
else
    printf 'Usage: %s [ENGINE_CHECKOUT LIMITS_CHECKOUT]\n' "$0" >&2
    exit 2
fi
if [[ $# == 0 && ( ! -f $engine_dir/core/src/runner.c || ! -f $limits_dir/core/src/verdict.c ) ]]; then
    printf 'SKIP full-pipeline test: supply compiler/runner and limits/verdict checkouts.\n'
    exit 0
fi

cmp "$repo_dir/core/include/judge.h" "$engine_dir/core/include/judge.h"
cmp "$repo_dir/core/include/judge.h" "$limits_dir/core/include/judge.h"
"$compiler" "${flags[@]}" "$suite_dir/test_pipeline.c" \
    "$repo_dir/core/src/queue.c" "$repo_dir/core/src/worker.c" \
    "$engine_dir/core/src/compiler.c" "$engine_dir/core/src/runner.c" \
    "$limits_dir/core/src/limits.c" "$limits_dir/core/src/verdict.c" -o "$build_dir/test-pipeline"
timeout --kill-after=2s 30s "$build_dir/test-pipeline" "$repo_dir/examples"

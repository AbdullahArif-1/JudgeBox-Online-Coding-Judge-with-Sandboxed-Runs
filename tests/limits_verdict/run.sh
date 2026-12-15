#!/usr/bin/env bash
set -euo pipefail

suite_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
repo_dir=$(cd -- "$suite_dir/../.." && pwd)
engine_dir=""
if [[ $# -ne 0 ]]; then
    if [[ $# -ne 2 || $1 != --engine-dir ]]; then
        printf 'Usage: %s [--engine-dir CHECKOUT]\n' "$0" >&2
        exit 2
    fi
    engine_dir=$(cd -- "$2" && pwd)
elif [[ -f "$repo_dir/core/src/compiler.c" && -f "$repo_dir/core/src/runner.c" ]]; then
    engine_dir=$repo_dir
fi

if [[ $(uname -s) != Linux ]]; then
    printf 'These resource tests require Linux.\n' >&2
    exit 2
fi

compiler=${CC:-gcc}
command -v "$compiler" >/dev/null
command -v timeout >/dev/null
build_dir=$(mktemp -d "${TMPDIR:-/tmp}/judgebox-limits-verdict.XXXXXX")
trap 'rm -rf -- "$build_dir"' EXIT
# Test harness safety only: submitted-program policy still sets only CPU and AS.
ulimit -c 0
flags=(-D_GNU_SOURCE -I"$repo_dir/core/include" -std=c17 -Wall -Wextra -Wpedantic -Werror -O2 -g)

"$compiler" "${flags[@]}" "$suite_dir/test_limits.c" "$repo_dir/core/src/limits.c" \
    -Wl,--wrap=setrlimit -o "$build_dir/test-limits"
"$compiler" "${flags[@]}" "$suite_dir/test_verdict.c" "$repo_dir/core/src/verdict.c" \
    -o "$build_dir/test-verdict"
"$compiler" "${flags[@]}" "$suite_dir/fixtures/probe.c" -o "$build_dir/probe"
"$compiler" "${flags[@]}" "$suite_dir/test_resources.c" "$repo_dir/core/src/limits.c" \
    -o "$build_dir/test-resources"

timeout --kill-after=2s 15s "$build_dir/test-limits"
timeout --kill-after=2s 15s "$build_dir/test-verdict"
timeout --kill-after=2s 30s "$build_dir/test-resources" "$build_dir/probe"

if [[ -n $engine_dir ]]; then
    for file in core/include/judge.h core/src/compiler.c core/src/runner.c core/src/engine_internal.h; do
        [[ -f "$engine_dir/$file" ]] || { printf 'Missing engine dependency: %s\n' "$file" >&2; exit 2; }
    done
    cmp "$repo_dir/core/include/judge.h" "$engine_dir/core/include/judge.h"
    "$compiler" "${flags[@]}" "$suite_dir/test_integration.c" \
        "$repo_dir/core/src/limits.c" "$repo_dir/core/src/verdict.c" \
        "$engine_dir/core/src/compiler.c" "$engine_dir/core/src/runner.c" \
        -o "$build_dir/test-integration"
    timeout --kill-after=2s 45s "$build_dir/test-integration" "$suite_dir/fixtures"
else
    printf 'SKIP compiler/runner integration: modules are absent on this branch.\n'
    printf 'Run with --engine-dir CHECKOUT after reviewing the dependency sources.\n'
fi

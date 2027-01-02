#!/usr/bin/env bash
set -euo pipefail

here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
root=$(cd -- "$here/../../.." && pwd)
build=$(mktemp -d "${TMPDIR:-/tmp}/judgebox-boundaries.XXXXXX")
trap 'rm -rf -- "$build"' EXIT

run_test() {
    local test=$1 module=$2
    "${CC:-gcc}" -std=c17 -D_GNU_SOURCE -Wall -Wextra -Wpedantic -Werror -O2 \
        -I"$root/core/include" "$here/test_$test.c" "$root/core/src/$module.c" \
        -o "$build/$test"
    timeout -k 2 10 "$build/$test"
}

run_test output verdict
run_test status verdict
run_test deadline limits

#!/usr/bin/env bash
# Only run against the dedicated Compose demo. The outage check stops its daemon.
set -euo pipefail
cd "$(dirname "$0")/.."
compose(){ bash demo/compose "$@"; }
export DEMO_PASSWORD="$(compose run --rm --no-deps -T setup cat /keys/demo)"
export TEACHER_PASSWORD="$(compose run --rm --no-deps -T setup cat /keys/instructor)"
export STUDENT_A_PASSWORD="$(compose run --rm --no-deps -T setup cat /keys/student-a)"
export STUDENT_B_PASSWORD="$(compose run --rm --no-deps -T setup cat /keys/student-b)"
browser(){ (cd frontend && node live-tests/browser.mjs "$1"); }
browser submit
compose restart db
compose up -d --wait --no-deps db
compose restart app
compose up -d --wait --no-deps app
browser restore
trap 'compose start judge' EXIT
compose stop judge
browser outage
compose start judge
compose up -d --wait --no-deps judge
browser restore

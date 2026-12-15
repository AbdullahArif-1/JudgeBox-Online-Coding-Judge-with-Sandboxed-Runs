#!/usr/bin/env bash
# Only run against the dedicated Compose demo. The outage check stops its daemon.
set -euo pipefail
cd "$(dirname "$0")/.."
compose(){ bash demo/compose "$@"; }
browser(){ (cd frontend && node --env-file=../.env.demo live-tests/browser.mjs "$1"); }
browser submit
compose restart db
compose up -d --wait db
compose restart app
compose up -d --wait --no-deps app
browser restore
trap 'compose up -d --wait judge' EXIT
compose stop judge
browser outage

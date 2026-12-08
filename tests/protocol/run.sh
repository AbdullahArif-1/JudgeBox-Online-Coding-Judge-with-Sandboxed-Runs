#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
make build/judge-client build/protocol-peer
timeout -k 3 75 python3 tests/protocol/test_wire.py

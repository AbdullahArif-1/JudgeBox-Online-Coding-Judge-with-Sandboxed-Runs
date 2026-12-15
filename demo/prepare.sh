#!/usr/bin/env bash
# Assemble the stacked PRs without checking out, merging or modifying their branches.
set -euo pipefail
cd "$(dirname "$0")/.."
core=cff3d6bff93e06b68b017975419c5e04109e4e11
api=403275a0913b3c6ac6404e8a1e57f7739bc73d54
db=d7d58ad608d924a71ee8d5493ba596f48b774951
bridge=c816f418502096313412c4aad05aca255817bb51
git merge-base --is-ancestor "$api" "$db"
git merge-base --is-ancestor "$api" "$bridge"
for language in c cpp; do
  git show "$core:examples/echo.$language" | cmp - "frontend/src/echo.$language"
done
# Only archive immutable dependency trees. Include the current frontend from the build context.
mkdir -p .demo
git archive -o .demo/core.tar "$core" Makefile examples core tests
git archive -o .demo/db.tar "$db" backend
git archive -o .demo/bridge.tar "$bridge" backend/src/services backend/src/routes/submissions.ts backend/src/judge backend/test
if [[ ! -e .env.demo ]]; then
  umask 077
  {
    echo "POSTGRES_PASSWORD=$(openssl rand -hex 24)"
    echo "APP_PASSWORD=$(openssl rand -hex 24)"
    echo "AUTH_SECRET_HEX=$(openssl rand -hex 32)"
    echo "DEMO_PASSWORD=$(openssl rand -hex 12)"
  } > .env.demo
fi

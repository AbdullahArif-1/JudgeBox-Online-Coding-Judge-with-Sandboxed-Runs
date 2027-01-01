#!/usr/bin/env bash
# Runs once per startup inside the keys container. Never rotate existing keys.
set -euo pipefail
umask 077
for name in admin runtime signing demo instructor student-a student-b; do
  if [[ ! -s /keys/$name ]]; then
    node -p 'require("node:crypto").randomBytes(32).toString("hex")' > "/keys/$name"
  fi
done
# Only the two runtime files are readable by the unprivileged web service.
for name in runtime signing; do
  cp "/keys/$name" "/runtime/$name"
  chown 19042:19042 "/runtime/$name"
done

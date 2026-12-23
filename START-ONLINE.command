#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "BLOCKBOUND needs Node.js. Get it at https://nodejs.org , install it, and start this again."
  exit 1
fi
exec node cloudflare/start.mjs "$@"

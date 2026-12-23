#!/bin/sh
# The ZIP to hand out: the sources as committed, and the page and server ready to run. Usage: sh tools/pack.sh out.zip
set -e
cd "$(dirname "$0")/.."
out=$(realpath -m "$1"); tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
rm -rf website dist-server
npm run website >/dev/null
npx vite build -c vite.server.config.ts --sourcemap false >/dev/null
mkdir "$tmp/blockbound"
git archive HEAD | tar -x -C "$tmp/blockbound"
cp -r website dist-server "$tmp/blockbound/"
rm -f "$out"
(cd "$tmp" && zip -qr "$out" blockbound)
ls -l "$out"

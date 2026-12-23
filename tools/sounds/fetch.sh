#!/bin/bash
# Fetches the recordings the sounds are built from (about 1.5 GB): fetch.sh folder
set -e
here=$(cd "$(dirname "$0")" && pwd); mkdir -p "$1"
python3 -c "import json;[print(s['folder'],s['url'],s['commit']) for s in json.load(open('$here/sources.json'))]" | while read -r f u c; do
  [ -d "$1/$f" ] || git clone --filter=blob:none "$u" "$1/$f"
  git -C "$1/$f" checkout -q "$c"
done

#!/bin/bash
# Puts the Bible data into the app's "data" folder:
#   kjv.json   – King James Version (public domain), so verses and quotes work offline from the first start
#   xrefs.json – cross-references from OpenBible.info (CC BY), for "Related verses"
# Usage:  scripts/get-bible-data.sh <app folder>/data  [cache folder]  [node]
set -euo pipefail
[ -n "${GITHUB_ACTIONS:-}" ] && trap 'echo "::error title=Bible data download failed::line $LINENO: $BASH_COMMAND"' ERR
DEST="${1:?give the data folder}"; CACHE="${2:-${TMPDIR:-/tmp}/trmwo-bible-cache}"; NODE="${3:-node}"
HERE="$(cd "$(dirname "$0")" && pwd)"
mkdir -p "$DEST" "$CACHE"
fetch() { curl -fL --retry 3 --retry-delay 3 -o "$2.part" "$1" && mv "$2.part" "$2"; }
[ -s "$CACHE/kjv.json" ] || fetch "https://cdn.jsdelivr.net/gh/thiagobodruk/bible@master/json/en_kjv.json" "$CACHE/kjv.json"
cp "$CACHE/kjv.json" "$DEST/kjv.json"
[ -s "$CACHE/cross-references.zip" ] || fetch "https://a.openbible.info/data/cross-references.zip" "$CACHE/cross-references.zip"
rm -rf "$CACHE/xr"; mkdir -p "$CACHE/xr"; unzip -q -o "$CACHE/cross-references.zip" -d "$CACHE/xr"
TXT="$(find "$CACHE/xr" -name '*.txt' | head -1)"; [ -n "$TXT" ] || { echo "cross_references.txt wasn't found" >&2; exit 1; }
"$NODE" "$HERE/make-xrefs.js" "$TXT" "$DEST/xrefs.json"
printf 'Bible data for TRMWO Service App\n\nkjv.json: King James Version (public domain), from github.com/thiagobodruk/bible\nxrefs.json: Cross references from OpenBible.info (https://www.openbible.info/labs/cross-references/), licensed CC BY\n' > "$DEST/README.txt"
echo "    KJV $(du -h "$DEST/kjv.json" | cut -f1), cross-references $(du -h "$DEST/xrefs.json" | cut -f1)"

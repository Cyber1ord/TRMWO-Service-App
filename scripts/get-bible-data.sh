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
get2() { fetch "$1" "$3" 2>/dev/null || fetch "$2" "$3"; }
[ -s "$CACHE/kjv.json" ] || get2 "https://cdn.jsdelivr.net/gh/thiagobodruk/bible@master/json/en_kjv.json" "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_kjv.json" "$CACHE/kjv.json"
cp "$CACHE/kjv.json" "$DEST/kjv.json"
[ -s "$CACHE/cross-references.zip" ] || fetch "https://a.openbible.info/data/cross-references.zip" "$CACHE/cross-references.zip"
rm -rf "$CACHE/xr"; mkdir -p "$CACHE/xr"; unzip -q -o "$CACHE/cross-references.zip" -d "$CACHE/xr"
TXT="$(find "$CACHE/xr" -name '*.txt' | head -1)"; [ -n "$TXT" ] || { echo "cross_references.txt wasn't found" >&2; exit 1; }
"$NODE" "$HERE/make-xrefs.js" "$TXT" "$DEST/xrefs.json"
# more public-domain versions, converted to the app's layout
[ -s "$CACHE/asv-src.json" ] || get2 "https://cdn.jsdelivr.net/gh/bibleapi/bibleapi-bibles-json@master/asv.json" "https://raw.githubusercontent.com/bibleapi/bibleapi-bibles-json/master/asv.json" "$CACHE/asv-src.json"
[ -s "$CACHE/web-src.xml" ] || get2 "https://raw.githubusercontent.com/seven1m/open-bibles/master/eng-web.usfx.xml" "https://cdn.jsdelivr.net/gh/seven1m/open-bibles@master/eng-web.usfx.xml" "$CACHE/web-src.xml"
[ -s "$CACHE/bsb-src.xml" ] || get2 "https://raw.githubusercontent.com/seven1m/open-bibles/master/eng-bsb.usfx.xml" "https://cdn.jsdelivr.net/gh/seven1m/open-bibles@master/eng-bsb.usfx.xml" "$CACHE/bsb-src.xml"
[ -s "$CACHE/bbe.json" ] || get2 "https://cdn.jsdelivr.net/gh/thiagobodruk/bible@master/json/en_bbe.json" "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_bbe.json" "$CACHE/bbe.json"
"$NODE" "$HERE/bible2json.js" "$CACHE/asv-src.json" "$DEST/asv.json"
"$NODE" "$HERE/bible2json.js" "$CACHE/web-src.xml" "$DEST/web.json"
"$NODE" "$HERE/bible2json.js" "$CACHE/bsb-src.xml" "$DEST/bsb.json"
cp "$CACHE/bbe.json" "$DEST/bbe.json"
printf 'Bible data for Revival Studio\n\nkjv.json: King James Version (public domain), from github.com/thiagobodruk/bible\nbbe.json: Bible in Basic English (public domain), github.com/thiagobodruk/bible\nasv.json: American Standard Version 1901 (public domain), github.com/bibleapi/bibleapi-bibles-json\nweb.json: World English Bible (public domain), eBible.org via github.com/seven1m/open-bibles\nbsb.json: Berean Standard Bible (public domain since 2023), github.com/seven1m/open-bibles\nxrefs.json: Cross references from OpenBible.info (https://www.openbible.info/labs/cross-references/), licensed CC BY\n' > "$DEST/README.txt"
echo "    KJV $(du -h "$DEST/kjv.json" | cut -f1), ASV, WEB, BSB, BBE, cross-references $(du -h "$DEST/xrefs.json" | cut -f1)"

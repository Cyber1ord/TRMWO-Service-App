#!/bin/bash
# Puts the offline speech engine into a folder:  vosk.js (Vosk speech recognition for the browser, Apache 2.0)
# and model-en.tar.gz (Vosk small English model, Apache 2.0, about 40 MB).
# Usage:  scripts/get-offline-speech.sh <app folder>/speech  [cache folder]
set -euo pipefail
[ -n "${GITHUB_ACTIONS:-}" ] && trap 'echo "::error title=Offline speech download failed::line $LINENO: $BASH_COMMAND"' ERR
DEST="${1:?give the speech folder}"; CACHE="${2:-${TMPDIR:-/tmp}/trmwo-speech-cache}"
MODEL="vosk-model-small-en-us-0.15"
mkdir -p "$DEST" "$CACHE"
if [ -s "$DEST/vosk.js" ] && [ -s "$DEST/model-en.tar.gz" ] && [ -s "$DEST/model-en-large.tar.gz" ]; then echo "    offline speech already in place"; exit 0; fi
fetch() { curl -fL --retry 3 --retry-delay 3 -o "$2.part" "$1" && mv "$2.part" "$2"; }

# 1. the engine, from the npm registry (checked against the registry's checksum)
META="$(curl -fsSL --retry 3 https://registry.npmjs.org/vosk-browser/latest)"
TARBALL="$(printf '%s' "$META" | grep -o '"tarball":"[^"]*"' | head -1 | sed 's/.*:"//;s/"$//')"
SHA1="$(printf '%s' "$META" | grep -o '"shasum":"[0-9a-f]*"' | head -1 | sed 's/.*:"//;s/"$//')"
[ -n "$TARBALL" ] || { echo "Couldn't find the vosk-browser package." >&2; exit 1; }
TGZ="$CACHE/$(basename "$TARBALL")"
[ -s "$TGZ" ] || fetch "$TARBALL" "$TGZ"
GOT="$(shasum -a 1 "$TGZ" | cut -d' ' -f1)"
[ -z "$SHA1" ] || [ "$GOT" = "$SHA1" ] || { rm -f "$TGZ"; echo "The vosk-browser download was damaged. Run the build again." >&2; exit 1; }
X="$CACHE/vosk-browser"; rm -rf "$X"; mkdir -p "$X"; tar -xzf "$TGZ" -C "$X"
JS="$(find "$X" -name vosk.js | head -1)"; [ -n "$JS" ] || { echo "vosk.js wasn't found in the package." >&2; exit 1; }
cp "$JS" "$DEST/vosk.js"
[ -f "$X/package/LICENSE" ] && cp "$X/package/LICENSE" "$DEST/LICENSE-vosk-browser.txt" || true

# 2. the English model
ZIP="$CACHE/$MODEL.zip"
[ -s "$ZIP" ] || fetch "https://alphacephei.com/vosk/models/$MODEL.zip" "$ZIP"
M="$CACHE/model"; rm -rf "$M"; mkdir -p "$M"
unzip -q "$ZIP" -d "$M" || { rm -f "$ZIP"; echo "The speech model download was damaged. Run the build again." >&2; exit 1; }
[ -d "$M/$MODEL" ] || { echo "Unexpected speech model layout." >&2; exit 1; }
tar -czf "$DEST/model-en.tar.gz" -C "$M" "$MODEL"

# 3. the larger, more accurate English model (about 130 MB)
BIG="vosk-model-en-us-0.22-lgraph"
BZIP="$CACHE/$BIG.zip"
[ -s "$BZIP" ] || fetch "https://alphacephei.com/vosk/models/$BIG.zip" "$BZIP"
B="$CACHE/model-large"; rm -rf "$B"; mkdir -p "$B"
unzip -q "$BZIP" -d "$B" || { rm -f "$BZIP"; echo "The large speech model download was damaged. Run the build again." >&2; exit 1; }
[ -d "$B/$BIG" ] || { echo "Unexpected large speech model layout." >&2; exit 1; }
tar -czf "$DEST/model-en-large.tar.gz" -C "$B" "$BIG"
printf 'Offline speech recognition for TRMWO Service App\n\nvosk.js: vosk-browser (https://github.com/ccoreilly/vosk-browser), Apache License 2.0\nmodel-en.tar.gz: %s, model-en-large.tar.gz: %s, from https://alphacephei.com/vosk/models (Alpha Cephei), Apache License 2.0\n' "$MODEL" "$BIG" > "$DEST/README.txt"
echo "    offline speech: $(du -h "$DEST/vosk.js" | cut -f1) engine, $(du -h "$DEST/model-en.tar.gz" | cut -f1) light model, $(du -h "$DEST/model-en-large.tar.gz" | cut -f1) accurate model"

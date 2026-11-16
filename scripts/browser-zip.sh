#!/bin/bash
# Makes the browser test copy as a zip, with ffmpeg inside so streaming and recording work with nothing else to install.
#
#   bash scripts/browser-zip.sh <version> <win|mac> [output folder]
#
# The helper looks for ffmpeg in a folder called "ffmpeg" next to it before anything else (see stream-helper.js),
# so the zip only has to carry that folder. ffmpeg itself is never stored in this repository: it is downloaded here,
# checked, and kept in a cache folder for the next time.
#   Windows: the same BtbN build the desktop installer uses (GPL, with NVIDIA / Intel / AMD encoders), checksum verified.
#   Mac (Intel): the static build published with the ffmpeg-static project (ffmpeg 6.1.1), checksum verified.
set -euo pipefail
VER="${1:?version, for example 1.38.7}"; SYS="${2:?win or mac}"; OUT="${3:-/tmp/out}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; CACHE="${FF_CACHE:-/tmp/ffcache}"; mkdir -p "$CACHE" "$OUT"
sha() { sha256sum "$1" | cut -d' ' -f1; }
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
cp -R "$ROOT/browser" "$STAGE/TRMWO-Browser-$VER"; D="$STAGE/TRMWO-Browser-$VER"; mkdir -p "$D/ffmpeg"

if [ "$SYS" = "win" ]; then
  BASE="https://github.com/BtbN/FFmpeg-Builds/releases/latest/download"
  curl -fsSL "$BASE/checksums.sha256" -o "$CACHE/checksums.sha256"
  # the newest numbered release (not "master", not the "shared" kind), the same choice build.ps1 makes
  LINE="$(grep -E ' ffmpeg-n[0-9.]+-latest-win64-gpl-[0-9.]+\.zip$' "$CACHE/checksums.sha256" | sort -t- -k2,2V | tail -1)"
  [ -n "$LINE" ] || { echo "No Windows ffmpeg build found in the release list."; exit 1; }
  WANT="${LINE%% *}"; NAME="${LINE##* }"; ZIP="$CACHE/$NAME"
  if [ ! -f "$ZIP" ] || [ "$(sha "$ZIP")" != "$WANT" ]; then echo "downloading $NAME"; curl -fSL --retry 3 "$BASE/$NAME" -o "$ZIP"; fi
  [ "$(sha "$ZIP")" = "$WANT" ] || { rm -f "$ZIP"; echo "The ffmpeg download doesn't match its checksum."; exit 1; }
  rm -rf "$CACHE/win"; mkdir -p "$CACHE/win"; unzip -oq "$ZIP" '*/bin/ffmpeg.exe' '*/LICENSE*' -d "$CACHE/win"
  cp "$(find "$CACHE/win" -name ffmpeg.exe | head -1)" "$D/ffmpeg/ffmpeg.exe"
  L="$(find "$CACHE/win" -name 'LICENSE*' | head -1)"; [ -n "$L" ] && cp "$L" "$D/ffmpeg/LICENSE.txt"
  echo "ffmpeg is free software licensed under the GPL. Source code: https://ffmpeg.org. Windows build from BtbN (https://github.com/BtbN/FFmpeg-Builds), $NAME." > "$D/ffmpeg/ABOUT.txt"
elif [ "$SYS" = "mac" ]; then
  URL="https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1/ffmpeg-darwin-x64.gz"
  WANT="${FF_MAC_SHA:-929b375c1182d956c51f7ac25e0b2b0411fb01f6f407aa15c9758efeb4242106}"; GZ="$CACHE/ffmpeg-darwin-x64.gz"
  [ -f "$GZ" ] || { echo "downloading ffmpeg for Mac (Intel)"; curl -fSL --retry 3 "$URL" -o "$GZ"; }
  if [ -n "$WANT" ] && [ "$(sha "$GZ")" != "$WANT" ]; then rm -f "$GZ"; echo "The ffmpeg download doesn't match its checksum."; exit 1; fi
  gunzip -c "$GZ" > "$D/ffmpeg/ffmpeg"; chmod +x "$D/ffmpeg/ffmpeg"
  file "$D/ffmpeg/ffmpeg" | grep -q "Mach-O 64-bit.*x86_64" || { echo "The Mac ffmpeg download isn't an Intel Mac program."; exit 1; }
  echo "ffmpeg is free software licensed under the GPL. Source code: https://ffmpeg.org. Mac build (ffmpeg 6.1.1) as published with https://github.com/eugeneware/ffmpeg-static." > "$D/ffmpeg/ABOUT.txt"
else echo "Second argument must be win or mac."; exit 1; fi

Z="$OUT/TRMWO-Browser-$VER-$SYS-test.zip"; rm -f "$Z"
(cd "$D" && zip -qr -9 "$Z" .)
echo "made $Z ($(du -h "$Z" | cut -f1))"

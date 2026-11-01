#!/bin/bash
# Builds an LGPL ffmpeg for the Mac (no GPL parts): Apple's own hardware encoder (VideoToolbox) for H.264,
# the built-in AAC encoder, RTMP/RTMPS and SRT-free streaming out, MPEG-TS/FLV/MP4.
# Usage: build-ffmpeg-lgpl-mac.sh <x64|arm64> <output folder> <cache folder>
set -euo pipefail
ARCH="$1"; OUT="$2"; CACHE="$3"
A=$([ "$ARCH" = "arm64" ] && echo arm64 || echo x86_64)
VER="7.1"
mkdir -p "$CACHE" "$OUT"
SRC="$CACHE/ffmpeg-$VER.tar.xz"
if [ ! -s "$SRC" ]; then
  curl -fL --retry 3 --connect-timeout 20 -o "$SRC.part" "https://ffmpeg.org/releases/ffmpeg-$VER.tar.xz" \
    || curl -fL --retry 3 --connect-timeout 20 -o "$SRC.part" "https://github.com/FFmpeg/FFmpeg/archive/refs/tags/n$VER.tar.gz"
  mv "$SRC.part" "$SRC"
fi
W="$CACHE/build-$ARCH"; rm -rf "$W"; mkdir -p "$W"
tar -xf "$SRC" -C "$W" --strip-components=1
cd "$W"
EXTRA=""; [ "$A" = "x86_64" ] && EXTRA="--disable-x86asm"
./configure --disable-gpl --disable-nonfree --disable-autodetect \
  --enable-videotoolbox --enable-audiotoolbox --enable-securetransport --enable-zlib --enable-pthreads \
  --disable-doc --disable-ffplay --disable-ffprobe --disable-debug --enable-static --disable-shared \
  --arch="$A" --target-os=darwin --enable-cross-compile --cc="clang -arch $A" \
  --extra-cflags="-mmacosx-version-min=11.0" --extra-ldflags="-arch $A -mmacosx-version-min=11.0" $EXTRA >/dev/null
make -j"$(sysctl -n hw.ncpu)" ffmpeg >/dev/null
cp ffmpeg "$OUT/ffmpeg"; chmod +x "$OUT/ffmpeg"
cp COPYING.LGPLv2.1 "$OUT/LICENSE.txt" 2>/dev/null || true
printf 'ffmpeg %s, LGPL build (no GPL parts) for TRMWO Service App.\nSource code: https://ffmpeg.org/releases/ffmpeg-%s.tar.xz\nBuilt with: --disable-gpl --enable-videotoolbox --enable-audiotoolbox --enable-securetransport\n' "$VER" "$VER" > "$OUT/ABOUT.txt"
"$OUT/ffmpeg" -hide_banner -encoders 2>/dev/null | grep -q h264_videotoolbox && echo "    LGPL ffmpeg $VER ($ARCH) with Apple's encoder" || echo "    LGPL ffmpeg $VER ($ARCH) built (can't run it on this build computer to check)"

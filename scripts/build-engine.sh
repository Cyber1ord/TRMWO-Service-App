#!/usr/bin/env bash
# Builds the native engine (rs-engine) on a Mac (or Linux) with FFmpeg built from source as static libraries (VideoToolbox, AudioToolbox,
# AVFoundation on a Mac; x264 for the processor encoder), runs its tests, and puts the one self-contained program in the given folder.
# Usage: scripts/build-engine.sh [out-folder] [arch: x86_64|arm64]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"; OUT="${1:-$ROOT/app/engine}"; ARCH="${2:-$(uname -m)}"
DEPS="$ROOT/native/deps/$ARCH"; PREFIX="$DEPS/prefix"; mkdir -p "$DEPS"
JOBS=$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)
CF=""; [ "$(uname)" = Darwin ] && CF="-arch $ARCH -mmacosx-version-min=11.0"
if [ ! -f "$PREFIX/lib/libx264.a" ]; then
  [ -d "$DEPS/x264" ] || git clone -q --depth 1 https://github.com/mirror/x264.git "$DEPS/x264"
  (cd "$DEPS/x264" && ./configure --prefix="$PREFIX" --enable-static --enable-pic --disable-cli --extra-cflags="$CF" --extra-ldflags="$CF" \
     $([ "$(uname)" = Darwin ] && [ "$ARCH" != "$(uname -m)" ] && echo "--host=${ARCH/arm64/aarch64}-apple-darwin") && make -j"$JOBS" && make install)
fi
if [ ! -f "$PREFIX/lib/libavcodec.a" ]; then
  [ -d "$DEPS/ffmpeg" ] || git clone -q --depth 1 -b n7.1 https://github.com/FFmpeg/FFmpeg.git "$DEPS/ffmpeg"
  EXTRA=""
  if [ "$(uname)" = Darwin ]; then EXTRA="--enable-videotoolbox --enable-audiotoolbox --enable-avfoundation --enable-securetransport --arch=$ARCH --enable-cross-compile --target-os=darwin"; fi
  (cd "$DEPS/ffmpeg" && PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig" ./configure --prefix="$PREFIX" --disable-programs --disable-doc --enable-static --disable-shared \
     --enable-pic --enable-gpl --enable-libx264 --enable-zlib $EXTRA --extra-cflags="-I$PREFIX/include $CF" --extra-ldflags="-L$PREFIX/lib $CF" && make -j"$JOBS" && make install)
fi
BUILD="$ROOT/native/engine/build-$ARCH"
PKG_CONFIG_PATH="$PREFIX/lib/pkgconfig" cmake -S "$ROOT/native/engine" -B "$BUILD" -DCMAKE_BUILD_TYPE=Release -DFFMPEG_STATIC=ON \
  $([ "$(uname)" = Darwin ] && echo "-DCMAKE_OSX_ARCHITECTURES=$ARCH -DCMAKE_OSX_DEPLOYMENT_TARGET=11.0")
cmake --build "$BUILD" --parallel "$JOBS"
if [ "${SKIP_TESTS:-}" != 1 ] && [ "$ARCH" = "$(uname -m)" ]; then "$BUILD/rs-engine-tests"; fi
mkdir -p "$OUT" && cp "$BUILD/rs-engine" "$OUT/" && strip "$OUT/rs-engine" 2>/dev/null || true
echo "Native engine ready in $OUT"

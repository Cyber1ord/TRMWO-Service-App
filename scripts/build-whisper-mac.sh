#!/bin/bash
# Builds whisper.cpp's small speech-to-text server (whisper-server) for the Mac: the offline "Whisper" listening engine.
# Apple-chip Macs use the graphics chip (Metal); Intel Macs use the processor (AVX2, any Mac from about 2014).
# BLAS (Accelerate) is off: ggml uses its new interface, which only exists on macOS 13.3+, and this must run on macOS 11+.
# Usage: build-whisper-mac.sh <x64|arm64> <output folder> <cache folder>
set -euo pipefail
ARCH="$1"; OUT="$2"; CACHE="$3"
VER="1.7.6"
A=$([ "$ARCH" = "arm64" ] && echo arm64 || echo x86_64)
mkdir -p "$CACHE" "$OUT"
SRC="$CACHE/whisper.cpp-$VER.tar.gz"
W="$CACHE/whisper-$ARCH"; rm -rf "$W"; mkdir -p "$W"
if [ -s "$SRC" ] || { curl -fL --retry 3 --connect-timeout 20 -o "$SRC.part" "https://github.com/ggml-org/whisper.cpp/archive/refs/tags/v$VER.tar.gz" && mv "$SRC.part" "$SRC"; }; then
  tar -xzf "$SRC" -C "$W" --strip-components=1
else rm -rf "$W"; git clone -q --depth 1 --branch "v$VER" https://github.com/ggml-org/whisper.cpp "$W"; fi
command -v cmake >/dev/null || brew install cmake >/dev/null
OPTS=(-DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DGGML_BLAS=OFF -DWHISPER_BUILD_TESTS=OFF -DWHISPER_BUILD_EXAMPLES=ON -DWHISPER_SDL2=OFF -DWHISPER_CURL=OFF
      -DGGML_NATIVE=OFF -DCMAKE_OSX_ARCHITECTURES="$A" -DCMAKE_OSX_DEPLOYMENT_TARGET=11.0)
if [ "$A" = "arm64" ]; then OPTS+=(-DGGML_METAL=ON -DGGML_METAL_EMBED_LIBRARY=ON)
else OPTS+=(-DGGML_METAL=OFF -DGGML_AVX=ON -DGGML_AVX2=ON -DGGML_FMA=ON -DGGML_F16C=ON); fi
cmake -S "$W" -B "$W/build" "${OPTS[@]}" >/dev/null
cmake --build "$W/build" --config Release -j"$(sysctl -n hw.ncpu)" --target whisper-server >/dev/null
BIN=$(find "$W/build" -type f -name whisper-server -perm +111 | head -1)
[ -n "$BIN" ] || { echo "whisper-server wasn't built" >&2; exit 1; }
cp "$BIN" "$OUT/whisper-server"; chmod +x "$OUT/whisper-server"
cp "$W/LICENSE" "$OUT/LICENSE.txt" 2>/dev/null || true
printf 'whisper.cpp %s (MIT licence), the offline Whisper speech engine for TRMWO Service App.\nSource code: https://github.com/ggml-org/whisper.cpp\nThe speech model is downloaded the first time Whisper is chosen.\n' "$VER" > "$OUT/ABOUT.txt"
"$OUT/whisper-server" --help >/dev/null 2>&1 && echo "    Whisper engine $VER ($ARCH) ready" || echo "    Whisper engine $VER ($ARCH) built (can't run it on this build computer to check)"

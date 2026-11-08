#!/bin/bash
# Builds "TRMWO Service App.app" for Macs, plus a .dmg installer when run on a Mac.
#
#   Default: Intel Macs (for example MacBook Air 2017), macOS 11 Big Sur or newer
#   (Monterey 12 included). For Apple silicon use:  TRMWO_ARCH=arm64 ./build-mac.sh 1.0.0
#
#   Usage:  ./build-mac.sh [version]        e.g.  ./build-mac.sh 1.0.0
#   Easiest on a Mac: double-click "Build Mac app.command".
#
# It downloads Node.js 22 (checksum verified) and ffmpeg, puts them inside the app with the
# TRMWO app files, and makes dist/TRMWO-Service-App-<version>-mac-<arch>.dmg (and a .zip).
# Downloads are cached in build/downloads-mac, so the next build is quicker.
set -euo pipefail

VERSION="${1:-1.27.5}"
ARCH="${TRMWO_ARCH:-x64}"                     # x64 = Intel, arm64 = Apple silicon
ROOT="$(cd "$(dirname "$0")" && pwd)"
WORK="$ROOT/build/mac"
CACHE="$ROOT/build/downloads-mac"
DIST="$ROOT/dist"
APPNAME="TRMWO Service App"
APP="$WORK/$APPNAME.app"
NODE_MAJOR=22                                 # Node 22 runs on macOS 11+ (newer Node needs macOS 13.5+)
NODE_FALLBACK="v22.12.0"

step() { printf "\n==> %s\n" "$1"; }
fail() { printf "\nBUILD STOPPED: %s\n" "$1" >&2; [ -n "${GITHUB_ACTIONS:-}" ] && echo "::error title=Mac build stopped::$1"; exit 1; }
[ -n "${GITHUB_ACTIONS:-}" ] && trap 'echo "::error title=Mac build failed::line $LINENO: $BASH_COMMAND"' ERR
fetch() {   # fetch URL DEST
  if [ -s "$2" ]; then echo "    using cached $(basename "$2")"; return 0; fi
  echo "    downloading $1"
  curl -fL --retry 3 --connect-timeout 20 -o "$2.part" "$1" || { rm -f "$2.part"; return 1; }
  mv "$2.part" "$2"
}
sha256() { if command -v shasum >/dev/null 2>&1; then shasum -a 256 "$1" | awk '{print $1}'; else sha256sum "$1" | awk '{print $1}'; fi; }

[[ "$VERSION" =~ ^[0-9]+(\.[0-9]+){1,3}$ ]] || fail "The version must look like 1.0.0 (you gave '$VERSION')."
case "$ARCH" in x64) FF_ARCH="amd64"; ARCH_LABEL="intel"; ARCH_RE="x86_64|x86-64";; arm64) FF_ARCH="arm64"; ARCH_LABEL="apple-silicon"; ARCH_RE="arm64|aarch64";; *) fail "TRMWO_ARCH must be x64 or arm64.";; esac

rm -rf "$WORK"; mkdir -p "$WORK" "$CACHE" "$DIST"

# ------------------------------------------------------------------ Node.js
step "Node.js $NODE_MAJOR runtime ($ARCH)"
NODE_VER=""
if curl -fsL --connect-timeout 15 "https://nodejs.org/dist/latest-v${NODE_MAJOR}.x/SHASUMS256.txt" -o "$CACHE/latest-sums.txt" 2>/dev/null; then
  NODE_VER=$(grep -o "node-v${NODE_MAJOR}\.[0-9.]*-darwin-${ARCH}\.tar\.gz" "$CACHE/latest-sums.txt" | head -1 | sed -E 's/^node-(v[0-9.]+)-darwin.*/\1/' || true)
fi
[ -n "$NODE_VER" ] || { NODE_VER="$NODE_FALLBACK"; echo "    couldn't check for the newest Node 22; using $NODE_VER"; }
echo "    Node.js $NODE_VER"
NODE_TGZ="node-$NODE_VER-darwin-$ARCH.tar.gz"
SUMS="$CACHE/node-$NODE_VER-SHASUMS256.txt"
fetch "https://nodejs.org/dist/$NODE_VER/SHASUMS256.txt" "$SUMS" || fail "Couldn't download the Node.js checksums. Check the internet connection."
fetch "https://nodejs.org/dist/$NODE_VER/$NODE_TGZ" "$CACHE/$NODE_TGZ" || fail "Couldn't download Node.js. Check the internet connection."
EXPECT=$(grep " $NODE_TGZ\$" "$SUMS" | awk '{print $1}' | head -1)
[ -n "$EXPECT" ] || fail "No checksum listed for $NODE_TGZ."
[ "$(sha256 "$CACHE/$NODE_TGZ")" = "$EXPECT" ] || { rm -f "$CACHE/$NODE_TGZ"; fail "The Node.js download was damaged (checksum didn't match). Run the build again."; }
echo "    checksum OK"
mkdir -p "$WORK/node-x"
tar -xzf "$CACHE/$NODE_TGZ" -C "$WORK/node-x"
NODE_BIN=$(find "$WORK/node-x" -type f -path "*/bin/node" | head -1)
[ -n "$NODE_BIN" ] || fail "node wasn't found in the Node.js download."

# ------------------------------------------------------------------ ffmpeg
step "ffmpeg ($ARCH)"
FF_ZIP="$CACHE/ffmpeg-mac-$ARCH.zip"
if [ ! -s "$FF_ZIP" ]; then
  ok=0
  # Intel builds from evermeet.cx first; martin-riedl.de has both Intel and Apple silicon
  if [ "$ARCH" = "x64" ]; then fetch "https://evermeet.cx/ffmpeg/getrelease/zip" "$FF_ZIP" && ok=1 || true; fi
  [ $ok = 1 ] || { fetch "https://ffmpeg.martin-riedl.de/redirect/latest/macos/$FF_ARCH/release/ffmpeg.zip" "$FF_ZIP" && ok=1 || true; }
  [ $ok = 1 ] || fail "Couldn't download ffmpeg. Check the internet connection and try again."
else echo "    using cached $(basename "$FF_ZIP")"; fi
mkdir -p "$WORK/ff"
unzip -oq "$FF_ZIP" -d "$WORK/ff" || { rm -f "$FF_ZIP"; fail "The ffmpeg download was damaged. Run the build again."; }
FF_BIN=$(find "$WORK/ff" -type f -name ffmpeg | head -1)
[ -n "$FF_BIN" ] || { rm -f "$FF_ZIP"; fail "ffmpeg wasn't found in the download. Run the build again."; }
chmod +x "$FF_BIN"
if command -v file >/dev/null 2>&1; then
  file "$FF_BIN" | grep -Eq "$ARCH_RE" || fail "The ffmpeg download is for the wrong kind of Mac ($(file -b "$FF_BIN" | cut -c1-60))."
fi
if FFV=$("$FF_BIN" -hide_banner -version 2>/dev/null | head -1); then echo "    $FFV"; else echo "    (can't run it on this build computer, which is fine for a different Mac type)"; fi

# ------------------------------------------------------------------ the .app bundle
step "Putting the app together"
R="$APP/Contents/Resources"
mkdir -p "$APP/Contents/MacOS" "$R/app/ffmpeg" "$R/node"
cp "$NODE_BIN" "$R/node/node"; chmod +x "$R/node/node"
NODE_DIR=$(dirname "$(dirname "$NODE_BIN")")
[ -f "$NODE_DIR/LICENSE" ] && cp "$NODE_DIR/LICENSE" "$R/node/LICENSE.txt"
cp "$FF_BIN" "$R/app/ffmpeg/ffmpeg"
for f in "$ROOT"/app/*; do case "$(basename "$f")" in "SETUP GUIDE.txt") ;; *) cp -R "$f" "$R/app/";; esac; done
cp "$ROOT/mac/SETUP GUIDE (Mac).txt" "$R/app/SETUP GUIDE.txt"
printf '%s' "$VERSION" > "$R/app/version.txt"
step "LGPL ffmpeg ($ARCH, Apple's own encoder; a second, optional streaming engine)"
bash "$ROOT/scripts/build-ffmpeg-lgpl-mac.sh" "$ARCH" "$R/app/ffmpeg-lgpl" "$CACHE/ffmpeg-lgpl" || { echo "    warning: the LGPL ffmpeg couldn't be built; the app will offer the standard engine only"; rm -rf "$R/app/ffmpeg-lgpl"; }
step "Whisper speech engine ($ARCH, offline and more accurate)"
bash "$ROOT/scripts/build-whisper-mac.sh" "$ARCH" "$R/app/whisper" "$CACHE/whisper" || { echo "    warning: the Whisper engine couldn't be built; the app keeps its other speech engines"; rm -rf "$R/app/whisper"; }
step "Offline speech engine"
bash "$ROOT/scripts/get-offline-speech.sh" "$R/app/speech" "$CACHE/speech" || fail "Couldn't get the offline speech engine. Check the internet connection and run the build again."
step "Bible text and cross-references"
bash "$ROOT/scripts/get-bible-data.sh" "$R/app/data" "$CACHE/bible" "$(command -v node || echo "$NODE_BIN")" || fail "Couldn't get the Bible data. Check the internet connection and run the build again."
step "Sealing the app files (tamper protection)"
SEALNODE="$(command -v node || echo "$NODE_BIN")"
"$SEALNODE" "$ROOT/scripts/seal.js" "$R/app" || fail "Sealing the app files failed."
"$SEALNODE" --check "$R/app/stream-helper.js" || fail "stream-helper.js has a problem after sealing."
if [ -n "${APP_ONLY:-}" ]; then   # the desktop (Electron) build only needs the sealed app folder
  rm -rf "$ROOT/build/app-$ARCH"; mkdir -p "$ROOT/build"; cp -R "$R/app" "$ROOT/build/app-$ARCH"; echo "    App folder ready: $ROOT/build/app-$ARCH"; exit 0
fi
cp "$ROOT/mac/icon.icns" "$R/icon.icns"
cat > "$R/app/ffmpeg/ABOUT.txt" <<'EOF'
ffmpeg is free software licensed under the GPL. Source code: https://ffmpeg.org
Mac builds from https://evermeet.cx/ffmpeg/ or https://ffmpeg.martin-riedl.de
EOF

cat > "$APP/Contents/MacOS/TRMWO" <<'EOF'
#!/bin/bash
# Starts TRMWO Service App: the built-in server, which opens the app window and quits when it closes.
R="$(cd "$(dirname "$0")/../Resources" && pwd)"
exec "$R/node/node" "$R/app/stream-helper.js" --desktop
EOF
chmod +x "$APP/Contents/MacOS/TRMWO"

MIN_OS="11.0"; [ "$ARCH" = "arm64" ] && MIN_OS="11.0"
cat > "$APP/Contents/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>$APPNAME</string>
  <key>CFBundleDisplayName</key><string>$APPNAME</string>
  <key>CFBundleIdentifier</key><string>org.trmwo.serviceapp</string>
  <key>CFBundleVersion</key><string>$VERSION</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleExecutable</key><string>TRMWO</string>
  <key>CFBundleIconFile</key><string>icon.icns</string>
  <key>LSMinimumSystemVersion</key><string>$MIN_OS</string>
  <key>LSUIElement</key><true/>
  <key>CFBundleURLTypes</key><array><dict><key>CFBundleURLName</key><string>org.trmwo.serviceapp</string><key>CFBundleURLSchemes</key><array><string>trmwo</string></array></dict></array>
  <key>NSHumanReadableCopyright</key><string>The Revivalist Ministries World Outreach</string>
  <key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
EOF

# remove any "downloaded from the internet" marks so macOS opens it normally on this Mac
command -v xattr >/dev/null 2>&1 && xattr -cr "$APP" 2>/dev/null || true
# an ad-hoc signature keeps macOS happy on Apple silicon (harmless on Intel)
if command -v codesign >/dev/null 2>&1; then codesign --force --deep --sign - "$APP" >/dev/null 2>&1 || echo "    (couldn't add an ad-hoc signature; the app still works on Intel Macs)"; fi
du -sh "$APP" | awk '{print "    app size: "$1}'

# ------------------------------------------------------------------ dmg + zip
step "Installer"
BASE="TRMWO-Service-App-$VERSION-mac-$ARCH_LABEL"
rm -f "$DIST/$BASE.dmg" "$DIST/$BASE.zip"
if command -v hdiutil >/dev/null 2>&1; then
  STAGE="$WORK/dmg"; mkdir -p "$STAGE"
  cp -R "$APP" "$STAGE/"; ln -s /Applications "$STAGE/Applications"
  cp "$ROOT/mac/SETUP GUIDE (Mac).txt" "$STAGE/Read me first.txt"
  hdiutil create -volname "$APPNAME" -srcfolder "$STAGE" -ov -format UDZO "$DIST/$BASE.dmg" >/dev/null
  echo "    $DIST/$BASE.dmg"
fi
if command -v ditto >/dev/null 2>&1; then (cd "$WORK" && ditto -c -k --keepParent "$APPNAME.app" "$DIST/$BASE.zip")
else (cd "$WORK" && zip -qry "$DIST/$BASE.zip" "$APPNAME.app"); fi
echo "    $DIST/$BASE.zip"
printf "\nDone. The app is at:\n  %s\n" "$APP"

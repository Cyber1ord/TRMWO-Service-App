#!/bin/bash
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo ""
  echo "  Node.js is not installed."
  echo "  Download the LTS version from https://nodejs.org , install it, then open this file again."
  echo ""
  read -n 1 -s -r -p "Press any key to close"
  exit 1
fi
URL="http://localhost:8090"
# the ffmpeg that comes in this folder: let macOS run it (a downloaded program is blocked until this is done)
if [ -f ffmpeg/ffmpeg ]; then chmod +x ffmpeg/ffmpeg 2>/dev/null; xattr -dr com.apple.quarantine ffmpeg 2>/dev/null; fi
# open the app as a window with no address bar (Chrome, Edge or Brave); Safari can't do that, so it opens normally
open_app() {
  for B in "Google Chrome" "Microsoft Edge" "Brave Browser"; do
    if [ -d "/Applications/$B.app" ] || [ -d "$HOME/Applications/$B.app" ]; then
      open -na "$B" --args --app="$URL" --window-size=1500,900
      return
    fi
  done
  echo "  Chrome, Edge or Brave was not found, so the app opens in your normal browser."
  open "$URL"
}
(sleep 2; open_app) &
# the helper restarts itself if it ever stops (close this window to stop it for good)
if lsof -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "  The helper is already running."; open_app; read -n 1 -s -r -p "Press any key to close"; exit 0
fi
while true; do
  node stream-helper.js
  echo ""; echo "  The helper stopped. Starting it again in 2 seconds..."; sleep 2
done

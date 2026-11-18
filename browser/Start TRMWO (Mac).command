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
# a helper already running: if it is this folder's, just open the app; if it is an older copy's (another folder), stop it first,
# otherwise the window would show that older copy's app
HERE="$(pwd -P)"
PID="$(lsof -tiTCP:8090 -sTCP:LISTEN 2>/dev/null | head -1)"
if [ -n "$PID" ]; then
  RUNDIR="$(lsof -a -p "$PID" -d cwd -Fn 2>/dev/null | sed -n 's/^n//p' | head -1)"
  if [ "$RUNDIR" = "$HERE" ]; then
    echo "  The helper is already running."; open_app; read -n 1 -s -r -p "Press any key to close"; exit 0
  fi
  echo "  Another copy of Revival Studio is running (from: ${RUNDIR:-unknown folder})."
  echo "  Stopping it so this copy starts..."
  PP="$(ps -o ppid= -p "$PID" 2>/dev/null | tr -d ' ')"
  # its Terminal window restarts it when it stops: stop that loop first
  if [ -n "$PP" ] && ps -o command= -p "$PP" 2>/dev/null | grep -q "Start TRMWO"; then kill "$PP" 2>/dev/null; fi
  kill "$PID" 2>/dev/null
  for i in 1 2 3 4 5; do lsof -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1 || break; sleep 1; done
  if lsof -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then kill -9 "$PID" 2>/dev/null; sleep 1; fi
  if lsof -iTCP:8090 -sTCP:LISTEN >/dev/null 2>&1; then
    echo "  It could not be stopped. Close its Terminal window (or restart the Mac), then open this file again."
    read -n 1 -s -r -p "Press any key to close"; exit 1
  fi
  echo "  Stopped."
fi
(sleep 2; open_app) &
# the helper restarts itself if it ever stops (close this window to stop it for good)
while true; do
  node stream-helper.js
  echo ""; echo "  The helper stopped. Starting it again in 2 seconds..."; sleep 2
done

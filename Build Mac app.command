#!/bin/bash
# Double-click on a Mac to build TRMWO Service App for this Mac and put it in Applications.
cd "$(dirname "$0")" || exit 1
clear
echo ""
echo "  TRMWO Service App – build for this Mac"
echo "  This needs the internet the first time (about 120 MB) and takes a few minutes."
echo ""
if [ "$(uname -m)" = "arm64" ]; then export TRMWO_ARCH=arm64; else export TRMWO_ARCH=x64; fi
read -r -p "  Version number (press Enter for 1.4.0): " V
V="${V:-1.4.0}"
chmod +x ./build-mac.sh
if ./build-mac.sh "$V"; then
  APP="build/mac/TRMWO Service App.app"
  echo ""
  read -r -p "  Install it in Applications now? (Y/n): " A
  case "${A:-Y}" in
    n|N) echo "  The app is in: $PWD/$APP" ;;
    *)
      DEST="/Applications"
      rm -rf "$DEST/TRMWO Service App.app" 2>/dev/null
      if ! cp -R "$APP" "$DEST/" 2>/dev/null; then
        DEST="$HOME/Applications"; mkdir -p "$DEST"; rm -rf "$DEST/TRMWO Service App.app"; cp -R "$APP" "$DEST/"
      fi
      echo ""
      echo "  Installed in $DEST. Your songs, templates and Bible are kept from any earlier version."
      echo "  Tip: drag TRMWO Service App from Applications to the Dock to keep it handy."
      echo "  Opening it now..."
      open "$DEST/TRMWO Service App.app"
      ;;
  esac
else
  echo ""
  echo "  The build stopped. The message above says why."
fi
echo ""
read -r -n 1 -s -p "  Press any key to close this window."
echo ""

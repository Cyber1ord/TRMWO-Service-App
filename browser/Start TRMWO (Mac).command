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
(sleep 1; open "http://localhost:8090") &
node stream-helper.js

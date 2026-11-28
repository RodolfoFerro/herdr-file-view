#!/bin/sh
# Installs (or updates) the file-view mod into Herdr's home and checks it.
set -eu
HOME_DIR="${HERDR_APP_HOME:-$HOME/.config/herdr-app}"
SRC="$(cd "$(dirname "$0")" && pwd)/mods/file-view"
DEST="$HOME_DIR/mods/file-view"
mkdir -p "$DEST"
# mod.json first: Herdr reads "place" when it first sees the folder.
cp "$SRC/mod.json" "$DEST/mod.json"
for f in "$SRC"/*.js; do cp "$f" "$DEST/"; done
if command -v herdr-app >/dev/null 2>&1; then
  herdr-app check "$DEST"
else
  echo "Copied to $DEST (herdr-app not on PATH, skipped the check)"
fi

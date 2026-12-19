#!/data/data/com.termux/files/usr/bin/bash
# update.sh — Update OpenCode 2 to the latest release
set -euo pipefail

DIR="$HOME/opencode-native"
WORK="$DIR/work"
LIB="$DIR/lib231p"

echo "Checking latest OpenCode 2 version on npm..."
LATEST=$(npm view @opencode/cli-linux-arm64 version)
CURRENT=$("$DIR/opencode" --version 2>/dev/null | awk '{print $NF}' || echo "none")

echo "Current: $CURRENT"
echo "Latest:  $LATEST"

if [ "$CURRENT" = "v$LATEST" ] || [ "$CURRENT" = "$LATEST" ]; then
  echo "OpenCode is already up to date ($CURRENT)."
  exit 0
fi

echo "Downloading @opencode/cli-linux-arm64@$LATEST..."
mkdir -p "$WORK/tmp_update"
curl -fL --retry 3 -o "$WORK/tmp_update/cli.tgz" \
  "https://registry.npmjs.org/@opencode/cli-linux-arm64/-/cli-linux-arm64-${LATEST}.tgz"

tar -xzf "$WORK/tmp_update/cli.tgz" -C "$WORK/tmp_update"
cp "$WORK/tmp_update/package/bin/opencode" "$WORK/opencode.new"

patchelf --set-interpreter "$LIB/ld-linux-aarch64.so.1" --set-rpath "$LIB" "$WORK/opencode.new"
chmod +x "$WORK/opencode.new"

if "$WORK/opencode.new" --version >/dev/null 2>&1; then
  mv "$WORK/opencode.new" "$WORK/opencode"
  cp "$WORK/opencode" "$WORK/opencode.bak"
  rm -rf "$WORK/tmp_update"
  echo "Successfully updated to $("$WORK/opencode" --version)!"
else
  echo "Verification failed! Keeping existing binary."
  rm -rf "$WORK/tmp_update" "$WORK/opencode.new"
  exit 1
fi

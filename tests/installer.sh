#!/usr/bin/env bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd)
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" PREFIX="$tmp/prefix" TFORGE_HOME="$tmp/data"
mkdir -p "$HOME" "$PREFIX/bin" "$tmp/source"
export PATH="$PREFIX/bin:$PATH"
cd "$tmp/source"
cp "$root"/*.mjs "$root/registry.json" "$root/tforge" .
sed "s|^repo=.*|repo=file://$tmp/source|" "$root/install.sh" > install.sh
git init -q -b main
git config user.name Test
git config user.email test@example.invalid
git add .
git commit -qm initial

# All package operations are isolated from the host.
cat > "$PREFIX/bin/pkg" <<'SCRIPT'
[[ "$*" == "install -y ripgrep" ]] || exit 1
ln -s "$PREFIX/bin/bash" "$PREFIX/bin/rg"
SCRIPT
chmod +x "$PREFIX/bin/pkg"

for cmd in patchelf dpkg-deb; do
  ln -sf "$(type -P bash)" "$PREFIX/bin/$cmd"
done
for cmd in bash git node ln dirname realpath mkdir tar curl sha256sum sha512sum; do
  ln -s "$(type -P "$cmd")" "$PREFIX/bin/$cmd"
done
cd "$tmp"
PATH="$PREFIX/bin" bash < source/install.sh
test -x "$PREFIX/bin/rg"
test -L "$PREFIX/bin/tforge"
test ! -e "$TFORGE_HOME"
git -C source commit --allow-empty -qm next
bash < source/install.sh
test "$(git -C source rev-parse HEAD)" = "$(git -C "$HOME/termuxforge" rev-parse HEAD)"
echo local > "$HOME/termuxforge/local"
if bash < source/install.sh; then exit 1; fi
grep -qx local "$HOME/termuxforge/local"
mkdir -p "$HOME/.local/bin"
export PATH="$HOME/.local/bin:$PATH"
echo unrelated > "$HOME/.local/bin/tforge"
if bash source/install.sh; then exit 1; fi
grep -qx unrelated "$HOME/.local/bin/tforge"
test ! -e "$TFORGE_HOME"
echo 'Patcher-only install, update, and conflict checks passed.'

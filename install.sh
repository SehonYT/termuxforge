#!/usr/bin/env bash
set -eu
dir=$(cd "$(dirname "$0")" && pwd)
command -v pkg >/dev/null || { echo 'Run this installer in Termux.' >&2; exit 1; }
for cmd in node curl tar patchelf rg dpkg-deb sha256sum sha512sum; do
  if ! command -v "$cmd" >/dev/null; then
    pkg install -y nodejs-lts curl tar patchelf ripgrep coreutils dpkg
    break
  fi
done
dest="$HOME/.local/bin/tforge"
mkdir -p "$HOME/.local/bin"
if [[ -e "$dest" || -L "$dest" ]]; then
  [[ "$(realpath "$dest")" == "$dir/tforge" ]] || { echo "$dest already exists" >&2; exit 1; }
else
  ln -s "$dir/tforge" "$dest"
fi
echo 'Installed ~/.local/bin/tforge. Keep this checkout.'
case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) echo 'Add ~/.local/bin to PATH.' ;; esac
"$dest" list

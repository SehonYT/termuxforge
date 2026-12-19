#!/usr/bin/env bash
# Use the standalone report and checks with TermuxForge's private build paths.
set -eu
dir=$(cd "$(dirname "$0")/../.." && pwd)
prefix=${FREEBUFF_PREFIX:-${PREFIX:-/data/data/com.termux/files/usr}}
bin=$(node "$dir/forge.mjs" locate freebuff 2>/dev/null || true)
failures=0
source <(sed -n '/^check() {$/,/^}/p; /^deps() {$/,/^}/p' "$dir/packages/freebuff/native/doctor.sh")
revision() { node "$dir/forge.mjs" revision freebuff; }
launcher() { [[ -n $bin ]] && grep -q FREEBUFF_NATIVE_HOOK "$(dirname "$bin")/launcher/package/launcher.js"; }
binary() { node "$dir/forge.mjs" doctor freebuff; }
wrapper() { [[ $(realpath "$(type -P freebuff)") == "$dir/tforge" ]]; }
source <(sed -n '/^printf .Freebuff Native/,$p' "$dir/packages/freebuff/native/doctor.sh" | sed 's|test -x "$HOME/.local/bin/freebuff"|wrapper|')

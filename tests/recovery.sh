#!/usr/bin/env bash
# Run real launcher dispatch and recovery against isolated executable fixtures.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" TFORGE_HOME="$tmp/data" TFORGE_AUTO_UPDATE=0 TFORGE_PROXY=0
export TEST_BASH="$(type -P bash)"
mkdir -p "$HOME" "$TFORGE_HOME"
cp -R core packages shared runtime registry.json forge.mjs tforge "$tmp"
cd "$tmp"
# Keep the rollback transaction real. Avoid contacting any upstream source.
cat > core/diagnostics/index.mjs <<'JS'
import fs from 'node:fs'
export const metadata=stage=>JSON.parse(fs.readFileSync(stage+'/manifest.json'))
export const intact=()=>true
export function verify(stage) {
  if (fs.existsSync(stage+'/failed')) throw Error('test launch failure')
}
JS
for tool in agy opencode codex freebuff; do
  base=$TFORGE_HOME/$tool
  mkdir -p "$base"
  for build in bad good; do
    stage=$base/build-$build
    mkdir -p "$stage"
    binary=$(node -p "require('./registry.json').$tool.binary")
    mkdir -p "$stage/$(dirname "$binary")"
    printf '{"binary":"%s","files":{}}' "$binary" > "$stage/manifest.json"
    if [[ $tool == freebuff ]]; then
      mkdir -p "$stage/launcher/package"
      cat > "$stage/launcher/package/index.js" <<'JS'
const fs=require('node:fs')
fs.appendFileSync(process.env.HOME+'/calls',process.argv.slice(-1)[0]+'\n')
if (__dirname.includes('build-bad')) {
  if (!process.env.HEALTHY) fs.writeFileSync(__dirname+'/../../failed','')
  process.exit(126)
}
JS
    else
      echo "#!$TEST_BASH" > "$stage/$binary"
      cat >> "$stage/$binary" <<'SCRIPT'
echo "${!#}" >> "$HOME/calls"
if [[ $0 == *build-bad* ]]; then
  [[ -n ${HEALTHY:-} ]] || touch "${0%/build-bad/*}/build-bad/failed"
  exit "$STATUS"
fi
SCRIPT
      chmod +x "$stage/$binary"
    fi
  done
  echo '{"current":"build-bad","previous":"build-good"}' > "$base/state.json"
  if [[ $tool == agy ]]; then
    # An ordinary user command returning 127 must not be executed twice.
    : > "$HOME/calls"
    rc=0
    HEALTHY=1 STATUS=127 bash tforge agy once 2>"$tmp/messages" || rc=$?
    test "$rc" = 127
    printf 'once\n' | cmp - "$HOME/calls"
  fi
  export STATUS=127
  [[ $tool != codex ]] || STATUS=159
  : > "$HOME/calls"
  bash tforge "$tool" "one two" 2> "$tmp/messages" || { cat "$tmp/messages"; exit 1; }
  printf 'one two\none two\n' | cmp - "$HOME/calls"
  grep -q '"current":"build-good"' "$base/state.json"
  test ! -d "$base/build-bad"
  test -f "$base/$(node -p "require('$base/state.json').previous")/manifest.json"
  echo "$tool recovery passed"
done

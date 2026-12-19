#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" TFORGE_HOME="$tmp/data" TFORGE_UPDATE_INTERVAL=0
export TEST_BASH="$(type -P bash)"
mkdir "$HOME" "$tmp/source"
cp -R core packages shared runtime registry.json tforge forge.mjs "$tmp/source/"
cd "$tmp/source"
sed -i "s@https://github.com/SehonYT/termuxforge|@file://$tmp/source|@" core/updater/refresh.sh
# Local feed for offline tests. Use actual resolver and selection tests separately.
sed -i 's/export function latest(name)/function networkLatest(name)/' core/updater/releases.mjs
cat >> core/updater/releases.mjs <<'JS'
export function latest(name) {
  const pin=registry[name]
  if (process.env.TEST_RELEASE && name==='agy')
    return {version:process.env.TEST_RELEASE,hash:'a'.repeat(128),url:'https://example.invalid/test'}
  return selectRelease(name)
}
JS
# Exercise the real refresh and selection logic with offline builds.
cat > core/installer/index.mjs <<'JS'
import fs from 'node:fs'
import {join,mkdir} from '../config.mjs'
import {linkCommand} from '../installer/commands.mjs'
import {activate} from '../recovery/state.mjs'
import {patchId} from '../updater/version.mjs'
export function install(base,name,release) {
  if (process.env.FAIL===name) throw Error('test failure')
  mkdir(base)
  const dir=fs.mkdtempSync(join(base,'build-'))
  fs.writeFileSync(join(dir,'manifest.json'),JSON.stringify({version:release.version,release,binary:'tool',patchId:patchId(name)}))
  fs.writeFileSync(join(dir,'tool'),'#!'+process.env.TEST_BASH+'\nprintf "%s\\n" "$@"\n',{mode:0o755})
  linkCommand(name)
  activate(base,dir.slice(base.length+1))
  console.log('built '+name)
}
JS
echo 'export const intact=()=>true,verify=()=>{},metadata=stage=>JSON.parse(fs.readFileSync(stage+"/manifest.json")); import fs from "node:fs"' > core/diagnostics/index.mjs
git init -q -b main
git config user.name Test
git config user.email test@example.invalid
git add .
git commit -qm initial
git clone -q --depth 1 "file://$tmp/source" "$tmp/client"
cd "$tmp/client"
export PATH="$HOME/.local/bin:$(dirname "$(type -P node)"):${PREFIX:-/usr}/bin:/usr/bin:/bin:/system/bin" TFORGE_PROXY=0
mkdir -p "$HOME/.local/bin"
ln -s "$PWD/tforge" "$HOME/.local/bin/tforge"
echo original > "$HOME/.local/bin/agy"
bash tforge update > "$tmp/out"
grep -q 'No managed CLIs' "$tmp/out"
bash tforge update codex
bash tforge update agy
bash tforge update > "$tmp/out"
test "$(grep -c 'is current' "$tmp/out")" = 2
echo '# recipe only' >> "$tmp/source/packages/codex/launch.sh"
git -C "$tmp/source" commit -qam patch
TFORGE_AUTO_UPDATE=0 bash tforge background
test "$(git rev-parse HEAD)" != "$(git -C "$tmp/source" rev-parse HEAD)"
bash tforge background > "$tmp/out"
grep -qx 'built codex' "$tmp/out"
grep -q 'agy .*is current' "$tmp/out"
grep -q 'updated codex' "$TFORGE_HOME/.notice"
bash tforge rollback codex
node forge.mjs ensure codex > "$tmp/out"
test ! -s "$tmp/out"
bash tforge background > "$tmp/out"
if grep -q 'built codex' "$tmp/out"; then exit 1; fi
bash tforge update codex > "$tmp/out"
grep -qx 'built codex' "$tmp/out"
sed -i 's/"patchVersion": [0-9][0-9]*/"patchVersion": 9999/g' "$tmp/source/registry.json"
git -C "$tmp/source" commit -qam bump
cp "$TFORGE_HOME/codex/state.json" "$tmp/old"
if FAIL=codex bash tforge update > "$tmp/out"; then exit 1; fi
bash tforge logs > "$tmp/trace"
grep -q "apply update  codex" "$tmp/trace"
grep -q "test failure" "$tmp/trace"
grep -q "core/installer/index.mjs:" "$tmp/trace"
cmp "$tmp/old" "$TFORGE_HOME/codex/state.json"
grep -qx 'built agy' "$tmp/out"
bash tforge update > "$tmp/out"
grep -qx 'built codex' "$tmp/out"
grep -q 'agy .*is current' "$tmp/out"
test -L "$HOME/.local/bin/codex"
grep -qx original "$HOME/.local/bin/agy"
bash tforge link agy --replace
test -L "$HOME/.local/bin/agy"
echo '# initial run' >> "$tmp/source/packages/antigravity/launch.sh"
git -C "$tmp/source" commit -qam first
TFORGE_UPDATE_INTERVAL=21600 bash "$HOME/.local/bin/agy" "hello world" --example > "$tmp/args" 2> "$tmp/messages"
grep -q 'agy patch update available' "$tmp/messages"
printf 'hello world\n--example\n' | cmp - "$tmp/args"
TFORGE_UPDATE_INTERVAL=21600 bash "$HOME/.local/bin/agy" --version 2> "$tmp/messages"
test ! -s "$tmp/messages"
# A patch pulled by another CLI must apply even within the check interval.
echo '# local patch' >> packages/antigravity/launch.sh
TFORGE_UPDATE_INTERVAL=21600 bash "$HOME/.local/bin/agy" --version > "$tmp/args" 2> "$tmp/messages"
grep -q 'built agy' "$tmp/messages"
git restore packages/antigravity/launch.sh
TEST_RELEASE=1.6.1 bash "$HOME/.local/bin/agy" update > "$tmp/messages"
grep -q 'software update 1.6.0 → 1.6.1' "$tmp/messages"
bash "$HOME/.local/bin/agy" update > "$tmp/messages"
grep -q 'agy 1.6.1 .*is current' "$tmp/messages"
bash tforge uninstall agy
grep -qx original "$HOME/.local/bin/agy"
bash tforge uninstall codex
test ! -L "$HOME/.local/bin/codex"
echo local > local
if bash tforge update; then exit 1; fi
grep -qx local local
bash tforge freebuff repair > "$tmp/out" 2> "$tmp/messages"
grep -q "Repairing Freebuff from the local checkout" "$tmp/messages"
grep -qx "built freebuff" "$tmp/out"
echo 'Patch-only refresh, rollback, retry and clean checkout checks passed.'

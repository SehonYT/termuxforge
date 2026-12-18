#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export HOME="$tmp/home" TFORGE_HOME="$tmp/data" TFORGE_UPDATE_INTERVAL=0
mkdir "$HOME" "$tmp/source"
cp -R core packages shared runtime registry.json tforge forge.mjs "$tmp/source/"
cd "$tmp/source"
sed -i "s@https://github.com/SehonYT/termuxforge|@file://$tmp/source|@" core/updater/refresh.sh
# Exercise the real refresh and selection logic with offline builds.
cat > core/installer/index.mjs <<'JS'
import fs from 'node:fs'
import {join,mkdir} from '../config.mjs'
import {activate} from '../recovery/state.mjs'
import {patchId} from '../updater/version.mjs'
export function install(base,name) {
  if (process.env.FAIL===name) throw Error('test failure')
  mkdir(base)
  const dir=fs.mkdtempSync(join(base,'build-'))
  fs.writeFileSync(join(dir,'manifest.json'),JSON.stringify({patchId:patchId(name)}))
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
bash tforge background > "$tmp/out"
if grep -q 'built codex' "$tmp/out"; then exit 1; fi
bash tforge update codex > "$tmp/out"
grep -qx 'built codex' "$tmp/out"
sed -i 's/"patchVersion": 1/"patchVersion": 2/g' "$tmp/source/registry.json"
git -C "$tmp/source" commit -qam bump
cp "$TFORGE_HOME/codex/state.json" "$tmp/old"
if FAIL=codex bash tforge update > "$tmp/out"; then exit 1; fi
cmp "$tmp/old" "$TFORGE_HOME/codex/state.json"
grep -qx 'built agy' "$tmp/out"
bash tforge update > "$tmp/out"
grep -qx 'built codex' "$tmp/out"
grep -q 'agy .*is current' "$tmp/out"
echo local > local
if bash tforge update; then exit 1; fi
grep -qx local local
echo 'Patch-only refresh, rollback, retry and clean checkout checks passed.'

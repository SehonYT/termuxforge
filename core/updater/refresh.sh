#!/usr/bin/env bash
set -eu
dir=$1
mode=$2
local_only() {
  if [[ $mode == background || $mode == launch ]]; then exit 3; fi
  echo "  • Local recipes only ($1)"
  exit 0
}
[[ -d "$dir/.git" ]] || local_only 'no Git checkout'
remote=$(git -C "$dir" remote get-url origin 2>/dev/null) || local_only 'no origin'
case "$remote" in
  https://github.com/SehonYT/termuxforge|https://github.com/SehonYT/termuxforge.git) ;;
  *) local_only 'custom origin' ;;
esac
[[ $(git -C "$dir" branch --show-current) == main ]] || local_only 'outside main'
status=$(git -C "$dir" status --porcelain)
if [[ -n $status ]]; then
  echo 'Save local changes before updating. Run tforge repair PACKAGE for a local rebuild.' >&2
  exit 1
fi
before=$(git -C "$dir" rev-parse --short HEAD)
[[ $mode == launch ]] || echo '  ↻ Checking TermuxForge…'
GIT_TERMINAL_PROMPT=0 git -C "$dir" -c http.lowSpeedLimit=1 -c http.lowSpeedTime=30 fetch -q origin main
git -C "$dir" merge --ff-only -q FETCH_HEAD
after=$(git -C "$dir" rev-parse --short HEAD)
if [[ $before == "$after" ]]; then
  [[ $mode == launch ]] || echo "  ✓ Patcher unchanged ($after)"
else
  echo "  ✓ Patcher updated ($before → $after)"
fi

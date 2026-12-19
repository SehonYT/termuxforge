#!/usr/bin/env bash
# update.sh — check for and apply Codex CLI updates safely, re-patching every
# binary and rolling back automatically if verification fails.
#
# Modes:
#   --manual      check, download, patch, and verify (interactive/explicit update)
#   --background  throttled silent check launched on startup (writes .update_notice)
set -u

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
MODE="--manual"
EXTRA_ARGS=()
for arg in "$@"; do
  case "$arg" in
    --manual|--background) MODE="$arg" ;;
    *) EXTRA_ARGS+=("$arg") ;;
  esac
done

PREFIX="${CODEX_PREFIX:-${PREFIX:-/data/data/com.termux/files/usr}}"
BIN_DIR="${CODEX_INSTALL_DIR:-$HOME/.local/bin}"
PORT="${CODEX_PROXY_PORT:-8975}"
LOCK_DIR="$DIR/.update.lock"

say()  { printf "\033[1;32m[codex-native]\033[0m %s\n" "$*"; }
warn() { printf "\033[1;33m[codex-native]\033[0m %s\n" "$*" >&2; }

# --- concurrency lock (with stale PID cleanup) ---
acquire_lock() {
  if mkdir "$LOCK_DIR" 2>/dev/null; then
    printf '%s\n' "$$" > "$LOCK_DIR/pid"
    return 0
  fi
  local pid
  pid="$(cat "$LOCK_DIR/pid" 2>/dev/null || true)"
  if [ -n "$pid" ] && kill -0 "$pid" 2>/dev/null; then
    return 1
  fi
  rm -rf "$LOCK_DIR" 2>/dev/null || true
  mkdir "$LOCK_DIR" 2>/dev/null || return 1
  printf '%s\n' "$$" > "$LOCK_DIR/pid"
  return 0
}
release_lock() { rm -rf "$LOCK_DIR" 2>/dev/null || true; }
if ! acquire_lock; then
  [ "$MODE" = "--manual" ] && say "an update is already in progress."
  exit 0
fi
trap release_lock EXIT

# --- throttling (background mode only) ---
if [ "$MODE" = "--background" ]; then
  CHECK_FILE="$DIR/.last_update_check"
  INTERVAL="${CODEX_UPDATE_INTERVAL:-21600}"
  NOW="$(date +%s 2>/dev/null || echo 0)"
  if [ -f "$CHECK_FILE" ] && [ "$NOW" -gt 0 ]; then
    LAST="$(cat "$CHECK_FILE" 2>/dev/null || echo 0)"
    case "$LAST" in ""|*[!0-9]*) LAST=0 ;; esac
    if [ $((NOW - LAST)) -lt "$INTERVAL" ] 2>/dev/null; then
      exit 0
    fi
  fi
  [ "$NOW" -gt 0 ] 2>/dev/null && printf '%s' "$NOW" > "$CHECK_FILE" 2>/dev/null
fi

# --- check latest vs installed ---
if [ "$MODE" = "--background" ]; then
  CHECK_JSON="$(node "$DIR/install-release.mjs" --check --quiet 2>/dev/null || true)"
  [ -n "$CHECK_JSON" ] || exit 0
  UP_TO_DATE="$(printf '%s' "$CHECK_JSON" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.upToDate ? "1" : "0");' 2>/dev/null || echo 1)"
  [ "$UP_TO_DATE" = "1" ] && exit 0

  OLD_VER="$(printf '%s' "$CHECK_JSON" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.installed || "none");' 2>/dev/null || echo none)"
  NEW_VER="$(printf '%s' "$CHECK_JSON" | node -e 'const d=JSON.parse(require("fs").readFileSync(0,"utf8")); console.log(d.latest || "latest");' 2>/dev/null || echo latest)"

  if node "$DIR/install-release.mjs" --quiet >/dev/null 2>&1; then
    printf '[codex-native] Auto-updated Codex CLI (%s -> %s, native, patched).\n' "$OLD_VER" "$NEW_VER" > "$DIR/.update_notice"
  fi
  exit 0
fi

# --- manual update ---
say "checking for Codex CLI updates..."
node "$DIR/install-release.mjs" "${EXTRA_ARGS[@]}"

# Keep installed wrapper in sync with wrapper.sh
TARGET="${CODEX_TARGET:-aarch64-unknown-linux-musl}"
case "$(uname -m)" in
  x86_64|amd64) TARGET="x86_64-unknown-linux-musl" ;;
esac
if [ -f "$DIR/wrapper.sh" ]; then
  mkdir -p "$BIN_DIR"
  TMP_W="$BIN_DIR/.codex-wrapper.$$"
  sed -e "s|@NATIVE_DIR@|$DIR|g" \
      -e "s|@PREFIX@|$PREFIX|g" \
      -e "s|@TARGET@|$TARGET|g" \
      "$DIR/wrapper.sh" > "$TMP_W"
  chmod 755 "$TMP_W"
  if bash -n "$TMP_W" 2>/dev/null; then
    mv -f "$TMP_W" "$BIN_DIR/codex"
  else
    rm -f "$TMP_W"
    warn "wrapper syntax check failed; kept existing wrapper"
  fi
fi

say "ready: $("$BIN_DIR/codex" --version 2>/dev/null | tail -1 || echo 'ok')"

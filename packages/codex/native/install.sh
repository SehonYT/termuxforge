#!/usr/bin/env bash
# codex-native installer — run the official OpenAI Codex CLI natively on
# unsupported platforms (Termux/Android: armv8l 32-bit userland + arm64 kernel,
# aarch64, x86_64) with no qemu and no proot.
set -eu

NATIVE_DIR="$(cd "$(dirname "$0")" && pwd)"
PREFIX="${CODEX_PREFIX:-${PREFIX:-/data/data/com.termux/files/usr}}"
CODEX_HOME_DIR="${CODEX_HOME:-$HOME/.codex}"
BIN_DIR="${CODEX_INSTALL_DIR:-$HOME/.local/bin}"

say() { printf "\033[1;32m[codex-native]\033[0m %s\n" "$*"; }
warn() { printf "\033[1;33m[codex-native]\033[0m %s\n" "$*" >&2; }
die() { printf "\033[1;31m[codex-native]\033[0m %s\n" "$*" >&2; exit 1; }

# --- platform detection ---
UNAME_S="$(uname -s)"
UNAME_M="$(uname -m)"
[ "$UNAME_S" = "Linux" ] || die "codex-native targets Linux/Termux (detected: $UNAME_S)"

TARGET=""
case "$UNAME_M" in
  aarch64|arm64|armv8l)
    TARGET="aarch64-unknown-linux-musl"
    ;;
  x86_64|amd64)
    TARGET="x86_64-unknown-linux-musl"
    ;;
  armv7l|armv7|arm)
    die "this device has a 32-bit ARM kernel ($UNAME_M); Codex ships only 64-bit binaries and cannot run natively"
    ;;
  *)
    die "unsupported architecture: $UNAME_M"
    ;;
esac
export CODEX_TARGET="$TARGET"
say "platform: $UNAME_S ($UNAME_M), release target: $TARGET"

# --- dependencies ---
IS_TERMUX=0
case "$PREFIX" in *com.termux*) IS_TERMUX=1 ;; esac
[ -n "${TERMUX_VERSION:-}" ] && IS_TERMUX=1

MISSING=""
for t in node curl tar rg; do
  command -v "$t" >/dev/null 2>&1 || MISSING="$MISSING $t"
done
if [ -n "$MISSING" ]; then
  if [ "$IS_TERMUX" -eq 1 ] && command -v pkg >/dev/null 2>&1; then
    say "installing missing packages:$MISSING"
    pkg install -y nodejs-lts curl tar ripgrep 2>/dev/null || pkg install -y nodejs curl tar ripgrep
  else
    die "missing required dependencies:$MISSING"
  fi
fi
for t in node curl tar; do
  command -v "$t" >/dev/null 2>&1 || die "missing dependency even after install: $t"
done

# --- verify the kernel can execute 64-bit AArch64 binaries (armv8l can be 32-bit-only) ---
if [ "$TARGET" = "aarch64-unknown-linux-musl" ]; then
  PROBE_RC=0
  node -e '
    const fs = require("fs");
    const { execFileSync } = require("child_process");
    const path = require("path");
    const os = require("os");
    const p = path.join(os.tmpdir(), "codex-arch-probe-" + process.pid);
    const elf = Buffer.alloc(4096);
    elf.writeUInt32LE(0x464c457f, 0); elf[4] = 2; elf[5] = 1; elf[6] = 1;
    elf.writeUInt16LE(2, 16); elf.writeUInt16LE(183, 18); elf.writeUInt32LE(1, 20);
    elf.writeBigUInt64LE(0x400100n, 24); elf.writeBigUInt64LE(64n, 32);
    elf.writeUInt16LE(64, 52); elf.writeUInt16LE(56, 54); elf.writeUInt16LE(1, 56);
    elf.writeUInt32LE(1, 64); elf.writeUInt32LE(5, 68);
    elf.writeBigUInt64LE(0n, 72); elf.writeBigUInt64LE(0x400000n, 80); elf.writeBigUInt64LE(0x400000n, 88);
    elf.writeBigUInt64LE(4096n, 96); elf.writeBigUInt64LE(4096n, 104); elf.writeBigUInt64LE(0x1000n, 112);
    // mov x8, #94 (exit_group); mov x0, #0; svc #0
    [0xd2800bc8, 0xd2800000, 0xd4000001].forEach((w, i) => elf.writeUInt32LE(w >>> 0, 0x100 + i * 4));
    fs.writeFileSync(p, elf, { mode: 0o755 });
    try { execFileSync(p, [], { stdio: "ignore", timeout: 5000 }); }
    finally { fs.rmSync(p, { force: true }); }
  ' 2>/dev/null || PROBE_RC=$?
  if [ "$PROBE_RC" -ne 0 ]; then
    say "64-bit execution probe failed (exit $PROBE_RC). Diagnostics:"
    say "  uname -m:  $UNAME_M"
    say "  kernel:    $(uname -r)"
    say "  abilist:   $(getprop ro.product.cpu.abilist 2>/dev/null || echo unknown)"
    die "this device cannot execute 64-bit (aarch64) binaries natively"
  fi
fi

# --- install / patch latest (or --release) Codex standalone package ---
node "$NATIVE_DIR/install-release.mjs" "$@" || die "Codex release install/patch failed"

# --- seed Android-compatible ~/.codex/config.toml defaults without overwriting user choices ---
mkdir -p "$CODEX_HOME_DIR"
node -e '
  const fs = require("fs");
  const path = require("path");
  const cfgPath = path.join(process.argv[1], "config.toml");
  let txt = fs.existsSync(cfgPath) ? fs.readFileSync(cfgPath, "utf8") : "";
  let changed = false;

  if (!/^\s*sandbox_mode\s*=/m.test(txt)) {
    // Android app sandbox blocks bubblewrap user namespaces and kernel 4.9 lacks Landlock.
    txt = "sandbox_mode = \"danger-full-access\"\n" + (txt ? "\n" + txt : "");
    changed = true;
  }

  if (!/^\s*respect_system_proxy\s*=/m.test(txt)) {
    if (/^\s*\[features\]\s*$/m.test(txt)) {
      txt = txt.replace(/^(\s*\[features\]\s*)$/m, "$1\nrespect_system_proxy = true");
    } else {
      txt = txt.trimEnd() + "\n\n[features]\nrespect_system_proxy = true\n";
    }
    changed = true;
  }

  // Android Termux home paths + socket names exceed SUN_LEN (108 bytes) for
  // app-server-daemon sockets; run the embedded app-server in-process instead.
  if (!/^\s*daemon_auto_start\s*=/m.test(txt)) {
    if (/^\s*\[features\]\s*$/m.test(txt)) {
      txt = txt.replace(/^(\s*\[features\]\s*)$/m, "$1\ndaemon_auto_start = false");
    } else {
      txt = txt.trimEnd() + "\n\n[features]\ndaemon_auto_start = false\n";
    }
    changed = true;
  }

  // Let codex-native handle updates cleanly on Termux.
  if (!/^\s*daemon_updates\s*=/m.test(txt)) {
    if (/^\s*\[features\]\s*$/m.test(txt)) {
      txt = txt.replace(/^(\s*\[features\]\s*)$/m, "$1\ndaemon_updates = false");
    } else {
      txt = txt.trimEnd() + "\n\n[features]\ndaemon_updates = false\n";
    }
    changed = true;
  }

  if (changed) {
    fs.writeFileSync(cfgPath, txt.replace(/^\n+/, ""));
    console.log("codex-native: updated " + cfgPath + " (sandbox_mode / respect_system_proxy)");
  }
' "$CODEX_HOME_DIR"

# --- install wrapper ---
mkdir -p "$BIN_DIR"
sed -e "s|@NATIVE_DIR@|$NATIVE_DIR|g" \
    -e "s|@PREFIX@|$PREFIX|g" \
    -e "s|@TARGET@|$TARGET|g" \
    "$NATIVE_DIR/wrapper.sh" > "$BIN_DIR/codex"
chmod 755 "$BIN_DIR/codex"
bash -n "$BIN_DIR/codex" || die "generated wrapper failed syntax check"

# Remove conflicting wrapper if an earlier one existed in $PREFIX/bin/codex
if [ "$BIN_DIR" != "$PREFIX/bin" ] && [ -f "$PREFIX/bin/codex" ]; then
  rm -f "$PREFIX/bin/codex"
fi

# Ensure ~/.local/bin is in PATH in shell profile if not already present
case ":$PATH:" in
  *":$BIN_DIR:"*) ;;
  *)
    PROFILE="$HOME/.bashrc"
    case "${SHELL:-}" in
      */zsh) PROFILE="$HOME/.zshrc" ;;
    esac
    if [ ! -f "$PROFILE" ] || ! grep -Fq "$BIN_DIR" "$PROFILE" 2>/dev/null; then
      printf '\nexport PATH="%s:$PATH"\n' "$BIN_DIR" >> "$PROFILE"
      say "added $BIN_DIR to PATH in $PROFILE"
    fi
    warn "add $BIN_DIR to PATH in your current shell: export PATH=\"$BIN_DIR:\$PATH\""
    ;;
esac

# --- final end-to-end verification through the real wrapper ---
VER="$("$BIN_DIR/codex" --version 2>/dev/null | tail -1 || true)"
[ -n "$VER" ] || die "verification failed: $BIN_DIR/codex --version produced no output"
say "installed: $VER ($TARGET, native, patched)"
say "commands: codex | codex login --device-auth | codex doctor | codex update | codex repair"

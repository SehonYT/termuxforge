case "$(node -p process.arch)" in
  x64|ia32) export FREEBUFF_BINARY_TARGET=linux-x64 ;;
  *) export FREEBUFF_BINARY_TARGET=linux-arm64 ;;
esac
export CODEBUFF_BINARY_TARGET="$FREEBUFF_BINARY_TARGET"
export CODEBUFF_NO_TERMINAL_WATCHDOG=1 CODEBUFF_RG_PATH="$(command -v rg)"
export TF_DNS="$dir/shared/dns/lookup.mjs" FREEBUFF_NATIVE_HOOK="$dir/packages/freebuff/bridge.cjs"
command_line=(node "$(dirname "$bin")/launcher/package/index.js")
# Both bundled and older search paths are used by Freebuff.
for rg_dir in "$(dirname "$bin")" "$HOME/.config/manicode"; do
  mkdir -p "$rg_dir" 2>/dev/null || continue
  if [[ ! -e $rg_dir/rg && ! -L $rg_dir/rg ]]; then
    ln -s "$CODEBUFF_RG_PATH" "$rg_dir/rg" 2>/dev/null || true
  fi
done

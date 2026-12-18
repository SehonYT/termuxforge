export FREEBUFF_BINARY_TARGET=linux-arm64 CODEBUFF_BINARY_TARGET=linux-arm64
export CODEBUFF_NO_TERMINAL_WATCHDOG=1 CODEBUFF_RG_PATH="$(command -v rg)"
export TF_DNS="$dir/shared/dns/lookup.mjs" TFORGE_FB_HOOK="$dir/packages/freebuff/hook.mjs"
command_line=(node "$(dirname "$bin")/launcher/package/index.js")
# Both bundled and older search paths are used by Freebuff.
for rg_dir in "$(dirname "$bin")" "$HOME/.config/manicode"; do
  mkdir -p "$rg_dir" 2>/dev/null || continue
  if [[ ! -e $rg_dir/rg && ! -L $rg_dir/rg ]]; then
    ln -s "$CODEBUFF_RG_PATH" "$rg_dir/rg" 2>/dev/null || true
  fi
done

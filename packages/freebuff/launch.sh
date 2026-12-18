export FREEBUFF_BINARY_TARGET=linux-arm64 CODEBUFF_BINARY_TARGET=linux-arm64
export CODEBUFF_NO_TERMINAL_WATCHDOG=1 CODEBUFF_RG_PATH="$(command -v rg)"
export TF_DNS="$dir/shared/dns/lookup.mjs" TFORGE_FB_HOOK="$dir/packages/freebuff/hook.mjs"
command_line=(node "$(dirname "$bin")/launcher/package/index.js")

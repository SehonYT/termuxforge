base=$(dirname "$(dirname "$bin")")
if [[ -s "$base/zone" && -d "$base/zoneinfo" ]]; then
  TZ=$(cat "$base/zone")
  export TZ
  exec 87<"$base/zone" 88<"$base/zoneinfo"
fi
# Android can fail to create the managed app-server socket.
if [[ ${CODEX_USE_DAEMON:-0} != 1 ]]; then
  local_session=yes
  for arg in "$@"; do
    case "$arg" in
      --) break ;;
      --no-daemon|--remote|--remote=*|app-server|remote-control|--version|-V|--help|-h)
        local_session=no; break ;;
    esac
  done
  if [[ $local_session == yes ]]; then set -- --no-daemon "$@"; fi
fi

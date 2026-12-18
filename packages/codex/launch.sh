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

# Apply defaults per process. Leave config files and sandbox settings alone.
config="${CODEX_HOME:-$HOME/.codex}/config.toml"
for feature in respect_system_proxy daemon_auto_start daemon_updates; do
  if [[ -r $config ]] && grep -Eq "^[[:space:]]*(features[.])?$feature[[:space:]]*=" "$config"; then
    continue
  fi
  if [[ $feature == respect_system_proxy ]]; then
    [[ ${TFORGE_PROXY:-1} != 0 ]] && command_line+=(-c "features.$feature=true")
  elif [[ ${CODEX_USE_DAEMON:-0} != 1 ]]; then
    command_line+=(-c "features.$feature=false")
  fi
done

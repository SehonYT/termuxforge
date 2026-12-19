#!/usr/bin/env bash
# Default to the patcher only. Download a CLI only after an explicit choice.
set -Eeu
installer_error() {
  printf 'TermuxForge installer failed at install.sh line %s in %s (exit %s)\n' "$2" "$3" "$1" >&2
}
trap 'installer_error "$?" "$LINENO" "${FUNCNAME[0]:-main}"' ERR
installer_source=${BASH_SOURCE[0]:-}
repo=https://github.com/SehonYT/termuxforge.git
fail() { printf 'TermuxForge: %s (install.sh line %s)\n' "$*" "${BASH_LINENO[0]}" >&2; exit 1; }

blue='' mint='' reset='' bold=''
if [[ -t 1 && -z ${NO_COLOR+x} && ${TERM:-dumb} != dumb ]]; then
  blue=$'\033[1;94m' mint=$'\033[1;92m' bold=$'\033[1m' reset=$'\033[0m'
fi

bootstrap() {
  printf '\n  %s❯_%s  TermuxForge  /  Syncing patcher…\n' "$blue" "$reset"
  local dir="$HOME/termuxforge"
  command -v git >/dev/null || pkg install -y git </dev/null
  if [[ -d "$dir/.git" ]]; then
    [[ "$(git -C "$dir" remote get-url origin)" == "$repo" ]] ||
      fail "Unexpected origin in $dir. No files changed."
    [[ "$(git -C "$dir" branch --show-current)" == main ]] ||
      fail "Switch $dir to main before updating."
    [[ -z "$(git -C "$dir" status --porcelain)" ]] ||
      fail "Save local changes in $dir before updating."
    git -C "$dir" fetch --quiet origin main </dev/null
    git -C "$dir" merge --ff-only --quiet FETCH_HEAD </dev/null
    [[ "$(git -C "$dir" rev-parse HEAD)" == "$(git -C "$dir" rev-parse FETCH_HEAD)" ]] ||
      fail "Local commits in $dir. Run its installer directly to use them."
  else
    git clone --depth 1 --branch main "$repo" "$dir" </dev/null
  fi
  exec bash "$dir/install.sh" "$@" </dev/null
}

install_patcher() {
  local dir="$1" cmd dest pkgname
  printf '\n  %s❯_%s  %sTermuxForge%s  /  Install\n\n' "$blue" "$reset" "$bold" "$reset"
  printf '  %s01%s  Check dependencies\n' "$blue" "$reset"
  local -a missing=()
  for cmd in node npm curl tar patchelf rg dpkg-deb sha256sum sha512sum; do
    command -v "$cmd" >/dev/null && continue
    case "$cmd" in
      node) pkgname=nodejs-lts ;;
      rg) pkgname=ripgrep ;;
      dpkg-deb) pkgname=dpkg ;;
      sha*sum) pkgname=coreutils ;;
      *) pkgname="$cmd" ;;
    esac
    [[ " ${missing[*]} " == *" $pkgname "* ]] || missing+=("$pkgname")
  done
  if (( ${#missing[@]} )); then
    pkg install -y "${missing[@]}" </dev/null
  fi
  for cmd in node npm curl tar patchelf rg dpkg-deb sha256sum sha512sum; do
    command -v "$cmd" >/dev/null || fail "Missing dependency: $cmd"
  done

  printf '  %s02%s  Link tforge\n' "$blue" "$reset"
  dest="$HOME/.local/bin/tforge"
  if [[ ":${PATH}:" != *":$HOME/.local/bin:"* ]]; then
    dest="${PREFIX:?Run inside Termux}/bin/tforge"
  fi
  mkdir -p "$(dirname "$dest")"
  if [[ -e "$dest" || -L "$dest" ]]; then
    [[ -L "$dest" && "$(realpath "$dest")" == "$dir/tforge" ]] ||
      fail "Refusing to replace $dest"
  else
    ln -s "$dir/tforge" "$dest"
  fi
  if [[ ${2:-} == --interactive ]]; then
    exec bash "$dest" setup </dev/tty
  fi
  if [[ ${2:-} == --install ]]; then
    exec bash "$dest" install "$3"
  fi
  bash "$dest" list
  printf '\n  %s✓ Patcher ready%s\n  No CLI was downloaded.\n\n' "$mint" "$reset"
  printf '  %stforge setup%s   Choose a CLI\n  %stforge help%s    All commands\n\n' "$bold" "$reset" "$bold" "$reset"
}

main() {
  case "$#:${1:-}:${2:-}" in
    0::|1:--interactive:|2:--install:codex|2:--install:freebuff|2:--install:opencode|2:--install:agy) ;;
    *) fail 'Usage: bash install.sh [--interactive | --install codex|freebuff|opencode|agy]' ;;
  esac
  command -v pkg >/dev/null || fail 'Run this installer in Termux.'
  if [[ -z "$installer_source" ]]; then
    bootstrap "$@"
  else
    local dir
    dir=$(cd "$(dirname "$installer_source")" && pwd -P)
    if [[ -f "$dir/forge.mjs" && -f "$dir/tforge" ]]; then
      install_patcher "$dir" "$@"
    else
      bootstrap "$@"
    fi
  fi
}

main "$@"

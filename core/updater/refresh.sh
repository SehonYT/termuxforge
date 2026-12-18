# Source only in the tforge launcher's explicit update path.
refresh_catalog() {
  local remote
  [[ -d "$dir/.git" ]] || return 0
  remote=$(git -C "$dir" remote get-url origin 2>/dev/null) || return 0
  case "$remote" in
    https://github.com/SehonYT/termuxforge|https://github.com/SehonYT/termuxforge.git) ;;
    *) return 0 ;;
  esac
  [[ $(git -C "$dir" branch --show-current) == main ]] || return 0
  if [[ -n $(git -C "$dir" status --porcelain) ]]; then
    echo 'Save local changes before updating. Use tforge repair for an offline rebuild.' >&2
    return 1
  fi
  echo '  ↻ Refreshing TermuxForge…'
  GIT_TERMINAL_PROMPT=0 git -C "$dir" fetch -q origin main
  git -C "$dir" merge --ff-only -q FETCH_HEAD
}

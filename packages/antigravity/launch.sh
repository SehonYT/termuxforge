# Keep the terminal's own shell available for Antigravity's child commands.
export SHELL="${SHELL:-$prefix/bin/bash}"
if [[ -x /data/data/com.termux/files/usr/bin/bash ]]; then
  export PATH="$dir/packages/antigravity/native/work:$PATH"
fi

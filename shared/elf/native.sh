#!/usr/bin/env bash
# Load the original wrapper's repatch function without running its main or
# writing to the standalone installation. Bind its library path to this build.
set -eu
DIR=$1
lib=$2
file=$3
source <(sed -n '/^repatch() {$/,/^}$/p' "$4" | sed 's|\$DIR/lib231p|$lib|g')
patchelf() { command patchelf --page-size 65536 "$@"; }
chmod 755 "$file"
repatch "$file"
[[ $(command patchelf --print-interpreter "$file") == "$lib/ld-linux-aarch64.so.1" ]]
[[ $(command patchelf --print-rpath "$file") == "$lib" ]]

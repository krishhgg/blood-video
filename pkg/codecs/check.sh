#!/usr/bin/env bash
# Tests build.sh and what it built: bash pkg/codecs/check.sh
set -euo pipefail
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export CC=${CC:-clang}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
version() { sed -n "s/^$1_VERSION=//p" "$here/build.sh"; }

bash "$here/build.sh" > "$work/again"
grep -q 'already built' "$work/again" || { echo "check.sh: a second build did the work again"; exit 1; }
"$CC" -std=c11 -Wall -Wextra -Werror -I "$here/vendor/include" "$here/check.c" -L "$here/vendor/lib" -lvpx -lopus -lpthread -lm -o "$work/check"
"$work/check" "v$(version VPX)" "libopus $(version OPUS)"

# refused NAME MESSAGE COMMAND...: the command must fail with the message and leave the libraries alone.
cp -r "$here" "$work/codecs"
before=$(cd "$work/codecs/vendor" && find . -type f -exec sha256sum {} + | sort)
refused() {
  local name=$1 message=$2
  shift 2
  if "$@" > "$work/said" 2>&1; then echo "check.sh: $name was accepted"; exit 1; fi
  grep -q -- "$message" "$work/said" || { echo "check.sh: $name gave another message:"; cat "$work/said"; exit 1; }
  [ "$before" = "$(cd "$work/codecs/vendor" && find . -type f -exec sha256sum {} + | sort)" ] || { echo "check.sh: $name changed the libraries"; exit 1; }
  [ "$(find "$work/codecs" -maxdepth 1 -name 'vendor*' | wc -l)" = 1 ] || { echo "check.sh: $name left a folder behind"; exit 1; }
}
# Another compiler makes the script build again. This one can only say its version.
printf '#!/bin/sh\n[ "$1" = --version ] && echo other || exit 1\n' > "$work/cc"
chmod +x "$work/cc"
mkdir "$work/downloads"
echo "not an archive" > "$work/downloads/libvpx-$(version VPX).tar.gz"
refused "a changed archive" "does not have the SHA-256 $(sed -n 's/^VPX_SHA256=//p' "$here/build.sh")" env CC="$work/cc" DOWNLOADS="$work/downloads" bash "$work/codecs/build.sh"
refused "a missing tool" "please install: no-such-compiler" env CC=no-such-compiler bash "$work/codecs/build.sh"
if [ -n "${DOWNLOADS:-}" ]; then
  refused "a compiler that does not work" "that failed" env CC="$work/cc" bash "$work/codecs/build.sh"
  echo "changed" >> "$work/codecs/licences/libvpx/PATENTS"
  refused "a changed licence text" "licences/libvpx/PATENTS is not the text in the source" env CC="$work/cc" bash "$work/codecs/build.sh"
fi
echo "build.sh refuses what it should."

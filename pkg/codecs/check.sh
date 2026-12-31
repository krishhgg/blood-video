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

# Fixed packets give the same samples on both kinds of machine, bit by bit, and those samples the same new packets.
# Each line of the list: the SHA-256 of the samples, the one of the new packets, and the name of the file.
"$CC" -std=c11 -Wall -Wextra -Werror -I "$here/vendor/include" "$here/check_bits.c" -L "$here/vendor/lib" -lopus -lm -o "$work/bits"
sum() { sha256sum "$1" | cut -d' ' -f1; }
while read -r samples packets name; do
  "$work/bits" decode "$here/testdata/opus/$name.packets" > "$work/samples" 2>> "$work/kinds" || { echo "check.sh: cannot decode $name.packets"; exit 1; }
  [ "$(sum "$work/samples")" = "$samples" ] || { echo "check.sh: $name.packets gives other samples than the list says"; exit 1; }
  channels=$(od -An -tu1 -N1 "$here/testdata/opus/$name.packets" | tr -d ' ')
  "$work/bits" encode "$channels" < "$work/samples" > "$work/packets" || { echo "check.sh: cannot encode the samples of $name.packets"; exit 1; }
  [ "$(sum "$work/packets")" = "$packets" ] || { echo "check.sh: the samples of $name.packets give other packets than the list says"; exit 1; }
done < "$here/testdata/opus/expected.txt"
echo "$(wc -l < "$here/testdata/opus/expected.txt") sounds are decoded and encoded to the expected bits. Kinds of packets: $(sort -nu "$work/kinds" | tr '\n' ' ')"

# Everything below works on copies, with a cache of their own.
cache=${XDG_CACHE_HOME:-$HOME/.cache}/blood-video/codecs
built=$cache/$(cat "$here/vendor/stamp")
export XDG_CACHE_HOME=$work/cache
mkdir -p "$work/cache/blood-video/codecs"
cp -r "$built" "$work/cache/blood-video/codecs/"
mine=$work/cache/blood-video/codecs/${built##*/}
# copy NAME: the package without the libraries.
copy() { mkdir "$work/$1" && tar -C "$here" -c --exclude='./vendor*' . | tar -C "$work/$1" -x; }
files() { (cd "$1" && find . -type f -exec sha256sum {} + | sort); }
# says MESSAGE FILE
says() { grep -q -- "$1" "$2" || { echo "check.sh: expected \"$1\", but got:"; cat "$2"; exit 1; }; }

copy other
bash "$work/other/build.sh" > "$work/said"
says "Took the finished" "$work/said"
[ "$(files "$here/vendor")" = "$(files "$work/other/vendor")" ] || { echo "check.sh: another copy of the repository got other files"; exit 1; }

# refused NAME MESSAGE COMMAND...: the command must fail with the message and leave the libraries alone.
cp -r "$here" "$work/codecs"
before=$(files "$work/codecs/vendor")
refused() {
  local name=$1 message=$2
  shift 2
  if "$@" > "$work/said" 2>&1; then echo "check.sh: $name was accepted"; exit 1; fi
  says "$message" "$work/said"
  [ "$before" = "$(files "$work/codecs/vendor")" ] || { echo "check.sh: $name changed the libraries"; exit 1; }
  [ "$(find "$work/codecs" -maxdepth 1 -name 'vendor*' | wc -l)" = 1 ] || { echo "check.sh: $name left a folder behind"; exit 1; }
  [ -z "$(find "$work/cache" -name 'new.*')" ] || { echo "check.sh: $name left a folder in the cache"; exit 1; }
}
# Another compiler makes the script build again. This one can only say its version.
printf '#!/bin/sh\n[ "$1" = --version ] && echo other || exit 1\n' > "$work/cc"
chmod +x "$work/cc"
mkdir "$work/downloads"
echo "not an archive" > "$work/downloads/libvpx-$(version VPX).tar.gz"
wrong="does not have the SHA-256 $(sed -n 's/^VPX_SHA256=//p' "$here/build.sh")"
refused "a changed archive" "$wrong" env CC="$work/cc" DOWNLOADS="$work/downloads" bash "$work/codecs/build.sh"
refused "a missing tool" "please install: no-such-compiler" env CC=no-such-compiler bash "$work/codecs/build.sh"
echo "changed" >> "$work/other/licences/opus/COPYING"
rm -r "$work/other/vendor"
refused "a finished build with other licence texts" "are not those of the source" bash "$work/other/build.sh"
[ ! -e "$work/other/vendor" ] || { echo "check.sh: it was used all the same"; exit 1; }
# A damaged build is not used. Here the new one fails too, because of the archive.
copy third
echo "changed" >> "$mine/lib/libopus.a"
if DOWNLOADS="$work/downloads" bash "$work/third/build.sh" > "$work/said" 2>&1; then echo "check.sh: a damaged build was used"; exit 1; fi
says "is damaged, so it is made again" "$work/said"
says "$wrong" "$work/said"
[ ! -e "$work/third/vendor" ] || { echo "check.sh: a damaged build was copied"; exit 1; }

# These need the sources.
if [ -n "${DOWNLOADS:-}" ]; then
  refused "a compiler that does not work" "that failed" env CC="$work/cc" bash "$work/codecs/build.sh"
  echo "changed" >> "$work/codecs/licences/libvpx/PATENTS"
  refused "a changed licence text" "licences/libvpx/PATENTS is not the text in the source" env CC="$work/cc" bash "$work/codecs/build.sh"
  # Two that start together: one builds, the other waits and takes the result.
  copy first
  copy second
  bash "$work/first/build.sh" > "$work/first.log" 2>&1 &
  one=$!
  bash "$work/second/build.sh" > "$work/second.log" 2>&1 &
  wait "$one" && wait "$!" || { cat "$work/first.log" "$work/second.log"; exit 1; }
  cat "$work/first.log" "$work/second.log" > "$work/both"
  [ "$(grep -c '^Done' "$work/both")" = 1 ] && [ "$(grep -c '^Took' "$work/both")" = 1 ] || { echo "check.sh: two at the same time did not share one build:"; cat "$work/both"; exit 1; }
  # Building again gives the same files.
  for name in first second; do
    [ "$(files "$here/vendor")" = "$(files "$work/$name/vendor")" ] || { echo "check.sh: another build gave other files"; exit 1; }
  done
fi
echo "build.sh refuses what it should."

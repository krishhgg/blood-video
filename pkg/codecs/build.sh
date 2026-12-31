#!/usr/bin/env bash
# Builds libvpx (VP9) and libopus from the source of their official releases, for the Linux machine it runs on.
#
#   bash pkg/codecs/build.sh
#
# The libraries and headers go to pkg/codecs/vendor/, which is not in git. Nothing is installed on the system.
# If they are there already and nothing changed, it does nothing. A finished build is also kept in
# ~/.cache/blood-video, or below XDG_CACHE_HOME, and every other copy of the repository on this machine takes
# it from there. It needs curl, tar, make, perl and clang, and on x86-64 also nasm. CC names another compiler,
# JOBS the number of parallel jobs. DOWNLOADS names a folder that holds the two archives already or is to keep them.
set -euo pipefail

VPX_VERSION=1.17.0
VPX_URL=https://storage.googleapis.com/downloads.webmproject.org/releases/webm/libvpx-$VPX_VERSION.tar.gz
VPX_SHA256=7f98aae5c52c46e85b7b26feabcab9b1554605e771bd1df1d6e6a00ee22fa8ed
OPUS_VERSION=1.6.1
OPUS_URL=https://downloads.xiph.org/releases/opus/opus-$OPUS_VERSION.tar.gz
OPUS_SHA256=6ffcb593207be92584df15b32466ed64bbec99109f007c82205f0194572411a1

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
export CC=${CC:-clang}
jobs=${JOBS:-$(getconf _NPROCESSORS_ONLN)}

fail() { echo "build.sh: $*" >&2; exit 1; }

case "$(uname -sm)" in
  "Linux x86_64") target=x86_64-linux-gcc; nasm="nasm" ;;
  "Linux aarch64") target=arm64-linux-gcc; nasm="" ;;
  Darwin*) echo "A Mac does not need these libraries."; exit 0 ;;
  *) fail "this is for Linux on x86-64 or arm64, not for $(uname -sm)" ;;
esac
# need TOOL...: stops if one is missing, and names them all.
need() {
  local tool missing=""
  for tool in "$@"; do command -v "$tool" > /dev/null || missing="$missing $tool"; done
  [ -z "$missing" ] || fail "please install:$missing"
}
need sha256sum flock "$CC"

# What the result depends on.
stamp=$(cat "${BASH_SOURCE[0]}" <("$CC" --version) <(uname -m) | sha256sum | cut -d' ' -f1)
if [ "$(cat "$here/vendor/stamp" 2> /dev/null || true)" = "$stamp" ]; then
  echo "libvpx $VPX_VERSION and libopus $OPUS_VERSION are already built."
  exit 0
fi

# One build for all copies of the repository. The second of two that start together waits here.
cache=${XDG_CACHE_HOME:-$HOME/.cache}/blood-video/codecs
mkdir -p "$cache"
exec 9> "$cache/lock"
flock 9
built=$cache/$stamp

# sums FOLDER: the SHA-256 of every file in it but the list itself.
sums() { (cd "$1" && find . -type f ! -name SHA256SUMS -print0 | LC_ALL=C sort -z | xargs -0 sha256sum); }

# take: puts a checked copy of the finished build at its place in this repository.
take() {
  [ "$(sums "$built")" = "$(cat "$built/SHA256SUMS")" ] || return 1
  diff -r "$built/licences" "$here/licences" > /dev/null || fail "the texts in pkg/codecs/licences are not those of the source"
  local new
  new=$(mktemp -d "$here/vendor.XXXXXX")
  cp -r "$built/lib" "$built/include" "$new/"
  # Another program may have changed the build since the check, so check the copy.
  if [ "$(sums "$new")" != "$(grep -v ' ./licences/' "$built/SHA256SUMS")" ]; then rm -rf "$new"; return 1; fi
  # Last, so that a copy that was stopped has no stamp.
  echo "$stamp" > "$new/stamp"
  chmod 755 "$new"
  rm -rf "$here/vendor"
  mv "$new" "$here/vendor"
}

if [ -d "$built" ]; then
  if take; then
    echo "Took the finished libvpx $VPX_VERSION and libopus $OPUS_VERSION from $built"
    exit 0
  fi
  echo "The finished build in $built is damaged, so it is made again."
  rm -rf "$built"
fi

need curl tar make perl $nasm
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# get NAME URL SHA256: downloads an archive, checks it, and only then unpacks it to $work/NAME.
get() {
  local archive=${DOWNLOADS:-$work}/${2##*/}
  if [ ! -f "$archive" ]; then
    mkdir -p "${archive%/*}"
    curl --fail --silent --show-error --location --proto '=https' --retry 3 --output "$work/download" "$2" || fail "cannot download $2"
    mv "$work/download" "$archive"
  fi
  echo "$3  $archive" | sha256sum --check --quiet > /dev/null 2>&1 || fail "$archive does not have the SHA-256 $3. Delete it and try again."
  mkdir "$work/$1"
  tar --extract --gzip --file "$archive" --directory "$work/$1" --strip-components=1 --no-same-owner
}

# same FILE COPY: the licence text that we ship is the one of the source that we build.
same() { cmp -s "$work/$1" "$here/licences/$2" || fail "licences/$2 is not the text in the source"; }

# step NAME COMMAND...: runs a command and shows its output only if it fails.
step() {
  echo "$1"
  shift
  "$@" > "$work/log" 2>&1 || { tail -n 40 "$work/log" >&2; fail "that failed"; }
}

get vpx "$VPX_URL" "$VPX_SHA256"
get opus "$OPUS_URL" "$OPUS_SHA256"
same vpx/LICENSE libvpx/LICENSE
same vpx/PATENTS libvpx/PATENTS
same vpx/third_party/x86inc/LICENSE x86inc/LICENSE
same opus/COPYING opus/COPYING

# No path of this machine is given to configure, because libvpx keeps its options in the library.
# VP9 only, encoder and decoder, without the programs, the tests and the foreign code that those need.
# --size-limit is for the decoder, and the same as in src/vp9_read.blood.
# -fwrapv: Give signed overflow a defined result.
mkdir "$work/vpx-build"
cd "$work/vpx-build"
step "Configuring libvpx $VPX_VERSION" ../vpx/configure --target="$target" --enable-pic --size-limit=8192x8192 \
  --disable-vp8 --disable-examples --disable-tools --disable-docs --disable-unit-tests \
  --disable-webm-io --disable-libyuv --extra-cflags="-g0 -fwrapv"
step "Building libvpx" make -j"$jobs"
step "Collecting libvpx" make install DESTDIR="$work/out"

# Without debug information, which would hold the path of the temporary folder.
mkdir "$work/opus-build"
cd "$work/opus-build"
# Plain C, and no multiplication joined with an addition: so sound is decoded and encoded to the same bits
# on both kinds of machine. check.sh tests that.
step "Configuring libopus $OPUS_VERSION" ../opus/configure --disable-shared --with-pic --disable-doc --disable-extra-programs \
  --disable-asm --disable-rtcd --disable-intrinsics CFLAGS="-O2 -ffp-contract=off"
step "Building libopus" make -j"$jobs"
step "Collecting libopus" make install DESTDIR="$work/out"

# Under its name only when it is complete, so that a stopped build is never taken for a finished one.
new=$(mktemp -d "$cache/new.XXXXXX")
trap 'rm -rf "$work" "$new"' EXIT
mkdir "$new/lib"
# The installed libvpx.a went through strip, and lld warns about every object in such a library. The one before
# that step has nothing to strip, because of -g0.
cp "$work/vpx-build/libvpx_g.a" "$new/lib/libvpx.a"
cp "$work/out/usr/local/lib/libopus.a" "$new/lib/"
cp -r "$work/out/usr/local/include" "$new/include"
cp -r "$here/licences" "$new/licences"
sums "$new" > "$new/SHA256SUMS"
mv "$new" "$built"
take || fail "the finished build in $built changed while it was copied"
echo "Done: $here/vendor"

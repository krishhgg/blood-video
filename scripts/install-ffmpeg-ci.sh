#!/usr/bin/env bash
# install-ffmpeg-ci.sh FOLDER : installs ffmpeg from Ubuntu. Its packages stay in FOLDER, and the next run takes them from there.
set -euo pipefail

keep=$1
install() { sudo apt-get install -y --no-install-recommends "$@"; }

if compgen -G "$keep/*.deb" > /dev/null; then
  # With its lists, apt downloads the same packages again. Without them it knows only the files here and what is installed,
  # and no place to download from.
  lists=$(mktemp -d)
  if install -o Dir::State::lists="$lists" "$keep"/*.deb; then exit 0; fi
  echo "The kept packages do not fit. They are loaded again."
fi

sudo apt-get update
sudo apt-get clean
install -o APT::Keep-Downloaded-Packages=true ffmpeg
mkdir -p "$keep"
rm -f "$keep"/*.deb
cp /var/cache/apt/archives/*.deb "$keep/"

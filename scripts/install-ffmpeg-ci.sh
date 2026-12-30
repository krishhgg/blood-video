#!/usr/bin/env bash
# Installs ffmpeg on GitHub's Ubuntu machines. The packages stay in a folder that the job caches, because the mirror is
# sometimes so slow that it alone used up the time of a job.
set -euo pipefail
keep=${1:?"Give the folder for the packages."}
install() { sudo apt-get install -y --no-install-recommends "$@"; }

if ls "$keep"/*.deb > /dev/null 2>&1; then
  if install "$keep"/*.deb; then exit 0; fi
  echo "The kept packages do not fit this machine, so they are downloaded again."
fi
sudo apt-get update
install -o APT::Keep-Downloaded-Packages=true ffmpeg
mkdir -p "$keep"
cp /var/cache/apt/archives/*.deb "$keep/"

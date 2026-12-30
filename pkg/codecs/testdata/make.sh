#!/usr/bin/env bash
# Made the clips here with ffmpeg 6.1.1:
#   bash pkg/codecs/testdata/make.sh FOLDER
# hidden.ivf has 42 pictures of 129x75 with hidden frames, which libvpx only makes in two passes. tiles.ivf has 8 of
# 520x66 in two columns that a decoder can take at the same time, and its frames say their size themselves.
# It also prints the SHA-256 of the pictures of each clip, as ffmpeg's own VP9 decoder gives them.
set -euo pipefail
out=$1
log=$(mktemp -d)
trap 'rm -rf "$log"' EXIT
encode() {
  local source=$1 size=$2
  shift 2
  ffmpeg -v error -y -f lavfi -i "$source" -vf "scale=$size,format=yuv420p" -c:v libvpx-vp9 -threads 1 -deadline good -crf 50 -b:v 0 "$@"
}
hidden() { encode testsrc2=s=130x76:r=30:d=1.4 129:75 -cpu-used 1 -auto-alt-ref 1 -lag-in-frames 25 -arnr-maxframes 7 -g 25 -passlogfile "$log/pass" "$@"; }
hidden -pass 1 -f null -
hidden -pass 2 "$out/hidden.ivf"
encode testsrc2=s=520x66:r=30:d=0.26 520:66 -cpu-used 4 -lag-in-frames 0 -tile-columns 1 -error-resilient 1 "$out/tiles.ivf"
for name in hidden tiles; do
  echo "$name $(ffmpeg -v error -c:v vp9 -i "$out/$name.ivf" -f rawvideo - | sha256sum | cut -d' ' -f1)"
done

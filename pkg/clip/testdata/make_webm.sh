#!/bin/bash
# Makes the clips in webm/ with ffmpeg, and expected-webm.tsv with ffprobe. The committed files are from ffmpeg 6.1.1 on Linux arm64.
# ours.webm is from pkg/encode_frames, whose program is the first argument.
# expected-sound.tsv has the first sound track of a file in the same way, with the header in front.
# Every line of expected-webm.tsv: file, width, height, ticks per second, then for each picture "start:size:key:SHA-256 of its bytes".
set -euo pipefail
encode_frames=$(realpath "$1")
mkdir -p "$(dirname "$0")/webm"; cd "$(dirname "$0")/webm"; rm -f ./*.webm; T=$(mktemp -d); trap 'rm -r "$T"' EXIT
ff() { ffmpeg -v error -y "$@"; }
make() { local out=$1 rate=$2; shift 2; ff -f lavfi -i "testsrc=s=64x36:r=$rate:d=2" -frames:v 24 -c:v libvpx-vp9 -threads 1 -crf 50 -b:v 0 -g 10 -pix_fmt yuv420p "$@" -fflags +bitexact -flags:v +bitexact "$out"; }
make plain.webm 30
make ntsc.webm 30000/1001
make tagged.webm 25 -color_range tv -colorspace bt709 -color_trc bt709 -color_primaries bt709
make full.webm 25 -vf scale=out_range=full:out_color_matrix=bt601 -color_range pc -colorspace smpte170m
make shape.webm 25 -vf setsar=4/3
make varying.webm 30 -vf "settb=1/60,setpts='N*3+mod(N\,3)*mod(N\,2)'" -fps_mode passthrough -enc_time_base 1/60
# Written as if it went to a network: no size of the file or of a cluster is known.
make live.webm 30 -f webm -live 1 -cluster_time_limit 200
ff -f lavfi -i "sine=d=1" -i plain.webm -map 1:v -map 0:a -c:v copy -c:a libopus -b:a 24k -fflags +bitexact sound.webm
# The sound starts 200 ms after the picture, in two channels.
ff -i plain.webm -itsoffset 0.2 -f lavfi -i "sine=d=0.3" -map 0:v -map 1:a -c:v copy -c:a libopus -ac 2 -b:a 24k -fflags +bitexact late-sound.webm
ff -i plain.webm -f lavfi -i "sine=d=0.3" -map 0:v -map 1:a -c:v copy -c:a libvorbis -fflags +bitexact vorbis.webm
ff -itsoffset 0.5 -i plain.webm -c copy -fflags +bitexact late.webm
ff -f lavfi -i "testsrc=s=64x36:r=30:d=0.5" -f rawvideo -pix_fmt rgba "$T/raw"
"$encode_frames" ours.webm 64 36 30/1 < "$T/raw" > /dev/null
# What is refused by name.
make alpha.webm 25 -pix_fmt yuva420p -auto-alt-ref 0
make ten-bits.webm 25 -pix_fmt yuv420p10le
make full-colour.webm 25 -pix_fmt yuv444p
ff -i plain.webm -c:v libvpx -b:v 100k -fflags +bitexact vp8.webm
ff -display_rotation 90 -i plain.webm -c copy -fflags +bitexact turned.webm
ff -i ../files/plain.mp4 -c copy -fflags +bitexact h264.mkv; mv h264.mkv h264.webm
ff -f lavfi -i "sine=d=0.2" -c:a libopus -b:a 24k -fflags +bitexact only-sound.webm
: > ../expected-webm.tsv
for f in plain ntsc tagged full shape varying live sound late ours; do
  { printf '%s.webm\t' $f; ffprobe -v error -select_streams v -show_entries stream=width,height,time_base -of csv=p=0 $f.webm | sed 's/,1\//\t/; s/,$//; s/,/\t/g' | tr -d '\n'
    ffprobe -v error -select_streams v -show_data_hash sha256 -show_entries packet=pts,size,flags,data_hash -of csv=p=0 $f.webm | awk -F, '{ sub(/SHA256:/, "", $4); printf "\t%s:%s:%s:%s", $1, $2, ($3 ~ /K/), $4 }'; echo; } >> ../expected-webm.tsv
done
# ffprobe takes the 6.5 ms before the first sound off each time. The block says 7 ms more, because its times are whole.
: > ../expected-sound.tsv
for f in sound late-sound; do
  { printf '%s.webm' $f; ffprobe -v error -select_streams a -show_data_hash sha256 -show_entries stream=extradata_hash -of csv=p=0 $f.webm | sed 's/^SHA256:/\t/' | tr -d '\n'
    ffprobe -v error -select_streams a -show_data_hash sha256 -show_entries packet=pts,size,data_hash -of csv=p=0 $f.webm | awk -F, '{ for (i = 1; i <= NF; i++) if ($i ~ /^SHA256:/) h = substr($i, 8); printf "\t%s:%s:%s", $1 + 7, $2, h }'; echo; } >> ../expected-sound.tsv
done

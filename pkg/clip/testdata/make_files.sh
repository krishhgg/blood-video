#!/bin/bash
# Makes the clips in files/ with ffmpeg, and expected.tsv with ffprobe. Run in this folder. The committed files are from ffmpeg 6.1.1 on Linux arm64.
# Every line of expected.tsv: file, width, height, ticks per second, then for each shown picture "start:place:size:key", in the order of showing.
# A picture that ffprobe marks as discarded lies before the edit and has a negative start.
set -euo pipefail
cd "$(dirname "$0")/files"; rm -f ./*.mp4 ./*.webm; T=$(mktemp -d); trap 'rm -r "$T"' EXIT
ff() { ffmpeg -v error -y "$@"; }
make() { local out=$1 rate=$2; shift 2; ff -f lavfi -i "testsrc=s=64x36:r=$rate:d=2" -frames:v 24 -c:v libx264 -crf 30 -g 10 -bf 2 -pix_fmt yuv420p "$@" -fflags +bitexact -flags:v +bitexact "$out"; }
make plain.mp4 30
make first.mp4 24 -movflags +faststart
make ntsc.mp4 30000/1001
make tagged.mp4 25 -color_range tv -colorspace bt709 -color_trc bt709 -color_primaries bt709
make matrix.mp4 25 -x264-params fullrange=on:colormatrix=bt470bg
make shape.mp4 25 -vf setsar=4/3
make baseline.mp4 25 -profile:v baseline
make varying.mp4 30 -vf "settb=1/60,setpts='N*3+mod(N\,3)*mod(N\,2)'" -fps_mode passthrough -enc_time_base 1/60 -video_track_timescale 90000
ff -f lavfi -i "sine=d=1" -i plain.mp4 -map 1:v -map 0:a -c:v copy -c:a aac -fflags +bitexact sound.mp4
ff -itsoffset 0.5 -i plain.mp4 -c copy -fflags +bitexact late.mp4
ff -ss 0.5 -i plain.mp4 -c copy -fflags +bitexact cut.mp4
for a in 90 180 270; do ff -display_rotation $a -i plain.mp4 -c copy -fflags +bitexact turned-$a.mp4; done
# What is refused by name.
ff -i plain.mp4 -c copy -movflags frag_keyframe+empty_moov -fflags +bitexact fragments.mp4
ff -i plain.mp4 -c copy -tag:v avc3 -fflags +bitexact avc3.mp4
ff -i plain.mp4 -c:v libx265 -x265-params log-level=error -fflags +bitexact h265.mp4
ff -i plain.mp4 -c:v libvpx-vp9 -fflags +bitexact vp9.webm
ff -i plain.mp4 -c:v libvpx-vp9 -fflags +bitexact vp9.mp4
ff -i plain.mp4 -c:v libx264 -pix_fmt yuv420p10le -fflags +bitexact ten-bits.mp4
ff -i plain.mp4 -c:v libx264 -pix_fmt yuv444p -fflags +bitexact full-colour.mp4
ff -i plain.mp4 -vf scale=64:64 -c:v libx264 -flags +ilme+ildct -x264-params interlaced=1 -fflags +bitexact interlaced.mp4
ff -f lavfi -i "sine=d=0.2" -c:a aac -fflags +bitexact only-sound.mp4
: > ../expected.tsv
for f in plain first ntsc tagged matrix shape baseline varying sound late turned-90 turned-180 turned-270; do
  { printf '%s.mp4\t' $f; ffprobe -v error -select_streams v -show_entries stream=width,height,time_base -of csv=p=0 $f.mp4 | sed 's/,1\//\t/; s/,$//; s/,/\t/g' | tr -d '\n'
    ffprobe -v error -select_streams v -show_entries packet=pts,size,pos,flags -of csv=p=0 $f.mp4 | sort -t, -n -k1 | awk -F, '{ printf "\t%s:%s:%s:%s", $1, $3, $2, ($4 ~ /K/) }'; echo; } >> ../expected.tsv
done

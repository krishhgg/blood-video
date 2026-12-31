# VP9 video on Linux

`pkg/codecs` makes VP9 with libvpx on Linux. A Mac makes H.264 with its own encoder and needs none of this. `Vp9Encoder` has the functions of an encoder from [media.md](contracts/media.md), and [webm.md](webm.md) describes the file.

## The library

libvpx is part of the finished program, so users install nothing. Its source is not in the repository. `bash pkg/codecs/build.sh` downloads the official release, checks its SHA-256 and the licence texts, and builds it. The result is kept in `~/.cache/blood-video` for all copies of the repository on the machine. It is checked again each time a copy takes it, and copies that start at the same time wait for one build.

Only `pkg/codecs` links the library. If it is missing, Blood refuses the tests of that package and of `pkg/encode_frames`. The error names the command above. Everything else builds and passes its tests.

Whoever passes on a program with libvpx in it has to pass on its texts too. They are in [THIRD-PARTY-NOTICES.md](../pkg/codecs/THIRD-PARTY-NOTICES.md).

## Settings

| Setting | Value | Can be changed |
|---|---|---|
| Quality | 12, from 0 (best) to 63. Every picture gets the bits that this needs | yes |
| Speed | 4 of "good quality", from 0 to 5 | yes |
| Key pictures | at least every 150 pictures | yes |
| Threads | 4, at least 2 | yes |
| Pictures it looks ahead | 24. The packet of a picture comes that much later | no |
| Format | profile 0: 8 bits, chroma at half size. BT.709, limited range | no |

The size must be even, and the pictures must be opaque. The rate is a fraction such as 30000/1001. It can be below 1 picture a second. Neither of its numbers can be above 1,000,000,000, because libvpx 1.17.0 does not open with more. We measured that limit, its documents do not name it for a rate.

**The same pictures give the same bytes** on one type of processor, with any number of threads from 2. One thread would give another video, so it is refused. **arm64 and x86-64 give slightly different files.** libvpx has its own code for each. libvpx's own program `vpxenc`, with the settings above and 5 threads, turned the same 150 pictures into 11,828 kB on arm64 and 11,953 kB on x86-64.

## Measurements

Three clips of 150 pictures, 1920x1080 at 30 fps, on a shared Linux arm64 machine with 16 cores. `tools/check-video` compares each video with its pictures. Its lines were chosen before VP9 was tried. The videos are from `encode_frames`. x264 is there to compare: `libx264`, CRF 18, preset "medium", 5 threads, in ffmpeg 6.1.1, and its input went through ffmpeg's colour conversion and not ours.

| Clip | Encoder | Size | Lowest SSIM (line 0.97) | Lowest detail SSIM (line 0.98) | Flat colours off by more than 4 | Wrong order |
|---|---|---|---|---|---|---|
| Title card | VP9 | 1,237 kB | 0.9957 | 0.9937 | 0 pictures | **6 pictures** |
| | x264 | 712 kB | 0.9958 | 0.9905 | 0 | **6** |
| Moving picture | VP9 | 99 kB | 0.9981 | 0.9979 | 0 | 0 |
| | x264 | 176 kB | 0.9980 | 0.9972 | 0 | 0 |
| Jumping squares | VP9 | 11,681 kB | 0.9766 | 0.9963 | **9, by up to 17** | 0 |
| | x264 | 6,296 kB | 0.9968 | **0.9792** in 1 | **4, by up to 6** | 0 |

The SSIM of the squares is lower than that of x264 because of the colour conversion and not because of VP9. The same settings give 0.9986 if ffmpeg converts the colours. Our conversion follows [media.md](contracts/media.md).

**Two lines are missed:**

- **Flat colours in the jumping squares.** 9 of 150 pictures have a flat pixel that is off by more than 4 of 255. In the worst one, picture 125, it is 17. x264 misses the line too, in 4 pictures.
- **Order in the title card.** 6 pictures are closer to the frame before or after than to their own. The pictures that follow each other there hardly differ, and the encoder does not spend bits on that. x264 misses the same line. We do not call this passed.

| Picture | Pixels that differ from the closer neighbour | by more than 2 of 219 steps | Largest difference | Squared error to the neighbour, divided by that to the right frame |
|---|---|---|---|---|
| 23 | 12 | 12 | 3 | 0.20 |
| 129 | 6,247 | 421 | 12 | 0.98 |
| 131 | 5,661 | 361 | 12 | 0.84 |
| 133 | 4,987 | 321 | 12 | 0.89 |
| 134 | 4,573 | 302 | 12 | 0.91 |
| 135 | 4,312 | 282 | 12 | 0.80 |

A picture has 2,073,600 pixels. For picture 23 the closer frame is the one after it, for the others the one before. x264 fails in pictures 23, 131, 133, 134, 135 and 136, with 0.010, 0.998, 0.995, 0.973, 0.780 and 0.879 in the last column.

**Speed.** Each clip was encoded three times, from a file of raw pictures to the finished file, with 4 threads. Other work kept the machine busy (load 23 to 26 on 16 cores), so the time that passed varies a lot and the processor time does not.

| Clip | Time for 150 pictures | Pictures in a second | Processor time for a picture |
|---|---|---|---|
| Title card | 7.3 to 10.9 s | 14 to 21 | 134 to 136 ms |
| Moving picture | 4.7 to 7.1 s | 21 to 32 | 60 to 61 ms |
| Jumping squares | 8.6 to 17.8 s | 8 to 17 | 124 to 127 ms |

x264 took 52, 35 and 69 ms of processor time for a picture. The program needed at most 312 MiB of memory. It does not grow with the length of the video: at 640x360 it was 68.1 MiB for 150 pictures and 68.9 MiB for 3000.

## Checking complete videos

`pkg/encode_frames` is the shortest complete use: raw pictures on standard input, a WebM file out. It has no sound yet.

```sh
bash pkg/codecs/build.sh
blood build bvideo.encode_frames.main --release -o encode_frames
python3 pkg/encode_frames/check.py ./encode_frames
```

The check makes 150 moving pictures with squares of flat colour. ffmpeg decodes the video. Size, colour tags, times, SSIM and flat colours must be right in every picture. Then it makes six wrong videos and has to refuse each: a black picture, one twice, all one late, one moved by 2 pixels, red and blue swapped, and one missing.

The good videos have 30, 30000/1001 and half a picture in a second. At 1280x720, the size that CI uses, they pass. The one with half a picture in a second has a lowest SSIM of 0.9938 and flat colours within 3 of 255.

**At 640x360 the check fails.** The flat colours are off by up to 5 there, and the line is 4: in 1 picture at 30 pictures in a second, and in 8 at half a picture in a second. VP9 causes that. The same pictures, stored without loss, are within 2.

We have not tried any player yet.

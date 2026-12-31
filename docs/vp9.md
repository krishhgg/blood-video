# VP9 video on Linux

`pkg/codecs` makes VP9 with libvpx on Linux. A Mac makes H.264 with its own encoder and needs none of this. `Vp9Encoder` has the functions of an encoder from [media.md](contracts/media.md), and [webm.md](webm.md) describes the file.

## The library

libvpx is part of the finished program, so users install nothing. Its source is not in the repository. `bash pkg/codecs/build.sh` downloads the official release, checks its SHA-256 and the licence texts, and builds it. The result is kept in `~/.cache/blood-video` for all copies of the repository on the machine. It is checked again each time a copy takes it, and copies that start at the same time wait for one build.

Only `pkg/codecs` links the library. If it is missing, Blood refuses the tests of that package and of `pkg/encode_frames`. The error names the command above. Everything else builds and passes its tests.

libopus, for [the sound](opus.md), comes in the same way.

Whoever passes on a program with these libraries in it has to pass on its texts too. They are in [THIRD-PARTY-NOTICES.md](../pkg/codecs/THIRD-PARTY-NOTICES.md).

## Settings

| Setting | Value | Can be changed |
|---|---|---|
| Quality | 12, from 0 (best) to 63. Every picture gets the bits that this needs | yes |
| Speed | 4 of "good quality", from 0 to 5 | yes |
| Key pictures | at least every 150 pictures | yes |
| Threads | 4, at least 2 | yes |
| Pictures it looks ahead | 24. The packet of a picture comes that much later | no |
| Format | profile 0: 8 bits, chroma at half size. BT.709, limited range | no |

The size must be even and at most 8192x8192, and the rate from 1 to 1,000,000,000 pictures in a second. The pictures must be opaque.

**The same pictures give the same bytes** on one type of processor, with any number of threads from 2. One thread would give another video, so it is refused. **arm64 and x86-64 give slightly different files.** libvpx has its own code for each. libvpx's own program `vpxenc`, with the settings above and 5 threads, turned the same 150 pictures into 11,828 kB on arm64 and 11,953 kB on x86-64.

## Measurements

Three clips of 150 pictures, 1920x1080 at 30 fps, on a shared Linux arm64 machine with 16 cores. `tools/check-video` compares each video with its pictures. Its lines were chosen before VP9 was tried. The videos are from `encode_frames`. x264 is there to compare: `libx264`, CRF 18, preset "medium", 5 threads, in ffmpeg 6.1.1, and its input went through ffmpeg's colour conversion and not ours.

| Clip | Encoder | Size | Lowest SSIM (line 0.97) | Lowest detail SSIM (line 0.98) | Flat colours off by more than 4 | Wrong order |
|---|---|---|---|---|---|---|
| Title card | VP9 | 1,237 kB | 0.9968 | 0.9937 | 0 pictures | **6 pictures** |
| | x264 | 712 kB | 0.9946 | 0.9905 | 0 | **6** |
| Moving picture | VP9 | 99 kB | 0.9982 | 0.9979 | 0 | 0 |
| | x264 | 176 kB | 0.9980 | 0.9972 | 0 | 0 |
| Jumping squares | VP9 | 11,681 kB | 0.9955 | 0.9963 | **9, by up to 17** | 0 |
| | x264 | 6,296 kB | 0.9757 | **0.9792** in 1 | **4, by up to 6** | 0 |

**The place of the colour.** 4:2:0 video keeps one colour sample for two by two pixels, on the left column of the two. The check compares with ffmpeg's conversion, told to use that place, as [chroma-filter.md](decisions/chroma-filter.md) explains. The x264 videos got their input from ffmpeg's default, which puts the colour half a pixel beside it. That is why the squares of x264 score lower than ours.

A hard edge between two colours shows it. This is how far the edge lies from its place in the decoded colour, at an even and an odd position. `check.py` measures it for our video each time:

| Conversion | Across | Down |
|---|---|---|
| Ours, after VP9 | 0.00 px | 0.00 px |
| ffmpeg's default | 0.50 px | at most 0.03 px |
| ffmpeg, told "left" | at most 0.05 px | at most 0.03 px |

**Two lines are missed:**

- **Flat colours in the jumping squares.** 9 of 150 pictures have a flat pixel that is off by more than 4 of 255. In the worst one, picture 125, it is 17. x264 misses the line too, in 4 pictures. These are spots of 2 to 28 pixels inside a square, 17 to 72 pixels from the nearest other colour. A lower quality number does not remove them, so it stays at 12:

  | Quality | Pictures that miss | Largest error | Size |
  |---|---|---|---|
  | 12 | 9 | 17 | 11,681 kB |
  | 11 | 3 | 6 | 12,032 kB |
  | 10 | 4 | 9 | 12,430 kB |
  | 8 | 6 | 24 | 13,471 kB |
  | 6 | 5 | 16 | 15,711 kB |
  | 4 | 3 | 10 | 16,548 kB |

  Other settings do not remove them either. We tried them with libvpx's own program `vpxenc`, 4 threads and ffmpeg's colour conversion. Its video misses more often than ours, so compare only within this table:

  | Change | Pictures that miss | Largest error | Size |
  |---|---|---|---|
  | none | 14 | 11 | 11,828 kB |
  | speed 2 | 9 | 8 | 10,912 kB |
  | speed 1 | 13 | 17 | 10,201 kB |
  | adaptive quantisation 1 (variance) | 9 | 18 | 12,060 kB |
  | adaptive quantisation 2 (complexity) | 14 | 16 | 11,979 kB |
  | adaptive quantisation 3 (cyclic refresh) | 14 | 22 | 11,952 kB |
  | sharpness 7 | 10 | 11 | 12,106 kB |

  Tuning for screens, no hidden pictures, no blending of pictures into hidden ones, and no temporal model gave a file of the same size and the same misses.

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

## Reading a clip

`Vp9Reader` decodes the packets of a clip into I420 pictures. No render uses it yet.

Before libvpx gets a packet, `pkg/vp9` reads the first bits of every frame in it, by the VP9 bitstream specification. It needs no library, so it works on a Mac too. All errors are a `MediaError`:

| What the clip has | Error |
|---|---|
| A side of more than 8192 pixels, or a size whose pictures need more than 900,000,000 bytes, see below | `Unsupported` |
| Profile 1, 2 or 3: more than 8 bits, or chroma that is not at half size | `Unsupported` |
| A frame of another size than the clip, also a hidden one | `Unsupported` |
| A frame that asks to be shown in another size than it has | `Unsupported` |
| A packet that shows no picture, or more than one. Hidden frames beside one shown picture are fine | `Unsupported` |
| A key frame with other colours than the first one | `Unsupported` |
| A first packet that does not start with a key frame | `Invalid` |
| No pixels, an empty packet, a header that is cut off or wrong, or a list of frames that does not fit its packet | `Invalid` |
| More bytes after the end of a frame, if libvpx would read them as another frame | `Invalid` |
| libvpx cannot decode a frame, calls it damaged, or gives another picture than the header promised | `Failed` |

**Bytes after the end of a frame.** The specification allows zeros there, as many as an encoder likes, and they pass. libvpx takes other bytes for a next frame, which would have a size that nobody checked. Two things stop that:

- The memory for the pictures is ours, and a frame gets one buffer. If libvpx asks for a second one, the clip is refused. A shown picture must also lie in the buffer of its own frame.
- libvpx is built with `--size-limit=8192x8192`.

libvpx does not see a few stray bytes that follow at once. It then gives the right picture, which a test compares.

**Memory.** libvpx may hold up to 16 pictures: 8 for later frames and 8 that it works on. Each may take up to 1.5 bytes for a pixel, with 128 pixels more on each side length for the border that libvpx wants. So the pictures of a clip need at most 16 x 1.5 x (width + 128) x (height + 128) bytes. That is 59 MB at 1920x1080 and 895 MB at 8192x4352, the largest size of the VP9 levels. The sum is compared with the limit before libvpx is opened. A clip of a usual encoder keeps far fewer pictures.

**The encoder has the same limit** of 8192 pixels for a side, because it is the same library. `Vp9Encoder.open` refuses a larger video by name, before the first picture. A Mac does not use it.

After an error the reader takes no more packets. The tests compare all pictures of three small clips with those of ffmpeg's own VP9 decoder, with 1, 2 and 5 threads. They are equal in every byte.

## Checking complete videos

`pkg/encode_frames` is the shortest complete use: raw pictures on standard input, a sound file if there is one, and a WebM file out. [opus.md](opus.md) describes the sound.

```sh
bash pkg/codecs/build.sh
blood build bvideo.encode_frames.main --release -o encode_frames
python3 pkg/encode_frames/check.py ./encode_frames
```

The check makes 150 moving pictures with squares of flat colour. ffmpeg decodes the video. Size, colour tags, times, SSIM and flat colours must be right in every picture. [Sound](opus.md#checking-the-sound) is checked too. Then it makes seven wrong videos and has to refuse each: a black picture, one twice, all one late, one moved by 2 pixels, red and blue swapped, one missing, and sound that is 40 ms late.

We have not tried any player yet.

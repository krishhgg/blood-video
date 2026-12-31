# Reading clips

`pkg/clip` reads what a video file says about itself, and where its pictures are. It decodes nothing. The layout uses it to choose the picture and to know the size of a clip. `pkg/clip_store` [decodes them](#decoded-pictures) for the render command, so far VP9 on Linux. [The contract](contracts/video.md) says which picture a frame shows.

```blood
let info = bvideo.clip.read_mp4(bytes)?
```

A file can have several GB, and its index a few MB. So a caller can also read only the index:

1. `check_start` with the first 16 bytes.
2. `top_box` with the 16 bytes at each box, from the start of the file, until the box `moov`.
3. `read_index` with the content of `moov`. The pictures may come before it or after it.

`check_name` looks at the name of a file that is MP4 inside.

For WebM with VP9, `read_webm(bytes)` gives the same. Such a file has its times and places between the pictures, so there is no part that a caller could read alone. `WebmReader` therefore goes through the file in steps:

```blood
let r = bvideo.clip.WebmReader.open(file_size)
while r.wants() is .Some((at, size)) { r.take(read(at, size))? }
let info = (move r).finish()?
```

Each step is at most 47 bytes, apart from the two headers `Info` and `Tracks`. The pictures themselves are skipped.

## What it gives

| Part | From |
|---|---|
| Visible size, before the turn | the sequence parameter set in `avcC`. If the track says another size, the file is refused. |
| Shape of a pixel | `pasp` and the VUI of the stream. If only one is there, it counts. |
| Turn by a quarter, a half or three quarters | the matrix in `tkhd` |
| Colours | `colr` and the VUI. Each value is "named" or not. If the two contradict each other, the answer says so and gives no values. |
| Place, size and key flag of each coded picture | `stsz`, `stsc`, `stco` or `co64`, `stss` |
| Start of each picture, in the order of showing | `stts`, `ctts` and the edit list |
| Length of the picture and of the first sound track | the last picture and its step, `mdhd`, the edit list |

**Times.** 0 is the start of the edit. One empty edit before it moves the pictures later. A picture that starts before the edit stays in the list with a time below 0, because it can still be the one that is seen at 0. If the edit names an end, `edit_end` has it. Which of these an element follows is not decided here.

**WebM.** What is different there:

| Part | From |
|---|---|
| Codec | `V_VP9`. The size in the track must be that of every key picture |
| Shape of a pixel | `DisplayWidth` and `DisplayHeight`, compared with the pixels |
| Colours | `Colour` in the track and the first key picture, each as it is, because the elements do not follow the same one. A VP9 stream always says its range, and "unknown" is a possible matrix |
| Key pictures | the picture itself. A file that calls another one a key picture is damaged |
| Start of each picture | the time of the cluster and of the block, from the start of the file. There are no edits |
| Length of the last picture | `BlockDuration`, else `DefaultDuration`, else as long as the one before. This order is our choice |
| Length of the sound | the length of the whole file, because no track has its own. Without one, the start of the last sound packet |

**Even rate.** `rate` says whether all pictures come in equal steps. A file can only say whole ticks, so 33, 33 and 34 ms count as even: every picture must start less than one tick beside its place on an even line from the first start to the last. If the steps differ and a tick is longer than a millisecond, or if there is only one picture, the answer is "unknown".

**Sources.** RFC 8794 and RFC 9559 for WebM, and the VP9 bitstream specification for the first bits of its pictures. For MP4, ISO/IEC 14496-12 for the boxes, 14496-15 for `avc1` and `avcC`, ITU-T H.264 sections 7.3 and 9.1 and annex E for the parameter set, ITU-T H.273 for the colour numbers. Two habits of real writers are in none of them and are general knowledge, source unknown: a list of boxes may end with four zeros, and `ctts` of version 0 may hold negative numbers.

**A whole film** with six clips was compared once with a recording of the original on x64: `OffthreadVideo` and `Video`, trimmed, faster, slower, starting later, and with `cover`, beside text and an image. 60 frames of 1280x720: the lowest SSIM of a frame is 0.99998 and of a text 0.99926, flat areas are equal, and 1, 4 and 8 workers give the same pictures. As a rough guide for memory: this film took between 190 and 374 MB, on 4 cores of a shared arm64 machine.

**Colours of an element.** `Info.look(element)` says which matrix and range `Video`, `OffthreadVideo` or `Html5Video` reads for this file. [The table](contracts/video.md#colours) is recorded, and everything that it does not have is refused. So are 719 lines in a file that names no matrix, and a clip that is turned by a quarter if its two sides would give different matrices.

## What is refused

`Unsupported` names what the file has, and says how to fix it.

- **Containers:** fragmented MP4, AVI, Ogg, FLV, MPEG program streams, bare streams, old QuickTime files without `ftyp`
- **Wrong names:** an MP4 file whose name ends in `.webm`, `.mkv`, `.gif` or like another kind of video. A browser would show it, but the file is not what it says. A name without an ending is fine.
- **Codecs, each by its name:** H.265, VP8, VP9 in MP4, AV1, MPEG-4 Visual, ProRes, Motion JPEG, Dolby Vision, encrypted tracks, `avc3`. For all others the message has the four letters. In WebM and Matroska everything but VP9, also H.264. For codecs that we do not know, the message has the name in the file.
- **H.264 that is** interlaced, not 8 bit, not 4:2:0, cut at the left or the top, or with several sequence parameter sets
- **Edit lists** with more than one part besides an empty first one, or with another speed
- **More than one picture track**, several descriptions of a track, pictures in another file
- **A picture that is** mirrored, scaled or turned by less than a quarter in `tkhd`, or cut by `clap`
- **Colour profiles** in `colr`
- **VP9 that is** not profile 0, transparent, for two eyes, cut, turned or for a view all around by its container, or packed or encrypted
- **WebM files with** several picture tracks, several pictures in a block, ticks that are no whole part of a second, a picture before time zero, or one picture without any word about its length

`Damaged` names the part. A file that is cut off is always damaged, even if some pictures are whole.

## Limits

1,000,000 pictures, 256 MiB for the index, and 139,264 blocks of 16 by 16 for a picture, which is the largest frame of any level in table A-1 of H.264. A WebM file may have 20 million elements, 64 sound tracks, and 1 MiB for each of its two headers. Each count is compared with the size of its box before memory is taken. There is no recursion.

## Tests

`testdata/make_files.sh` makes small clips with ffmpeg from test patterns, so they are our own work and under the licence of this repository. It also writes what ffprobe says about each picture. The test compares place, size, key flag, time and order of all of them. Other tests change single numbers, cut a file after each of its bytes, and put five values into every byte of three indexes.

`damage_tests.blood` damages eight of the clips at random, from a seed: sizes, counts and offsets that are 0, 1, the largest or one beside the right one, boxes inside each other or with the name of another, and cut files. Every file must end in an error by name or in an index that fits the file, in less than a second, and the process may not take more than 256 MiB. A stop of the program fails the test. `webm_tests.blood` does the same with WebM files, which `testdata/make_webm.sh` makes. There ffprobe names the SHA-256 of each picture's bytes instead of its place. More seeds:

```bash
blood test pkg/clip -k "damaged at random" --seeds 1000
```

## Decoded pictures

`pkg/clip_store` decodes VP9 clips on Linux and keeps the pictures for all workers of a render. A coded picture needs those before it, and the workers take turns with the frames. With a decoder each, every worker would decode the whole clip.

- **What a picture looks like depends only on the file.** The order of the questions, the number of workers and the limits change how often something is decoded, and nothing else. Tests compare the PNG files with 1, 4 and 8 workers, also with a store that can keep nothing.
- **Memory:** up to 512 MiB of pictures, 1.5 bytes for each pixel, and at most 1024 of them. That is about 170 pictures of 1920x1080. The memory stays taken until the project is closed. Those that were not used for the longest time go first. A worker that needs one of them again gets it, only later.
- **Decoders:** up to 4 at a time, together with at most 900,000,000 bytes for their own pictures. One clip can be open at several places, for example if two elements show different parts of it.
- **Each picture is decoded in the check,** before the first frame is drawn. A damaged one stops the render with BV5012, its time in the file and the number of frames that need it. The pictures up to the next key picture fail with it, in whatever order they are asked for, and are one report together. None is replaced by the one before.
- **The file must stay the same.** Its SHA-256 is compared when it is first opened, and its length and time each time after that.
- **H.264** cannot be decoded yet, and VP9 only on Linux. Such a clip is BV3020 where a frame shows it.
- **Who decodes** is known only to `source.blood`. The store asks a source for the next picture of a clip.

To use a clip with H.264, H.265, AV1 or VP8, convert it, and use the new name in the project:

```bash
ffmpeg -i clip.mp4 -c:v libvpx-vp9 -crf 20 -b:v 0 -pix_fmt yuv420p clip.webm
```

For an interlaced clip add `-vf yadif`. If the file names colours that we do not know, the error has a longer command.

The pictures lose a little by this. A lower number after `-crf` loses less and makes a larger file. The sound of a clip is not in the film yet, whatever its format.

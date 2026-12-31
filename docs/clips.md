# Reading clips

`pkg/clip` reads what a video file says about itself, and where its pictures are. It decodes nothing, and nothing in the render command uses it yet. [The contract](contracts/video.md) says which picture a frame shows.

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

Each step is at most 47 bytes, apart from the two headers `Info` and `Tracks`. The pictures and the sound are skipped.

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
| Colours | `Colour` in the track and the first key picture. A VP9 stream always says its range, and "unknown" is a possible matrix. BT.601 has two numbers, 5 and 6. If the stream names BT.601 and the track names none, the answer is 6 |
| Key pictures | the picture itself. A file that calls another one a key picture is damaged |
| Start of each picture | the time of the cluster and of the block, from the start of the file. There are no edits |
| Length of the last picture | `BlockDuration`, else `DefaultDuration`, else as long as the one before. This order is our choice |
| Length of the sound | the length of the whole file, because no track has its own. Without one, the start of the last sound packet |

No element takes colours from a WebM file yet: those of VP9 clips were not recorded. So no render shows such a clip.

**Sound of a WebM file.** `packets` has the first sound track, still coded. Nothing decodes it yet.

| Part | From |
|---|---|
| Header of the sound | `CodecPrivate`, which RFC 7845, section 5.1, describes. It is given as it is and not checked |
| Place, size and time of each packet | its block. The time counts from the start of the file, in ticks |
| How much earlier a packet is heard than its time says | `CodecDelay`, in nanoseconds |
| How much of the end of the last packet is not heard | `DiscardPadding`, in nanoseconds |

If we cannot read the sound, `packets` is `Refused` with the reason, and the pictures are still there: a muted clip needs no sound. That is so for every codec but Opus, for packed or encrypted sound, another speed of the track, several packets in a block, a cut that is not at the end of the last packet, times that go back, and more than 4 million packets. The sound of an MP4 file is always refused for now.

**Even rate.** `rate` says whether all pictures come in equal steps. A file can only say whole ticks, so 33, 33 and 34 ms count as even: every picture must start less than one tick beside its place on an even line from the first start to the last. If the steps differ and a tick is longer than a millisecond, or if there is only one picture, the answer is "unknown".

**Sources.** RFC 8794 and RFC 9559 for WebM, and the VP9 bitstream specification for the first bits of its pictures. For MP4, ISO/IEC 14496-12 for the boxes, 14496-15 for `avc1` and `avcC`, ITU-T H.264 sections 7.3 and 9.1 and annex E for the parameter set, ITU-T H.273 for the colour numbers. Two habits of real writers are in none of them and are general knowledge, source unknown: a list of boxes may end with four zeros, and `ctts` of version 0 may hold negative numbers.

## What is refused

`Unsupported` names what the file has, and says how to fix it.

- **Containers:** fragmented MP4, Matroska with another codec than VP9, AVI, Ogg, FLV, MPEG program streams, bare streams, old QuickTime files without `ftyp`
- **Wrong names:** an MP4 file whose name ends in `.webm`, `.mkv`, `.gif` or like another kind of video. A browser would show it, but the file is not what it says. A name without an ending is fine.
- **Codecs, each by its name:** H.265, VP8, VP9 in MP4, AV1, MPEG-4 Visual, ProRes, Motion JPEG, Dolby Vision, encrypted tracks, `avc3`. For all others the message has the four letters.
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

`damage_tests.blood` damages eight of the clips at random, from a seed: sizes, counts and offsets that are 0, 1, the largest or one beside the right one, boxes inside each other or with the name of another, and cut files. Every file must end in an error by name or in an index that fits the file, in less than a second, and the process may not take more than 256 MiB. A stop of the program fails the test. `webm_tests.blood` does the same with WebM files, which `testdata/make_webm.sh` makes. There ffprobe names the SHA-256 of the bytes of each picture and each sound packet instead of its place. More seeds:

```bash
blood test pkg/clip -k "damaged at random" --seeds 1000
```

# Reading clips

`pkg/clip` reads what a video file says about itself, and where its pictures are. It decodes nothing. The layout uses it to choose the picture and to know the size of a clip. The render command still stops at every clip (BV3020), because there is no decoder yet. [The contract](contracts/video.md) says which picture a frame shows.

```blood
let info = bvideo.clip.read_mp4(bytes)?
```

A file can have several GB, and its index a few MB. So a caller can also read only the index:

1. `check_start` with the first 16 bytes.
2. `top_box` with the 16 bytes at each box, from the start of the file, until the box `moov`.
3. `read_index` with the content of `moov`. The pictures may come before it or after it.

`check_name` looks at the name of a file that is MP4 inside.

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

**Even rate.** `rate` says whether all pictures come in equal steps. A file can only say whole ticks, so 33, 33 and 34 ms count as even: every picture must start less than one tick beside its place on an even line from the first start to the last. If the steps differ and a tick is longer than a millisecond, or if there is only one picture, the answer is "unknown".

**Sources.** ISO/IEC 14496-12 for the boxes, 14496-15 for `avc1` and `avcC`, ITU-T H.264 sections 7.3 and 9.1 and annex E for the parameter set, ITU-T H.273 for the colour numbers. Two habits of real writers are in none of them and are general knowledge, source unknown: a list of boxes may end with four zeros, and `ctts` of version 0 may hold negative numbers.

**Colours of an element.** `Info.look(element)` says which matrix and range `Video`, `OffthreadVideo` or `Html5Video` reads for this file. [The table](contracts/video.md#colours) is recorded, and everything that it does not have is refused. So are 719 lines in a file that names no matrix, and a clip that is turned by a quarter if its two sides would give different matrices.

## What is refused

`Unsupported` names what the file has, and says how to fix it.

- **Containers:** fragmented MP4, WebM, Matroska, AVI, Ogg, FLV, MPEG program streams, bare streams, old QuickTime files without `ftyp`
- **Wrong names:** an MP4 file whose name ends in `.webm`, `.mkv`, `.gif` or like another kind of video. A browser would show it, but the file is not what it says. A name without an ending is fine.
- **Codecs, each by its name:** H.265, VP8, VP9 in MP4, AV1, MPEG-4 Visual, ProRes, Motion JPEG, Dolby Vision, encrypted tracks, `avc3`. For all others the message has the four letters.
- **H.264 that is** interlaced, not 8 bit, not 4:2:0, cut at the left or the top, or with several sequence parameter sets
- **Edit lists** with more than one part besides an empty first one, or with another speed
- **More than one picture track**, several descriptions of a track, pictures in another file
- **A picture that is** mirrored, scaled or turned by less than a quarter in `tkhd`, or cut by `clap`
- **Colour profiles** in `colr`

`Damaged` names the part. A file that is cut off is always damaged, even if some pictures are whole.

## Limits

1,000,000 pictures, 256 MiB for the index, and 139,264 blocks of 16 by 16 for a picture, which is the largest frame of any level in table A-1 of H.264. Each count is compared with the size of its box before memory is taken. There is no recursion.

## Tests

`testdata/make_files.sh` makes small clips with ffmpeg from test patterns, so they are our own work and under the licence of this repository. It also writes what ffprobe says about each picture. The test compares place, size, key flag, time and order of all of them. Other tests change single numbers, cut a file after each of its bytes, and put five values into every byte of three indexes.

`damage_tests.blood` damages eight of the clips at random, from a seed: sizes, counts and offsets that are 0, 1, the largest or one beside the right one, boxes inside each other or with the name of another, and cut files. Every file must end in an error by name or in an index that fits the file, in less than a second, and the process may not take more than 256 MiB. A stop of the program fails the test. More seeds:

```bash
blood test pkg/clip -k "damaged at random" --seeds 1000
```

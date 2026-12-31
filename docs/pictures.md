# Reading pictures

`pkg/picture` turns PNG and JPEG files into pixels.

```blood
let info = bvideo.picture.image_info(bytes)?     // width, height, opaque
let picture = bvideo.picture.decode(bytes)?      // the same, and RGBA multiplied by alpha
```

`image_info` reads only the start of the file, up to the pixels. Width and height are those after the rotation that the file asks for. A file that passes can still be damaged further on, and then `decode` fails.

The [`image`](https://github.com/anomalyco/blood) package of the Blood toolchain unpacks the pixels. It leaves out rotation, colour profiles and animation, and rounds CMYK in another way than Chromium, so `pkg/picture` handles or refuses these.

## The same pixels as Chromium

Everything here is measured with Chrome Headless Shell 161.0.8219.4 from its output. `pkg/picture/testdata/make_files.py` writes 130 small files, and `capture_files.mjs` records how Chrome shows each on a black and on a white page. We show 110 of them, and every channel of every pixel is the same: the largest and the mean difference are 0. The other 20 are refused.

The hashes were recorded on Linux arm64. On Linux x86-64, the reference for this project, all 130 files gave the same ones.

| JPEG | Largest difference | Mean |
|---|---|---|
| 4:4:4, 4:2:2, 4:2:0, 4:4:0 and 4:1:1, in even and odd sizes | 0 | 0 |
| Progressive, restart markers, low quality, 1 by 1 pixel | 0 | 0 |
| Greyscale, RGB | 0 | 0 |
| The eight EXIF rotations | 0 | 0 |

| PNG | Largest difference | Mean |
|---|---|---|
| Grey, RGB and palette in all bit depths, with and without alpha or a transparent colour | 0 | 0 |
| Interlaced, 16 bits per channel | 0 | 0 |
| The eight EXIF rotations | 0 | 0 |
| Extra chunks that are damaged or there twice, as far as they are shown | 0 | 0 |

The zeros for the EXIF rotations hold at a picture's own size. We rotate a picture and then scale it, and Chromium's result differs a little from that. In pictures of our own, scaled to between a tenth and one and a half times their size on Linux x86-64, sharp edges were up to 42 steps off, and up to 38 without a rotation. Photo-like pictures were at most 5 steps off. The worst block of 32 by 32 pixels had an SSIM of 0.978.

These rules come from the measurement:

- **Rotation.** The first EXIF segment of a JPEG decides, and in a PNG the first `eXIf` chunk before the pixels. An orientation that is damaged or unknown counts as upright.
- **Alpha.** Colours are multiplied by alpha and rounded to the nearest step.
- **Palettes.** A pixel that names a colour after the end of the palette has the last colour, with its alpha.
- **Colours of a PNG.** The first of these that is there decides: `cICP`, `iCCP`, `sRGB`, and last `gAMA` with `cHRM`. `cHRM` alone changes nothing, and neither does `gAMA` alone from 45000 to 45500. Whatever comes after the pixels is ignored.
- **Damaged extra chunks of a PNG.** An `eXIf`, `iCCP`, `cICP`, `gAMA`, `cHRM`, `sRGB` or `acTL` chunk with a wrong checksum counts as absent. So does a `cICP`, `gAMA`, `cHRM` or `sRGB` chunk of a wrong length, and an `sRGB` chunk with a value above 3. Of several good ones of a kind the first counts.

## What is refused

`Unsupported` names the feature and says how to fix the file. Nothing is drawn approximately.

| File | What to do |
|---|---|
| Colours other than sRGB, in an ICC profile, `cICP` or `gAMA` | Convert the picture to sRGB in an image editor |
| CMYK and YCCK JPEG | Convert the picture to sRGB in an image editor |
| Animated PNG | Save one frame as an ordinary PNG |
| GIF, WebP and everything else | Save it as PNG or JPEG |

**CMYK.** Chromium cuts off the fraction when it multiplies a colour by black, and `image` rounds to the nearest step. In our test file with varied black, 2,058 of 2,451 pixels were one step off.

**Colour profiles.** An ICC profile counts as sRGB, and the pixels are used as they are, if both hold:

- It describes colours with three curves and three colours only. A profile with an `A2B`, `D2B` or `cicp` tag is refused, and so is one with more than 100 tags.
- Each of the 16.7 million colours comes out of the profile within half a step of 255 in each channel. Numbers that are not finite are refused.

Chromium is more tolerant and shows some more profiles unchanged. We refuse those.

| Tried profiles | |
|---|---|
| Little CMS 2, as Pillow writes it | Shown |
| HP "sRGB IEC61966-2.1", 3,144 bytes, two versions | Shown |
| Ghostscript `srgb.icc` and `default_rgb.icc` | Shown |
| Compact-ICC sRGB: v2 magic and micro, and v4 | Shown |
| Elle Stone's sRGB with the sRGB curve, V2 and V4 | Shown |
| Little CMS 1 from 2004, in OCRmyPDF: up to 1.37 steps off, unchanged in Chromium | Refused |
| Compact-ICC sRGB v2 nano, whose curve has 20 points: up to 0.69 steps off | Refused |
| Elle Stone's sRGB with a power of 2.2, Adobe RGB, Display P3 | Refused |

`Damaged` means that the file is cut off, has a wrong checksum in a part that the pixels need, has two palettes, or contradicts itself. A profile that cannot be unpacked, has no name or is shorter than it says is damaged too, and so is one in a JPEG whose parts are not all there exactly once. A profile that says it is shorter than it is does not count as damaged. Chromium either reads such a profile or goes on without it. We show the picture if the profile is sRGB, and refuse it otherwise. The pixels are right in both cases. Browsers show some of these files, or a part of them. We do not.

## Limits

A picture has at most 67,108,864 pixels, which is 8192 by 8192. A PNG also has at most 256 MiB of unpacked data. That allows 8192 by 8191 with alpha, and about half with 16 bits per channel. The rows and passes of interlaced files are counted exactly. Beyond that the error is `TooLarge`. The size is checked before memory is taken for the pixels. A PNG whose packed data cannot hold the size it promises is refused at that point too. A colour profile may unpack to 4 MiB, and a JPEG may have 64 scans.

The limits do not count everything that is in memory at once. A picture that EXIF rotates is copied, so for a moment there are two pictures of up to 268 MB each. The file itself comes on top.

These are the slowest and largest files that we made, not a proven maximum. Time is for `decode`, the slowest of three runs with a release build on Linux arm64. Memory is the largest of the whole program, with the file in it. The machine had 16 cores and a load of 24 to 30.

| File | File size | Time | Most memory |
|---|---|---|---|
| PNG, RGBA, 8192 by 8191 | 268 MB | 0.5 s | 539 MB |
| The same, rotated | 268 MB | 1.0 s | 807 MB |
| PNG, RGBA, interlaced, 8192 by 8180, rotated | 187 MB | 1.5 s | 725 MB |
| PNG, RGBA with 16 bits, interlaced, 8192 by 4090, rotated | 249 MB | 0.8 s | 652 MB |
| PNG, RGB with a transparent colour, 8192 by 8192, rotated | 94 MB | 1.7 s | 632 MB |
| JPEG, 4:1:1, 8192 by 8192 | 12 MB | 3.1 s | 383 MB |
| The same, rotated | 12 MB | 2.1 s | 585 MB |
| JPEG, 4:4:4 noise, 8192 by 8192, rotated | 125 MB | 1.4 s | 665 MB |
| The same, progressive | 111 MB | 3.1 s | 650 MB |
| JPEG, 64 scans, 8192 by 8192 | 9 MB | 0.7 s | 480 MB |
| The same, rotated | 9 MB | 2.2 s | 548 MB |

## A picture as a background

`background-size: cover` is not drawn like an `<img>` with `object-fit: cover`. The `<img>` goes to whole pixels before it is cut. A background keeps its place and size, cut to 1/64 px and counted from the inner edge of the border on whole pixels. In a picture with hard edges the two differ by up to 180 steps of 255.

Chromium cuts out what the box shows first, and then makes that smaller. So the scene sends a DrawImage with a `from`, and not a TileImage, which makes the whole picture smaller.

| Rule | Where it comes from |
| --- | --- |
| `cover`, and where `background-position` counts from | [CSS Backgrounds 3](https://drafts.csswg.org/css-backgrounds-3/#the-background-size) |
| Size and place are cut to 1/64 px | Our recordings: 26 of 30 boxes on whole pixels fitted a canvas with these numbers, and pictures of plain ramps agreed |
| Only the part that shows is made smaller | Our recordings: with the whole picture 168 of 240 cells were right, with the part 198 |
| If all four edges of that part are within 1/64 px of whole pixels of the picture, it goes to those | Our recordings: of the limits 0.004 to 0.1 px this one was right most often, for 383 of 402 cells instead of 377. That browsers do something like this was a vague idea from before, source unknown |
| The colour behind an opaque picture is left out | Our recordings: in 19 boxes, scaled and moved ones among them, a red colour behind the picture changed no byte, neither that of the box itself nor that of a box around it. Behind a file that can store alpha, with 255 everywhere, it changed 327 to 1,639 bytes in the 15 boxes with edges between two pixels, by up to 64 steps |

### How close it is

One set of 1,980 boxes was recorded with Chromium 161 on Linux x86-64 and judged once. A box counts as right if no pixel differs by more than 2 steps of 255. The line for it was set before the recording. It had two parts:

1. Of the boxes with square corners, an opaque picture and no scale, 90 of 100 are right, and 85 of 100 of each kind.
2. No box of any kind differs by more than 24 steps, in a row or column where the last digit does not decide, or has an SSIM below 0.985.

It was the third line. The first one asked for 95 of 100 of each kind, and was given up when the open sets missed it, with 377 of 402. The second one asked for the shares of part 1 for all kinds, also round and translucent ones, and the open sets missed that too, with 805 of 960.

**The set missed part 2.** Four boxes with round corners were wrong by up to 62 steps, with an SSIM down to 0.765. For a round box with nothing but a picture, we had taken from the open sets that Chromium draws the whole picture and cuts it off. Afterwards we compared 220 such boxes in Chromium with the same ones without round corners. In 206 it cuts out the part that shows, as in a square box, and in 14 it does not. We do not know when. So a picture in a box with round corners is refused.

| Kind | Right in the set | Right in the open sets, arm64 |
| --- | --- | --- |
| Square corners, opaque picture, together | 673 of 720, 93.5% | 383 of 402 |
| nothing else | 116 of 122 | 65 of 68 |
| `padding` | 107 of 119 | 61 of 64 |
| `border` | 106 of 108 | 59 of 59 |
| `background-position` | 105 of 113 | 59 of 62 |
| `no-repeat` | 97 of 103 | 56 of 59 |
| between two pixels | 101 of 113, 89%, the lowest | 60 of 64 |
| a colour behind it | 41 of 42 | 23 of 26 |
| Translucent picture in one of these | 205 of 260 | 128 of 158 |
| Under a scale | 123 of 140 | 71 of 80 |
| All four edges within 1/64 px of whole pixels | 94 of 100 | 54 of 60 |
| The same within 1/32 px, but not 1/64 | 94 of 100 | 55 of 60 |
| Three edges within 1/64 px, one farther away | 93 of 100 | 57 of 60 |
| Refused: round, nothing but a picture | 73 of 140 | 49 of 80 |
| Refused: round with a border | 119 of 140 | 68 of 80 |
| Refused: round with a colour | 95 of 140 | 47 of 80 |
| Refused: inside of a round box that cuts it off | 99 of 140 | 59 of 80 |

In the kinds that are drawn, every wrong pixel lies in a row or column whose place in the picture is within 1/1000 of a border between two weights of the filter. There the last digit of a 32-bit number decides, as for an `<img>`. The largest difference is 16 steps, and the lowest SSIM 0.994.

In 95 of the 1,420 boxes every row or every column lies on such a border, because a step is 1.5 or 4 pixels of the picture, for example. The place says nothing there: a picture that is moved by 1/16 px can stay within 24 steps and an SSIM of 0.985. Four of the 138 wrong boxes are of this kind.

A cell that counts as right may still differ by 1 or 2 steps. In the 1,282 right cells of that set, 1,212 are the same as Chromium's in every pixel. In the other 70, 5,379 of 14 million pixels are off by 1 step and 2 pixels by 2 steps.

**A second set** of 1,680 boxes was recorded on Linux x86-64 with a new seed, after round boxes were refused, and judged once. The line was the same and was committed before. In this set half of the boxes with a colour behind the picture have a clear or a partly transparent one. It holds:

| Kind | Right in the second set |
| --- | --- |
| Square corners, opaque picture, together | 658 of 710, 92.7% |
| nothing else | 108 of 113 |
| `padding` | 98 of 108 |
| `border` | 110 of 116 |
| `background-position` | 105 of 113 |
| `no-repeat` | 115 of 120 |
| between two pixels | 101 of 117, 86%, the lowest |
| a colour behind it | 21 of 23 |
| a clear or partly transparent colour behind it, not counted in the first row | 24 of 26 |
| Translucent picture in one of these | 190 of 244 |
| Under a scale | 129 of 140 |
| Refused: all with round corners | 560 of 560 |

Again no wrong pixel lies outside of the rows and columns where the last digit decides.

`pkg/scene/testdata/record_backgrounds.mjs` records the boxes, and `background_tests.blood` compares some of both sets, with the four that missed.

## Opaque pictures and the background behind them

`opaque` says that the file has no way to store alpha: no alpha channel, no `tRNS`. The pixels do not count. An RGBA file whose alpha is 255 everywhere is not opaque, and neither is a palette whose `tRNS` is 255 for every colour. Chrome treats both like that, so the start of the file is enough and nothing has to be decoded.

It matters because Chrome does not paint a background that an opaque picture covers. Painting it would show a fringe at round corners. Layout leaves such a background out of the [display list](contracts/display-list.md), and drawing paints every command it gets.

The rules below hold if the pictures had been loaded before the page was painted. Else it can change from one run to the next whether Chrome paints the background: two runs on Linux arm64 differed in 24 of 85 small pages. Each rule comes from one example, drawn with and without the background, but for the first line about `object-fit` and `object-position`: that held in all 97 small pages with round corners where it can be seen, on Linux x86-64.

| | Background left out | Background painted |
|---|---|---|
| `img` with a background of its own | `object-fit: fill` or `cover` with `object-position` as every image starts with it, `50% 50%`, and with no border or an opaque solid one | Padding; every other `object-position`, even without a gap; `contain`, `none` or `scale-down`, even without a gap; a translucent or dashed border; a box shadow |
| Box around an `img` | The box has `overflow: hidden`, and one picture covers its padding box | The box does not clip; the picture is smaller, or has a transform or an opacity of its own; two pictures cover the box only together |

For the `img` itself, round corners, a transform and an opacity change nothing. Neither do an opaque border or an opacity on the box around it.

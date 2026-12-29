# Reading pictures

`pkg/picture` turns PNG and JPEG files into pixels.

```blood
let info = bvideo.picture.image_info(bytes)?     // width, height, opaque
let picture = bvideo.picture.decode(bytes)?      // the same, and RGBA multiplied by alpha
```

`image_info` reads only the start of the file, up to the pixels. Width and height are those after the rotation that the file asks for. A file that passes can still be damaged further on, and then `decode` fails.

The [`image`](https://github.com/anomalyco/blood) package of the Blood toolchain unpacks the pixels. It leaves out rotation, colour profiles and animation, so `pkg/picture` handles or refuses these.

## The same pixels as Chromium

Everything here is measured with Chrome Headless Shell 161.0.8219.4 from its output. The hashes were recorded on Linux arm64, and a run on Linux x86-64, the reference for this project, gave the same ones. `pkg/picture/testdata/make_files.py` writes 101 small files, and `capture_files.mjs` records how Chrome shows each on a black and on a white page. We show 91 of them, and every channel of every pixel is the same: the largest and the mean difference are 0. The other 10 are refused.

| JPEG | Largest difference | Mean |
|---|---|---|
| 4:4:4, 4:2:2, 4:2:0, 4:4:0 and 4:1:1, in even and odd sizes | 0 | 0 |
| Progressive, restart markers, low quality, 1 by 1 pixel | 0 | 0 |
| Greyscale, RGB, CMYK | 0 | 0 |
| The eight EXIF rotations | 0 | 0 |

| PNG | Largest difference | Mean |
|---|---|---|
| Grey, RGB and palette in all bit depths, with and without alpha or a transparent colour | 0 | 0 |
| Interlaced, 16 bits per channel | 0 | 0 |
| The eight EXIF rotations | 0 | 0 |

These rules come from the measurement:

- **Rotation.** The first EXIF segment of a JPEG decides, and in a PNG the `eXIf` chunk before the pixels. An orientation that is damaged or unknown counts as upright.
- **Alpha.** Colours are multiplied by alpha and rounded to the nearest step.
- **Palettes.** A pixel that names a colour after the end of the palette has the last colour, with its alpha.
- **Colours of a PNG.** The first of these that is there decides: `cICP`, `iCCP`, `sRGB`, and last `gAMA` with `cHRM`. `cHRM` alone changes nothing, and neither does `gAMA` alone from 45000 to 45500. Whatever comes after the pixels is ignored.

## What is refused

`Unsupported` names the feature and says how to fix the file. Nothing is drawn approximately.

| File | What to do |
|---|---|
| Colours other than sRGB, in an ICC profile, `cICP` or `gAMA` | Convert the picture to sRGB in an image editor |
| Animated PNG | Save one frame as an ordinary PNG |
| GIF, WebP and everything else | Save it as PNG or JPEG |

An ICC profile counts as sRGB if its three colours differ by at most 0.001 and its curves by at most half a step of 255. The pixels are then used as they are. Chrome does the same with both ways to write an sRGB profile that we tested, one with a formula and one with tables of 1,024 numbers. A profile in grey or CMYK is refused.

`Damaged` means that the file is cut off, has a wrong checksum, or contradicts itself. Browsers show a part of some of these files. We do not.

## Limits

A picture has at most 67,108,864 pixels, which is 8192 by 8192. A PNG also has at most 256 MiB of unpacked data. That allows 8192 by 8191 with alpha, and about half with 16 bits per channel. Beyond that the error is `TooLarge`. The size is checked before memory is taken for the pixels. A PNG whose packed data cannot hold the size it promises is refused at that point too. A colour profile may unpack to 4 MiB, and a JPEG may have 64 scans.

Files made to be slow, at the largest size, with a release build on Linux arm64. The machine had 16 cores and a load of 40 to 70, so the times are rough:

| File | Time | Most memory |
|---|---|---|
| PNG, RGBA, 8192 by 8191 | 0.5 s | 265 MB |
| PNG, RGBA with 16 bits, interlaced, 8192 by 4095 | 0.5 s | 396 MB |
| JPEG, baseline, 8192 by 8192 | 0.2 s | 266 MB |
| JPEG, progressive with 64 scans, 8192 by 8192 | 0.6 s | 470 MB |

## Opaque pictures and the background behind them

`opaque` says that the file has no way to store alpha: no alpha channel, no `tRNS`. The pixels do not count. An RGBA file whose alpha is 255 everywhere is not opaque, and neither is a palette whose `tRNS` is 255 for every colour. Chrome treats both like that, so the start of the file is enough and nothing has to be decoded.

It matters because Chrome does not paint a background that an opaque picture covers. Painting it would show a fringe at round corners. Layout leaves such a background out of the [display list](contracts/display-list.md), and drawing paints every command it gets.

The rules below hold if the pictures had been loaded before the page was painted. Each comes from one example, drawn with and without the background.

| | Background left out | Background painted |
|---|---|---|
| `img` with a background of its own | `object-fit: fill` or `cover`, with no border or an opaque solid one | Padding; a gap from `object-position`; `contain` or `none`, even without a gap; a translucent or dashed border; a box shadow |
| Box around an `img` | The box has `overflow: hidden`, and one picture covers its padding box | The box does not clip; the picture is smaller, or has a transform or an opacity of its own; two pictures cover the box only together |

For the `img` itself, round corners, a transform and an opacity change nothing. Neither do an opaque border or an opacity on the box around it.

# Drawing on the CPU

`pkg/draw` turns a [display list](contracts/display-list.md) into RGBA pixels.

```blood
let drawer = bvideo.draw.Drawer.new(32_000_000)      // bytes of glyphs to keep
drawer.add_font(sha256, 0, move font)                // for each font in the list's resources
let frame = provide { std.tasks.PoolTasks } { drawer.draw(list, move buffer)? }
```

Keep one `Drawer` for a video, so that repeated glyphs are drawn once. The cache never changes a pixel, whatever its size and the order of the frames. It always keeps the last mask, also with a limit of 0. A list that names a font that was not added fails with `Missing`.

`frame` is the `CpuFrame` of [media.md](contracts/media.md): 8 bits per channel, multiplied by alpha, without padding. The pixels are drawn in place in `buffer`, so handing them to an encoder needs no copy. Its alpha is marked `Opaque` when every pixel is.

## What it draws

Solid fills, linear gradients, rounded rectangles, rings, transforms, clips and glyphs. Opacity layers, shadows and images are not there yet. A list that uses them fails with `Unsupported`, which names the feature and the command, and nothing is drawn.

A transform whose determinant is 0 flattens everything to a line. Nothing is drawn under it, and a clip under it hides everything. This also holds for the transforms inside it, and for transforms that flatten only together, because their numbers become too small for an `f64`. A transform that is almost flat can still colour a few pixels, because heights are rounded to 1/4 px.

## Limits

- **Clips.** All clips that are open at the same point may take 16 MiB for each worker (`MAX_CLIP_BYTES`). A clip takes 32 bytes for each column of the picture, so 136 can be open one inside the other at 3840 columns, and 273 at 1920. More fail with `TooManyClips`. Clips that are closed again do not count.
- **Glyphs.** The visible parts of all glyphs of a picture may take 128 MiB (`MAX_INK_BYTES`), one byte for each pixel. Equal glyphs share theirs. A page of text at 3840 by 2160 takes at most 8 MB, however many letters it has, unless their boxes overlap. More fails with `TooMuchText`.
- **Corners.** A round corner costs what is visible of it. The parts of a huge corner that are outside the picture become straight lines there.
- **Stops.** The time for a pixel of a gradient grows with the logarithm of the number of stops.

## The same bytes everywhere

- Transforms and outlines use only `+ - * /`, square roots and rounding down on `f64`. IEEE 754 fixes their results. Blood does not fuse a multiplication with an addition, and a test checks that.
- Coverage and blending use whole numbers.
- The picture is drawn in bands of 32 rows, in parallel. A row depends only on the list, so the number of threads and the band height change nothing.

Tests pin the SHA-256 of three pictures, and CI runs them on Linux x86-64, Linux arm64 and macOS arm64.

## Drawing like Chromium

Measured with Chrome Headless Shell 161.0.8219.4, scale factor 1, from its output. No renderer's code was read. The captures ran on Linux arm64. The 48 boxes, the turned glyphs and all rounded borders but one are the same on Linux x86-64, the reference for this project. `pkg/draw/testdata/capture_outlines.mjs` records 48 boxes and 80 sheared corners, and `outline_tests.blood` compares the covered width of every row.

- **Coverage** is the area of the outline in each pixel, in 1/256 and rounded down. A whole pixel is 255.
- **Upright boxes** without round corners have their corners rounded to 1/256 px, halves up.
- **Every other outline** has the height of its points rounded to 1/4 px, halves up. A rounded box that is moved by 0.4 px therefore moves by 0.5 px vertically.
- **One colour** is blended with whole numbers. Alpha becomes a byte `A`, and each channel the byte `S = round(c * A / 255)`, where `c` is the CSS colour. With the coverage `k`, the source is `S * (k + 1) >> 8` and `A * (k + 1) >> 8`. What is there counts `there * (256 - alpha) >> 8`. This rounds down, and the loss adds up in a stack of layers. The rule was found by trying formulas against captures, not from source.
- **Gradients** are blended to the nearest step.
- **A round corner** becomes quadratic curves: one up to a radius of 4.12 px, and twice as many each time the radius is four times larger. An ellipse counts as a circle whose radius is the root mean square of its two radii. Under a transform the length of the sum of its two half axes counts, seen from the corner. A shear can make them almost cancel out, and then a long, flat corner is only one curve. Chromium does the same: `outlines.tsv` has 80 sheared corners, and this rule fits them better than five others that we tried.
- **A curve** becomes 2 straight pieces if it bends less than 3.75 px, and twice as many each time the bend is four times larger. The bend is `|P0 - 2 P1 + P2|`, taken as the longer of x and y plus half of the shorter. A curve that turns up or down is cut there first.
- **The colour of a gradient** is that at the centre of the pixel. It is interpolated between colours that are multiplied by alpha.

`capture_blend.mjs` records 40 stacks of 1 to 25 layers, with opacities from 5% to 80%, and 600 boxes with random colours whose ends lie inside a pixel. All of them are equal to Chromium, byte for byte. It also draws 288 small shapes. Their edge pixels differ by 1.8 to 2.0 steps of 255 in the mean if the corners are square, and by 2.8 to 3.8 if they are round.

The mean error of a row's covered width over the 48 boxes is below 0.041 px, and 0 for upright boxes. Over the 80 sheared corners it is 0.043 px. The worst single box is a flat ellipse of 60 by 20 px radius, with 0.27 px.

### Known differences

- **Dither.** Chromium adds a pattern of 1 step of 255 to gradients. We do not, so gradients differ by up to 2 steps.
- **Tiles.** Chromium draws in tiles, and cuts an outline at each border and rounds the height again there. A long edge that is almost level then moves. We measured the upper edge of 48 boxes turned by 0.1 to 2 degrees. Inside one tile it differs by at most 0.03 px. For boxes of 600 px, which cross a border, it is up to 0.19 px near the border and 0.01 px at the end. For one of them, turned by 0.1 degrees, Chromium loses most of a row of pixels after the border. A sheared corner of 800 px differs by up to 18 px of width in one row, which is less than 1/5 px of height. With tiles that are large enough for it, Chromium draws its first two rows 601 and 730 px wide, and we draw 600 and 729 px. This depends on the browser's tiles and not on the page, so we do not copy it.
- **Curves of small corners.** Single pixels at round corners differ by up to 85 steps of 255. Most of their straight pieces are the same, but Chromium ends some of them in another place.
- **More curves for radii of 66 to 110 px.** The captures do not show clearly where Chromium changes from 4 to 8 curves. The two choices differ by less than 0.05 px in the mean row.

### Compared pages

SSIM is the mean of the worst channel. "Flat" is the largest difference where the 5 by 5 pixels around have one colour in both pictures. The pass lines are 0.985 and 2.

| Page | SSIM | Flat | Largest difference |
| --- | --- | --- | --- |
| rounded-corners | 0.99992 | 0 | 44 |
| gradients | 0.99734 | 0 | 2 |
| transforms | 0.99998 | 0 | 12 |
| transform-nested | 0.99984 | 0 | 43 |
| transform-text | 0.99975 | 0 | 63 |
| text-colours | 0.99937 | 0 | 61 |

Boxes around lines of text have to reach 0.95. The three lines of `transform-text` have 0.9995 (turned by 6 degrees), 0.9988 (scaled by 2) and 0.9989 (moved by 0.4 px). The ten colours of `text-colours` have 0.9985 to 0.9988.

Rounded borders, 58 boxes in `testdata/rings.png`: SSIM is 0.995 or better for each box of 128 by 128 px, and flat areas are equal. The lowest are borders of 1 px, where single pixels differ by up to 100. Chromium draws a border whose sides have one width with other curves than a fill, and we do not copy that.

The picture is from x86-64. On arm64 Chrome draws one box differently: the last one, turned by 0.2 rad with a translucent border of 4 px on an opaque background. There 23 pixels differ by 1 step of 255.

For 46 single glyphs under 24 transforms, the sum of all differences is at most 1.2% of the glyph's ink. The exception is a turn by 0.0005 away from upright, with 2.7%: there a difference of 1/64 px in an edge can move its height by 1/4 px.

The largest differences are single edge pixels. In `transform-nested` they are along edges that cross a tile border.

## For the code that writes display lists

A border on a rounded box is a `FillRing` between the border box and the padding box. Make the padding box with `RoundedRect.inside`. Report the border as unsupported if `RoundedRect.has_ring` says no. Chromium does not paint the background out to the edge of an opaque one, because it would show as a fringe at the corners:

- **Opaque border:** first the background, on the box made smaller by half of the border's width on each side, with radii smaller by the same amount. Then the ring.
- **Translucent border:** first the background on the whole border box, then the ring.
- **Square corners:** the background covers the whole border box, also under an opaque border.

The first rule also holds for a translucent background and for sides of different widths. Measured on 26 boxes with a background: SSIM is 0.9975 or better below an opaque border and 0.996 or better below a translucent one. Ending the background at the inner edge of the border leaves a seam (down to 0.977), and drawing it out to the outer edge leaves a fringe (down to 0.994).

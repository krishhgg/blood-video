# Drawing on the CPU

`pkg/draw` turns a [display list](contracts/display-list.md) into RGBA pixels.

```blood
let frame = provide { std.tasks.PoolTasks } { bvideo.draw.draw(list, move buffer)? }
```

`frame` is the `CpuFrame` of [media.md](contracts/media.md): 8 bits per channel, multiplied by alpha, without padding. The pixels are drawn in place in `buffer`, so handing them to an encoder needs no copy. Its alpha is marked `Opaque` when every pixel is.

## What it draws

Solid fills, linear gradients, rounded rectangles, transforms and clips. Rings, opacity layers, shadows, images and text are not there yet. A list that uses them fails with `Unsupported`, which names the feature and the command, and nothing is drawn.

A transform whose determinant is 0 flattens everything to a line. Nothing is drawn under it, and a clip under it hides everything. This also holds for the transforms inside it.

## Limits

- **Clips.** All clips that are open at the same point may take 16 MiB for each worker (`MAX_CLIP_BYTES`). A clip takes 32 bytes for each column of the picture, so 136 can be open one inside the other at 3840 columns, and 273 at 1920. More fail with `TooManyClips`. Clips that are closed again do not count.
- **Corners.** A round corner costs what is visible of it. The parts of a huge corner that are outside the picture become straight lines there.
- **Stops.** The time for a pixel of a gradient grows with the logarithm of the number of stops.

## The same bytes everywhere

- Transforms and outlines use only `+ - * /`, square roots and rounding down on `f64`. IEEE 754 fixes their results. Blood does not fuse a multiplication with an addition, and a test checks that.
- Coverage and blending use whole numbers.
- The picture is drawn in bands of 32 rows, in parallel. A row depends only on the list, so the number of threads and the band height change nothing.

Tests pin the SHA-256 of two pictures, and CI runs them on Linux x86-64, Linux arm64 and macOS arm64.

## Drawing like Chromium

Measured with Chrome Headless Shell 161.0.8219.4, scale factor 1, from its output. No renderer's code was read. `pkg/draw/testdata/capture_outlines.mjs` records 48 boxes, and `outline_tests.blood` compares the covered width of every row.

- **Coverage** is the exact area of the outline in each pixel.
- **Upright boxes** without round corners keep their exact place, also on fractions of a pixel.
- **Every other outline** has its points rounded to 1/64 px and then their height to 1/4 px, halves up. A rounded box that is moved by 0.4 px therefore moves by 0.5 px vertically.
- **A round corner** becomes quadratic curves: one up to a radius of 4.12 px, and twice as many each time the radius is four times larger. An ellipse counts as a circle whose radius is the root mean square of its two radii.
- **A curve** becomes 2 straight pieces if it bends less than 3.75 px, and twice as many each time the bend is four times larger. The bend is `|P0 - 2 P1 + P2|`, taken as the longer of x and y plus half of the shorter. A curve that turns up or down is cut there first.
- **Gradients** take the colour at the centre of the pixel and interpolate colours that are multiplied by alpha.

The mean error of a row's covered width over the 48 boxes is below 0.045 px. The worst single box is a flat ellipse of 60 by 20 px radius, with 0.27 px.

### Known differences

- **Dither.** Chromium adds a pattern of 1 step of 255 to gradients. We do not, so gradients differ by up to 2 steps.
- **Tiles.** Chromium draws in tiles, 256 px wide here. It cuts an outline at each border and rounds the height again there. A long edge that is almost level then moves: by up to 0.23 px at the end of a 600 px box turned by 0.5 degrees. This depends on the browser's tiles and not on the page, so we do not copy it.
- **Many transparent layers.** Chromium rounds down each time it blends a layer, we round to the nearest. With 10% layers the difference is at most 2 steps of 255 up to 10 layers, and 3 after 25. Ours is closer to the exact colour.
- **More curves for radii of 66 to 110 px.** The captures do not show clearly where Chromium changes from 4 to 8 curves. The two choices differ by less than 0.05 px in the mean row.

### Compared pages

SSIM is the mean of the worst channel. "Flat" is the largest difference where the 5 by 5 pixels around have one colour in both pictures. The pass lines are 0.985 and 2.

| Page | SSIM | Flat | Largest difference |
| --- | --- | --- | --- |
| rounded-corners | 0.99991 | 0 | 45 |
| gradients | 0.99734 | 0 | 2 |
| transforms | 0.99998 | 0 | 12 |
| transform-nested | 0.99950 | 0 | 51 |

The largest differences are single edge pixels. In `transform-nested` they are along edges that cross a tile border.

## For the code that writes display lists

An opaque border on a rounded box is the outer shape in the border's colour, then the inner shape in the background's colour. Do not draw the background below the border too: Chromium leaves it out, and it would show as a fringe at the corners.

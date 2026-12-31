# Drawing on the CPU

`pkg/draw` turns a [display list](contracts/display-list.md) into RGBA pixels.

```blood
let drawer = bvideo.draw.Drawer.new(32_000_000, 500_000_000)   // bytes of glyphs and of pictures to keep
drawer.add_font(sha256, 0, move font)                // for each font in the list's resources
drawer.add_picture(sha256, move picture)             // for each picture, as bvideo.picture.decode returns it
let frame = provide { std.tasks.PoolTasks } { drawer.draw(list, move buffer)? }
```

Keep one `Drawer` for a video, so that repeated glyphs are drawn once and pictures are made smaller once. What it keeps never changes a pixel, whatever the limits and the order of the frames. It always keeps the last mask, also with a limit of 0. The second limit counts the pictures and their smaller copies. The copies that were not used for the longest time go first, before the next frame. The pictures themselves stay, even if they are over the limit alone. A list that names a font or a picture that was not added fails with `Missing`. Pictures have to be multiplied by alpha: no colour may be above the alpha of its pixel. `bvideo.picture.decode` makes only such pictures, also from damaged files. `add_picture` does not check it, and one made by hand in another way gives wrong colours.

`frame` is the `CpuFrame` of [media.md](contracts/media.md): 8 bits per channel, multiplied by alpha, without padding. The pixels are drawn in place in `buffer`, so handing them to an encoder needs no copy. Its alpha is marked `Opaque` when every pixel is.

## What it draws

Every command of the display list: solid fills, linear and radial gradients, rounded rectangles, rings, box shadows, transforms, clips, glyphs, images, opacity layers, five blend modes, filled paths, and lines along paths with or without dashes. Boxes and paths can both have gradients. These parts are refused with `Unsupported`: a StrokePath that is at most 1 px wide on the surface under a transform that stretches (see [Thin lines](#thin-lines)), paths with `smooth: false`, a radial gradient whose focus is almost on its circle (see [Gradients of paths](#gradients-of-paths)), and a gradient in Oklab with some colours outside of sRGB (see [Gradients of boxes](#gradients-of-boxes-and-in-oklab)).

A transform whose determinant is 0 flattens everything to a line. Nothing is drawn under it, and a clip under it hides everything. This also holds for the transforms inside it, and for transforms that flatten only together, because their numbers become too small for an `f64`. A transform that is almost flat can still colour a few pixels, because heights are rounded to 1/4 px.

## Limits

- **Clips.** All clips that are open at the same point may take 16 MiB for each worker (`MAX_CLIP_BYTES`). A clip takes 32 bytes for each column of the picture, so 136 can be open one inside the other at 3840 columns, and 273 at 1920. More fail with `TooManyClips`. Clips that are closed again do not count.
- **Layers.** Layers that are open at the same point may take 16 MiB for each worker (`MAX_LAYER_BYTES`). A layer takes 128 bytes for each column of the picture, so 34 can be open one inside the other at 3840 columns, and 68 at 1920. More fail with `TooManyLayers`, before anything is drawn. A layer holds only the 32 rows that a worker is drawing, never the whole picture, and rows that its contents do not touch need none. Groups that need no layer do not count, except inside a group with an opacity of 0. An element that is only scaled is a group too.
- **Shadows.** The shadows of one list may take 128 MiB (`MAX_SHADOW_BYTES`), with the memory that is needed while they are made. A shadow needs one byte for each pixel of three pictures: the shape as far as the blur reads it, the result of the first pass, and what can be seen. A large box without round corners needs only one byte for each of its rows and columns. The title card's shadow, on 1920 by 1080, needs about 2.2 MB. Equal shadows count once, and one that cannot be seen needs none. More fail with `TooManyShadows`, before anything is drawn.
- **Filters.** The pictures of the groups with a blur or a drop shadow may take 512 MiB in one list (`MAX_FILTER_BYTES`), with the memory that is needed while they are made. A full one of 1920 by 1080 px takes 8 MB, and three times that for a moment. The pictures for `backdrop-filter`, and those of a [PushPicture](#elements-with-a-picture-of-their-own) that is turned or lies between two pixels, count too. For these a list may also draw at most 2,097,152 edges and letters again (`MAX_REPEATED`). At most 16 may be inside each other. More fails with `TooManyFilters`.
- **Glyphs.** The visible parts of all glyphs of a picture may take 128 MiB (`MAX_INK_BYTES`), one byte for each pixel. Equal glyphs share theirs. A page of text at 3840 by 2160 takes at most 8 MB, however many letters it has, unless their boxes overlap. More fails with `TooMuchText`.
- **Smaller copies.** The smaller copies of images that one list needs may take 256 MiB (`MAX_COPY_BYTES`). The same copy counts once, and an image that cannot be seen needs none. The small pictures of [repeated gradients](#repeated-gradients) count too, one for each command, with 4 bytes for each pixel. More fails with `TooManyCopies`. A copy is at most as large as one with half the sides of its image, so four images of 8192 by 8192 px fit. Odd sides are rounded up and a side of 1 px stays, so the copy of another image can be larger, up to twice as large.
- **Repeated gradients.** For each frame, the small pictures share the 256 MiB of the smaller copies, one for each command that can be seen, also if two are equal. That is 67,108,864 pixels in all. They are written where they stay, so making them needs no other memory. For each band, a worker keeps 24 bytes for each column of the surface while it draws one FillTiles, at most 768 KiB. Only a gradient with a hard edge is looked at before, to find pixels on that edge: one row or column of its picture if it goes straight to one side, else every pixel. That time grows with the logarithm of the number of edges.
- **Paths.** All points of a path, also control points, have to be within 1,048,576 px of the corner of the picture in x and in y (`MAX_REACH`), after the transform. Else the list fails with `TooFar`. The paths of a list may become 1,000,000 straight pieces (`MAX_PIECES`). Every piece counts, also a level one. More fail with `TooManyEdges`. The time for a path depends on the rows that its edges cross. So each edge also counts 16 for each row and 1 for each column that it touches in the picture, and the sum may be 134,217,728 (`MAX_WORK`). More fails with `TooManyRows`. [Speed of paths](#speed-of-paths) has the time for that much. An edge takes 40 bytes. All three limits are checked before anything is drawn. A line along a path counts with its outline: the tips of its miters have to be near enough too, if they are drawn, and the pieces of the outline count while it is made. The pieces of a dashed path count in the same way, also those outside the picture. A piece of a thin line takes 72 bytes, and counts 4 for each column if it is flat.
- **Images.** The part `from` has to lie in the image, else the list fails with `OutsidePicture`.
- **Corners.** A round corner costs what is visible of it. The parts of a huge corner that are outside the picture become straight lines there.
- **Stops.** The time for a pixel of a gradient grows with the logarithm of the number of stops.
- **Groups.** A clip is looked at once, when it opens, and a group takes the same time below any number of clips.

## The same bytes everywhere

- Transforms and outlines use only `+ - * /`, square roots and rounding down on `f64`. IEEE 754 fixes their results. Blood does not fuse a multiplication with an addition, and a test checks that.
- Coverage and blending use whole numbers.
- The picture is drawn in bands of 32 rows, in parallel. A row depends only on the list, so the number of threads and the band height change nothing.

Tests pin the SHA-256 of six pictures, and CI runs them on Linux x86-64, Linux arm64 and macOS arm64.

## Drawing like Chromium

Measured with Chrome Headless Shell 161.0.8219.4, scale factor 1, from its output. No renderer's code was read. The reference is Linux x86-64. The captures of images are from there. The others ran on Linux arm64 first, and the outlines, the turned glyphs, the shapes and all rounded borders but one are the same on x86-64. `pkg/draw/testdata/capture_outlines.mjs` records 48 boxes and 128 sheared corners, and `outline_tests.blood` compares the covered width of every row.

- **Coverage** is the area of the outline in each pixel, in 1/256 and rounded down. A whole pixel is 255.
- **Upright boxes** without round corners have their corners rounded to 1/256 px, halves up.
- **Clips that are boxes** are rounded in another way. If all four sides are on whole pixels after rounding to 1/4 px, they stay there. So a box moved by 0.1 px cuts nothing off. Else the sides keep their place, rounded down to 1/256 px, and the upper and lower ends go to 1/4 px. The coverage of a pixel goes to the nearest byte. The 72 captures with fills in such clips have the bytes of Chromium.
- **Half way between two quarters** the side of a clip goes right or down. Chromium rounds to `f32` after each step of nested transforms, and the display list does not have these steps. So `scale(1.3)` in `scale(1.25)` can have a side at 43.125 px in the page and at a little less than that here. Under more than one open transform, whatever their product looks like, a side that is less than such a middle by at most one step of an `f32` also goes to the next quarter. This is our own choice. See "The last digit of a clip" below for how often it is wrong.
- **Every other outline** has the height of its points rounded to 1/4 px, halves up. A rounded box that is moved by 0.4 px therefore moves by 0.5 px vertically.
- **One colour** is blended with whole numbers. Alpha becomes a byte `A`, and each channel the byte `S = round(c * A / 255)`, where `c` is the CSS colour. With the coverage `k`, the source is `S * (k + 1) >> 8` and `A * (k + 1) >> 8`. What is there counts `there * (256 - alpha) >> 8`. This rounds down, and the loss adds up in a stack of layers. The rule was found by trying formulas against captures, not from source.
- **Upright images**, also mirrored or turned by 180 degrees, are blended with one rounding, down: `(color * (k + 1) + there * (256 - floor(alpha * (k + 1) / 255))) >> 8`. A covered pixel has `k = 255`. This holds for `k > 0` only: with 0 the formula could still take one step from the pixel, so leave it as it is. [Scaling images](contracts/display-list.md#scaling-images) has the filter.
- **All other images** are first reduced to the covered part, `(color * k + 255) >> 8` and the same for alpha, and then blended to the nearest step: `color + round(there * (255 - alpha) / 255)`.
- **Gradients** are blended to the nearest step.
- **A round corner** becomes quadratic curves: one up to a radius of 4.12 px, and twice as many each time the radius is four times larger. An ellipse counts as a circle whose radius is the root mean square of its two radii. Under a transform the length of the sum of its two half axes counts, seen from the corner. A shear can make them almost cancel out, and then a long, flat corner is only one curve. Chromium does the same: `outlines.tsv` has 128 sheared corners, and with the first 80 this rule fits them better than five others that we tried.
- **A ring of one width** is a wide line for Chromium, and has other curves. This holds if it is wider than 1 px on the surface, and if each corner is square, or a circle with a radius of at least the width. A quarter of an edge is one curve up to a radius of 4.12 px, two up to 76.7 px and four up to about 1,120 px, for each of the two edges by itself. The radius is that on the surface, for the longer of the two axes of the transform. A quarter is cut at the middle of the conic that it is, so the second cuts are at 21.6 and 68.4 degrees, not at 22.5 and 67.5. In Chromium on Linux arm64 paths made of these curves have the same pixels as the line, for circles with a radius of up to 2,500 px. A ring wider than 1 px by up to 1/256 px still has the curves of a fill here, while Chromium takes the line from just above 1 px. Every other ring has the curves of a fill.
- **A shape that reaches out of the clips around it** is cut before its curves become straight pieces. It is cut at the box of whole pixels around those clips, or at the frame if there is none. Each curve is first cut where it turns up, down, left or right. After that, each part crosses every side of the box at most once. Then it is cut at the box, so every part has its own number of pieces. What lies left or right of the box goes along that side. The cut at a turn is also seen where the box does not cut anything there: the curve `M80 10 Q10 60 90 130` under a clip from y = 30 on turns right at y = 61. Without a cut there, 132 pixels differ from Chromium's picture by up to 43 steps, and with it none. Found from pairs of pictures in a local Chromium on Linux arm64, one with the clip and one with the path cut by hand. With a clip above or below, 80 of 80 are equal. With clips at the left and right 53 of 80 are, or 59 if the path cut by hand has the clip too. Then up to 32 steps are left in 29 pixels, and we do not know why. That a cut changes the curve, and where, was read from recordings.
- **A curve** becomes 2 straight pieces if it bends less than 3.75 px, 4 below 15.75 px, 8 below 63.75 px, and so on: twice as many from 1/4 px below each power of 4. The bend is `|P0 - 2 P1 + P2|`, taken as the longer of x and y plus half of the shorter. A curve that turns up or down is cut there first. The upper end goes to 1/4 px, and the whole curve moves with it. Then each point between the ends is rounded, from the upper end down. If it lies at least 2 px below the point before it, both not rounded, it goes to the nearest whole row, and moves sideways with the line that comes from the rounded point before it. Else its height goes to 1/4 px, halves up, and it does not move sideways. No point lies below the rounded lower end. The limits are for this measure of the bend: with the longer side alone, the length or the sum of both sides, the limit is not the same in all directions, on Linux arm64. The recording `pkg/font/testdata/curves.bin`, made on Linux x86-64, shows the rule for the points, see [fonts.md](fonts.md). It was found with two runs on Linux arm64 whose pictures are not in this repository. In one, curves were drawn four times, moved by 1/4 px. The other checked the rule with 64 random curves: the largest difference fell from 77 to 13 steps, and a limit of 1.9 or 2.1 px instead of 2 fits worse. The limits at 15.75 px fit 48 sheared corners on Linux x86-64 better than 15 or 16. For the larger ones we only have captures of [glyphs](fonts.md), because such a corner is larger than a tile.
- **The colour of a gradient** is that at the centre of the pixel. FillLinearGradient interpolates between colours that are multiplied by alpha.

`capture_blend.mjs` records 40 stacks of 1 to 25 layers, with opacities from 5% to 80%, and 600 boxes with random colours whose ends lie inside a pixel. All of them are equal to Chromium, byte for byte, on Linux arm64 and x86-64. So are white with each opacity from 0 to 1 in steps of 0.01, and on x86-64 also 40 stacks of 1 to 25 translucent images. It also draws 288 small shapes. Their edge pixels differ by 1.8 to 2.0 steps of 255 in the mean if the corners are square, and by 2.1 to 2.2 if they are round.

The mean error of a row's covered width over the 48 boxes is 0.015 px, and 0 for upright boxes without round corners. Over the 128 sheared corners it is 0.017 px. The worst single box is a flat ellipse of 90 by 12 px radius, with 0.084 px.

### Opacity

An opacity `o` between 0 and 1 becomes the byte `round(255 o)`. If that is 0, nothing is drawn. Else the weight is `w`, the byte plus 1. All of this was found by trying formulas against captures from Linux x86-64.

**One drawing alone** in its group gets the opacity directly, and there is no layer. This holds for a box, a ring, a gradient and an image. It does not hold for text, or if a transform, a clip or another group is inside. Everything else gets a layer.

What counts as a drawing or a group inside:

- **Not drawings that nobody can see:** clear ones except for text, and those that lie outside of the picture or of the box around a clip that is open there.
- **But a gradient counts, even if all of its stops are clear.** So does a ring without width. We draw these as if they could be seen, and Chromium does the same for the clear gradient. If a gradient has `start == end`, it counts as one colour, the last one, and then it does not count if that is clear.
- **Not a group with an opacity of 1, or one with nothing in it that counts.** What is inside a group with an opacity of 1 belongs to the group around it.
- **Not a group with an opacity below 0.0004.** From there up to 0.00196 its byte is 0 and nothing of it is drawn, but the group around it gets a layer.

- **One colour**: the alpha byte `A` becomes `round(A o)`. The division by 255 and the product are in `f32`: 0.7 and 0.9 give 161, and `f64` would give 160. Then it is blended as above.
- **A gradient**: its colours are multiplied by `o` before anything is rounded.
- **A whole image at its own size, or at that of its smaller copy, on whole pixels**, not mirrored, not a part of the image, and under transforms that only move: `(color * w + there * (256 - floor(alpha * w / 255))) >> 8`.
- **Other upright images**: first `color * w >> 8` and the same for alpha, then as above. If each pixel of the image, or of its smaller copy, still falls exactly on one of the frame, pixels that the image covers only partly are rounded once more: `C = color * (k + 1) >> 8`, the same for alpha, and then `C + (there * (256 - alpha) >> 8)`.
- **All other images**: first `(color * (w - 1) + 255) >> 8` and the same for alpha, then as above.

**A layer** is blended like a whole image at its own size. If a clip around it is not plain, it is blended like the other upright images, over its whole area. The same holds for such an image.

**Plain clips** are, first, those that are all boxes on whole pixels. Second, clips whose sides run straight down along all rows of the layer, and along one row more above and below. They may cut the layer off at a whole pixel, but no column of the layer may be covered partly. They may not cut off an image. So a round clip far away from the layer is plain, and one whose corners reach its rows is not.

**An element in a [pure scale](contracts/display-list.md#pure-scales)** is a group with an opacity of 1. The clips around it cover its layer, and only the clips inside of it count for what is in it. Nothing else about the rounding is different under a scale. If one drawing is alone in it, there is no layer. An image whose transforms scale it back to its own size counts as one that is only moved, if `a` and `d` are 1 as `f32`.

`capture_layers.mjs` records 433 drawings over noise, most of them in groups. 376 of them have the bytes of Chromium in every pixel. 26 others have texts, round corners, turned edges or gradients, which differ a little also without a group, and the opacity makes that smaller. The last 31 have images, and differ by 1 step in up to 18 pixels, except for the places between two weights below.

### Filters

[The contract](contracts/display-list.md#filters) has the formulas and the rounding. A filter that only changes colours is always a layer, also around one drawing, and it counts in the limit for [layers](#limits). The layer holds 32 rows at a time, like any other, because each pixel depends only on itself.

A blur and a drop shadow read other pixels too. So their contents become a picture before the bands are drawn, as far as something of it can be seen. That picture is made by all workers, and has the same bytes with any number of them.

`capture_filters.mjs` records 119 drawings over noise on Linux x86-64: each function alone and with others, around one thing or several, and with an opacity, a clip, a transform or another filter around it or in it. 89 of them are within 2 steps of 255 in every pixel. The other 30 have a text, a round corner, a turned edge, a gradient or a stretched image. These differ a little also without a filter, and a function that makes colours stronger makes that difference larger. The largest is 39 steps, at the edge of a letter, and the lowest SSIM is 0.9993.

400 random drawings (`node pkg/draw/testdata/capture_filters.mjs 4714`) were recorded twice, the second time with `brightness(1)` for each function (`CONTROL=1`). That changes nothing, so what differs there does not come from the filter. The rules and the bounds were written down before the recording:

- **Drawings that are within 2 steps of 255 without the filter** (250) stay within 2 steps, times the amounts above 1. 246 do. The other four are 3 steps off, where 2 were allowed, or 2.5 for one with `brightness(1.25)`. Three of them have a gradient, and one a round corner.
- **The SSIM is at least 0.99,** or that without the filter is lower too. This holds for all 400. The lowest is 0.9986.
- The largest difference is 64 steps with the filters, in a stretched image that they make much stronger, and 51 without, at letters.

`node pkg/draw/testdata/capture_filters.mjs blurs` records 100 more on Linux x86-64: `blur()` and `drop-shadow()` with several sizes, around fills, images and texts, at the edge of the picture, in clips, groups and scales, and in each other. 95 are within 2 steps in every pixel. A text is up to 48 steps off, two round clips 5 and 11 and a turned box 3, all at edges that differ also without a filter. One image with two shadows in a row is 3 steps off.

400 random drawings with blurs, drop shadows and colour functions (`BLUR=1`, seed 4713) were recorded in the same two ways as those above, and with the same bounds, also written down before. **They miss both bounds:**

- 276 are within 2 steps without the filters. With them, **40 are beyond the bound,** 37 of these with a drop shadow. 30 are 3 steps off and seven 4 or 5, in single pixels anywhere in the group. We found no rule that is better.
- **Three are 12, 14 and 34 steps off,** in single rows or columns of an image that is scaled inside of the group. A place in the image lies there exactly between two weights, as in [Known differences](#known-differences), and the last digit decides. 53 other drawings with a scaled image do not have this.
- The SSIM is at least 0.997, but for one with 0.9848. That one has no blur or shadow: `saturate()` three times makes differences between its colours up to 24 times stronger, and it is 7 steps off at most. Above 10 times there is a [warning](css.md#painting).

**Where these rules come from.** The formulas are those of [Filter Effects 1](https://www.w3.org/TR/filter-effects-1/#ShorthandEquivalents), also the three averages of a blur and their sizes. Read from recordings, each against other forms: that alpha is divided out of colours that are rounded already, that each function is limited to 0 to 1 and not rounded, that a filter always makes a layer, that a layer whose colours are changed is blended to the nearest step, how often a blur is rounded, and that the move of a shadow goes down to a whole px before the scale. The limits, and which blurs are refused, are our own choice.

### Masks

[The contract](contracts/display-list.md#masks) has the rule. The mask and its content are two layers that are open at the same time, also around one drawing, and both count in the limit for [layers](#limits). Each holds 32 rows at a time.

`node pkg/draw/testdata/capture_filters.mjs masks` records 106 drawings over noise on Linux x86-64: nine kinds of content under eight gradients, and masks with an opacity, a filter, a clip, a transform or another mask around them or in them. 85 are within 2 steps of 255 in every pixel. The other 21 have a text, a round corner, a turned edge or a gradient, which differ a little also without a mask. The largest difference is 11 steps, at a round corner, and the lowest SSIM is 0.9997.

400 random drawings (`MASKS=1`, seed 4716) were recorded twice, the second time with a clip and an opacity in place of the mask (`CONTROL=1`). The bounds were written down before the recording:

- **The SSIM is at least 0.99.** This holds. The lowest is 0.9994.
- **Drawings that are within 2 steps without the mask** (339) stay within 2 steps with it. **This bound is missed by 46.** 28 are 3 steps off, in at most a few pixels. 11 are up to 9 steps off, in single rows or columns of a scaled image, where a place lies exactly between two weights, as in [Known differences](#known-differences). The last seven are 4 to 6 steps off in up to 10 pixels. We found no rule that is better.

An earlier set (seed 4715) found a mistake: we cut the finished group at the border box, and Chromium cuts each drawing in it. That was up to 20 steps at an edge between two pixels where drawings overlap. So the set above is a new one.

**Where these rules come from.** That a mask multiplies by its alpha, that it covers the border box, and the order of filter, mask and opacity: [CSS Masking 1](https://www.w3.org/TR/css-masking-1/). Read from recordings, each against other forms: that the gradient counts with its dither, that the product is rounded to the nearest of 255, that the group is blended to the nearest step, and that each drawing is cut at the border box.

### Backdrops

[The contract](contracts/display-list.md#backdrops) has the rule. What lies behind an element is drawn a second time, only for the rows of its box. So a backdrop costs as much as all that was drawn before it in the same surface, once more for its rows. A list may repeat at most 2,097,152 edges and letters for its backdrops, and their pictures count in the 512 MiB for [filters](#limits). Above either limit the list is refused before anything is drawn.

`node pkg/draw/testdata/capture_filters.mjs backdrops` records 106 drawings over noise on Linux x86-64: twelve lists of functions with and without contents and an opacity, and backdrops at the edge of the page, in clips, groups, filters, masks and scales, between two pixels, and in each other. 92 are within 2 steps of 255 in every pixel. Ten of the other 14 have round corners, up to 21 steps off, and two have a text, up to 40, at edges that differ also without a backdrop. One in a filter and one in a mask are 3 steps off. The lowest SSIM is 0.9989.

400 random drawings (`BACKDROPS=1`, seed 4721) were recorded twice, the second time with a group for the opacity in place of the backdrop (`CONTROL=1`). The bounds were written down before the recording. 62 of the 400 have different scales in the two directions. They are off by up to 110 steps, so `pkg/draw` refuses such a scale now. 37 more have a scaled image that is alone, which gets a [warning](css.md#painting). They are off by up to 155 steps, and the lowest SSIM is 0.829. We decided both after we had seen the numbers. The other 301:

- **The SSIM is at least 0.99.** This holds for them. The lowest is 0.9971.
- **Drawings that are within 2 steps without the backdrop** (190) stay within 2 steps with it. **This bound is missed by 36.** 19 of them are 3 steps off, 13 are 4 to 10, and 4 are up to 17. Those that we looked at lie at edges, at letters and at half clear images. We found no rule that is better.

An earlier set (seed 4720, on Linux arm64) found mistakes in our rules, so the set above is a new one. Its first control had other drawings by mistake, and was recorded again.

**In boxes that lie between two pixels.** The drawings above have only one thing around the backdrop, so none has a box with `overflow: hidden` that is moved by a part of a pixel. `capture_filters.mjs cards` records 246 such cards on Linux x86-64: moved, smaller and larger ones, square and round, with a backdrop that fills the card, lies in it or sticks out, with and without a group. 126 are within 2 steps in every pixel, the largest difference is 48, and the lowest SSIM is 0.9972. The rules were changed while we looked at these cards on arm64. So we wrote down new bounds and recorded two random sets of 400 on Linux x86-64: an SSIM of at least 0.99, and at most 10 steps, or 40 with a text or a round corner, each only where the same card without the backdrop is within it. **Both sets miss them:**

| Set | Cards | SSIM below 0.99 | More steps | Largest | Lowest SSIM |
| --- | --- | --- | --- | --- | --- |
| Something reaches out of the card (`CARDS=1`, seed 4723) | 340 | 18 | 90 | 206 | 0.966 |
| The same, with a scaled image that is alone | 60 | 20 | 39 | 155 | 0.848 |
| Nothing reaches out (`CARDS=inside`, seed 4724) | 354 | 8 | 22 | 163 | 0.943 |
| The same, with a scaled image that is alone | 46 | 22 | 31 | 255 | 0.781 |

The drawing stays as it is, and the elements that miss get a [warning](css.md#painting). Our first choice for the third row was wrong: we took opaque boxes over the backdrop for the cause. A new set (seed 4726) showed that it is the scale. So the warning now asks for a scale and an edge between two pixels. Before the last set we wrote down that of the cards without a warning at most 1 in 100 may be below 0.99 and none below 0.95. **It holds that.** Cards with an image that is alone are left out here:

| Nothing reaches out, on Linux x86-64 | Not scaled: cards | SSIM below 0.99 | Over 40 steps | Lowest SSIM | Scaled: cards | SSIM below 0.99 | Over 40 steps | Lowest SSIM |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Seed 4724, seen before the choice | 195 | 0 | 3 | 0.995 | 159 | 8 | 15 | 0.943 |
| Seed 4726, seen before the choice | 185 | 0 | 0 | 0.996 | 187 | 16 | 21 | 0.917 |
| Seed 4727, new | 168 | 0 | 0 | 0.995 | 194 | 5 | 13 | 0.971 |

**Where these rules come from.** What ends a backdrop: the [Backdrop Root](https://drafts.csswg.org/filter-effects-2/#BackdropRoot) of Filter Effects 2, and each entry was tried in Chromium. All other rules were read from recordings, each against other forms: the whole pixels of the box, the mirror at its edges and its place under a scale, the opacity that counts twice, and the picture of the contents that is moved. That moving has 16 places between two pixels: we recorded the values at .2, .4, .6 and .8 first. That scaled images often have 16 such places is general knowledge, source unknown, and gave the idea. 29 more places then confirmed it, on Linux arm64 and x86-64.

### Patterns

[The contract](contracts/display-list.md#patterns) has the rule. One copy is drawn once, before the bands, and its picture is kept until the frame is done. So it counts in the 512 MiB for [filters](#limits), with three times its size while it is made, also for patterns in patterns. A side of more than 32,768 pixels fails with `TooLargePattern`, and so does the 17th of the patterns and filters that lie inside each other. A pattern that cannot be seen is not drawn.

**How large the picture is.** The sides of the tile are multiplied by the lengths of the columns of the matrix, and rounded up. We compared this with six other rules in 160 random tiles of 5 to 60 px on Linux x86-64: moved, scaled, skewed, turned, mirrored, and with the transform split over several elements. For each rule a script repeated a picture that Chromium itself had drawn of one tile. The limits were written down before: at most 1% of the pixels more than 2 steps of 255 off, and none more than 8.

| The sides of the tile | Tiles that miss a limit |
| --- | --- |
| **times the columns of the matrix, rounded up** | **22** |
| the same, rounded down | 134 |
| the same, to the nearest pixel | 97 |
| times the rows of the matrix, rounded up | 42 |
| without a scale, rounded up | 106 |
| both times the longer column, rounded up | 53 |
| twice as large as in the first row | 160 |

**So the limit is missed by 22 of 160 also with the best rule**, though no other rule has fewer such pixels in any tile, or at most 50 fewer. 20 of them have more than 1% of their pixels 3 to 5 steps off. The other two have pixels that lie exactly between two pixels of the picture, and Chromium takes the other one there:

- A copy of 5.33 by 33.66 px at 0.38 of its size is a picture of 3 by 13 pixels. It has one column of pixels that are up to 74 steps off, 125 of its 240. That is a broken line of one pixel across the page. 0.38% of all pixels are more than 2 steps off, and the SSIM is 0.994.
- A turned copy of 6 by 6 pixels has a single pixel that is 111 steps off.

But 63 of the 65 tiles that have such places are right in all of them. We did not look for the rule.

**Whole numbers.** 50 px at a scale of 1.1 are 55 pixels, but the scale is an `f32` and a little larger than 1.1. So it matters how this is rounded. We recorded tiles with whole sides whose size on the page is a whole number too, scaled in tenths or turned by whole degrees, with the expectation written down before. 101 of 120 fresh ones on Linux x86-64 can tell the size of the picture. With the length and the product rounded to `f32` all 101 are right. With exact numbers and a slack of a millionth of a pixel, as we had it first, 74 are, and with a slack of 0.0001 px 92. In the 80 cells with whole sides below, 79 can tell, and 76 are right. In the other three Chromium's picture is one pixel larger, for example 28 pixels for 30 px at a scale of 0.9. In such a tile up to a fifth of the pixels are up to 44 steps off. We do not know why.

**How the picture is read.** A second script compared the weights of the four nearest pixels in the same tiles. With exact weights 21 of 160 miss a limit, and with weights in sixteenths, as for repeated images, 159 do.

**Our own drawing.** `node pkg/draw/testdata/capture_patterns.mjs` records 480 fresh cells of 80 by 60 px on Linux x86-64. For the first 280, with rectangles in the tile, the limits are the same:

| 40 of each kind | Miss a limit | Largest difference |
| --- | --- | --- |
| Whole pixels | 0 | 1 |
| Moved by parts of a pixel | 2 | 3 |
| Scaled by 0.4 to 3 | 1 | 4 |
| `skewY` of 3 to 20 degrees | 2 | 5 |
| Turned | 0 | 7 |
| Mirrored or stretched | 1 | 3 |
| Copies of 3 to 9 px, scaled by 0.4 to 1.5, half of them turned | 6 | 4 |

**So 12 of 280 miss a limit.** In all of them more than 1% of the pixels are 3 to 5 steps off, and in the worst one 20% are 3 or 4 off. No pixel is more than 8 steps off. We expected such pixels among the small copies, as in the case of 3 by 13 pixels above, but these 40 have none.

The other 200 have what the first ones left out. Their limits were written down before too. Round edges and letters differ outside of a pattern as well, see [known differences](#known-differences), so for them the line is an SSIM of 0.985 for the cell.

| Cells | | Miss their limit | Largest difference | Lowest SSIM |
| --- | --- | --- | --- | --- |
| 40 | Whole sides, scaled by tenths | 2 | 21 | 0.990 |
| 40 | Whole sides, turned by whole degrees | 1 | 44 | 0.987 |
| 20 | Gradients | 0 | 2 | 0.997 |
| 20 | Groups with an opacity | 0 | 3 | 0.996 |
| 20 | Clips | 0 | 4 | 0.998 |
| 20 | Circles | 0 | 24 | 0.998 |
| 20 | Letters | 0 | 46 | 0.988 |
| 20 | Images | not drawn | | |

The three misses are the pictures that Chromium makes one pixel larger. Images were tried too, and were up to 69 steps off, with an SSIM down to 0.830. The reason is not known, so a list with an image in a pattern is not valid.

**Where these rules come from.** That a pattern is drawn as a picture which is then repeated, and that this picture has about as many pixels as the tile has on the page: general knowledge of 2D libraries, source unknown. All seven rules in the table are ways to do that which we made up ourselves. The recordings chose one. The exact weights were read from the recordings, against sixteenths. The meaning of the tile: [SVG 2, 14.3](https://www.w3.org/TR/SVG2/pservers.html#Patterns).
### Clip paths

[The contract](contracts/display-list.md#clip-paths) has the rule for the CSS property `clip-path`. `node pkg/draw/testdata/capture_filters.mjs clip-paths` records 117 drawings on Linux x86-64: `inset()` with and without round corners, `circle()` and `ellipse()`, on whole pixels and between them, over texts and groups, under a move, two scales and a turn, together with a filter, a mask and an opacity, and with a backdrop inside. The bounds were written down before the recording: an SSIM of at least 0.99, 2 steps for boxes and 40 for round corners.

- **The SSIM is at least 0.99.** This holds. The lowest is 0.9924.
- **63 are within 2 steps in every pixel.** 39 of the others have a round outline, and are up to 29 steps off. Four are turned (up to 4), and four have a text (up to 6, and 47 in one that nothing is cut from). Two of the round ones were closer before the rules for the curves of paths came: "circle, turned" went from 5 to 17 steps, and "ellipse, turned" from 3 to 10. Both have an SSIM of at least 0.9999. We did not look for the reason.
- **The last 7 have a backdrop inside and are 1.3 times as large.** They miss the bounds, by up to 57 steps along the edges. We did not find the rule.

**A backdrop in a clip path between two pixels.** 400 random drawings without a scale (`BACKDROPS=1 CARDS=inside PATHS=1`, seed 4725) were recorded twice on Linux x86-64, as for the [cards](#backdrops) and with the same bounds. 102 of them have a scaled image that is alone, or an opaque box that covers the backdrop. 19 of these are below 0.99, and such drawings get a warning also without a clip path. None of the other 298 is below 0.99, and the lowest is 0.9951. Six of them have more than 40 steps in single pixels, with 57 at most: a row or a column at an edge, or a letter.

**Where these rules come from.** Filter, clip, mask and opacity in this order: [Filter Effects 1](https://www.w3.org/TR/filter-effects-1/#placement). That a clip path ends what a backdrop sees: the [Backdrop Root](https://drafts.csswg.org/filter-effects-2/#BackdropRoot) of Filter Effects 2. Read from recordings, each against other forms: that the numbers are not rounded, that `circle()` has the edges of a round box, and that with a backdrop inside all pixels that a square outline touches stay whole. The last one was wrong in the first version. We changed it after we had seen this list, so the fresh drawings had to confirm it.

### Polygons as a clip

[The contract](contracts/display-list.md#clip-paths) has the command for `clip-path: polygon()`. A pixel keeps what a `FillPath` with the same path and rule covers there, times what a `PushClipPath` with the box around the path covers. Both are taken in the space of the element. So a side of the path that lies on this box and between two pixels counts twice, as in Chromium. A polygon that is only an upright box is a `PushClipPath` with that box. A path without an area leaves nothing. Three points on one slanted line are rounded one by one, so under a scale they can leave a faint trace, in Chromium too.

`node pkg/draw/testdata/capture_filters.mjs polygons` records 230 drawings on Linux x86-64, and the rules were made with them. 400 random drawings (`POLYGONS=1`, seed 4812) came after that, once, and nothing was changed after them. The bounds were written down before the first recording: an SSIM of at least 0.99, 2 steps for upright boxes, 10 for other polygons that do not cross themselves, and 40 for one that crosses itself, has a text, or has a backdrop. We expected at most 12 of the 400 outside of them. **It does not hold: 34 are outside.**

| Random drawings | Number | Outside | Largest step | Lowest SSIM |
| --- | --- | --- | --- | --- |
| Upright boxes | 38 | 4 | 13 | 0.9997 |
| Polygons that do not cross themselves | 60 | 8 | 37 | 0.9996 |
| Polygons that cross themselves | 117 | 2 | 47 | 0.9994 |
| With a text | 81 | 1 | 43 | 0.9991 |
| With a backdrop, and a scaled image alone before it or in it | 24 | 14 | 134 | 0.954 |
| With another backdrop | 80 | 5 | 161 | 0.985 |

- **Without a backdrop** the SSIM is never below 0.999. The 15 misses are steps at the edges and at sharp corners. In one, a turned triangle, they go along two edges.
- **A scaled image that is alone** gets a [warning](css.md#painting) also without a clip path. We made these two rows after we had seen the numbers. 9 of the 24 are below 0.99.
- **One other drawing is below 0.99:** an upright box between two pixels, with an opaque image over most of the backdrop. The two columns at its sides differ. The same is seen without `polygon()`: in no. 96 of the `inset()` drawings of seed 4725 (above), where an opaque box covers the backdrop, both columns at the sides are up to 58 steps off. We did not look for the rule.

**Where these rules come from.** The two fill rules and the box that the lengths refer to: [CSS Shapes 1](https://www.w3.org/TR/css-shapes-1/#funcdef-basic-shape-polygon). Read from the 230 drawings: the box around the path as one more factor, and that an upright box is not drawn like a path. We had written down before that this last point was open.

### Blend modes

[The contract](contracts/display-list.md#blend-modes) has the rules for `mix-blend-mode`: which elements end the group, and the order with filter, clip path, mask and opacity. An element with a mode always gets a surface of its own, also around one drawing. In the numbers from 0 to 255, with `u(x) = (x + 255) >> 8`:

1. Each byte of the surface, alpha too, is multiplied by `w = round(255 * opacity)`: `s = u(s * w)`. Then it is multiplied by what the clips cover, in the same way.
2. The formula of the mode is counted on colours that are multiplied by their alpha. `multiply`, `overlay` and `difference` divide with `u`, and `screen` is `s + d - round(s * d / 255)`.
3. `luminosity` is counted in floating point and rounded once.

These parts are refused: a mode inside of a `blur()`, a `drop-shadow()`, a backdrop or a [picture](#elements-with-a-picture-of-their-own), and a backdrop inside of an element with a mode.

**Flat colours.** `capture_blend_colors.mjs` records pairs of flat colours, with and without an alpha and an opacity. The roundings were chosen from a first set on Linux x86-64. In a second one (seed 4811) all 48,000 values of `screen`, `multiply`, `overlay` and `difference` are equal. Of the 18,000 of `luminosity`, 42 are one step off, and none is further off. Chromium on Linux arm64 rounds in another way.

**Whole drawings.** `node pkg/draw/testdata/capture_filters.mjs blends` records 153 drawings on Linux x86-64. 116 are within 2 steps, and the lowest SSIM is 0.9996. Two are outside of the bounds below, by up to 48 steps: a text that the page cuts off, with `screen` and with `difference`. 400 random ones (`BLENDS=1`, seed 4820) came after that, once, and nothing was changed after them. The bounds were written down before the first drawing: an SSIM of at least 0.99, 2 steps for opaque flat boxes, 40 with a text, a round corner, a turn or a blur, and 5 for all others. Seven of the 400 are refused, because they have a blur in a turned element. We expected at most 15 of the others outside of the bounds. **It does not hold: 17 of 393 are outside,** by up to 62 steps. The SSIM is never below 0.999. We did not look for the cause.

| Random drawings | Number | Within 2 steps | Outside | Largest step | Lowest SSIM |
| --- | --- | --- | --- | --- | --- |
| `screen` | 91 | 58 | 5 | 49 | 0.9997 |
| `multiply` | 93 | 53 | 4 | 53 | 0.9993 |
| `luminosity` | 57 | 33 | 2 | 27 | 0.9996 |
| `overlay` | 88 | 54 | 3 | 62 | 0.9992 |
| `difference` | 64 | 33 | 3 | 54 | 0.9994 |
| All with a text | 153 | 74 | 6 | 62 | 0.9992 |
| All without a text | 240 | 157 | 11 | 31 | 0.9992 |

- **The 11 without a text** all have a scaled image. At most 3 pixels in each differ by more than 10 steps. 113 other drawings without a text have a scaled or turned image too, and are inside of the bounds. Scaled images also differ in single rows and columns without a mode, see [Known differences](#known-differences).
- **The 6 with a text** differ by more than 10 steps in 2 to 11 pixels each.

**Where these rules come from.** The formulas and what a group is: [Compositing 1](https://www.w3.org/TR/compositing-1/). That renderers divide by 255 with a few usual short forms is general knowledge, source unknown. We tried these forms, and the recording chose. Read from recordings: which elements end the group, the surface around a single drawing, and that the clips count before the mode.

### Elements with a picture of their own

[The contract](contracts/display-list.md#pictures) has the rules for `PushPicture`: an element that Chromium draws once by itself, and then moves as a finished picture, mostly because an animation runs on it. At whole pixels, neither scaled nor turned and in no round clip, it changes no byte. No part of the painter sends the command yet.

`node pkg/draw/testdata/capture_pictures.mjs` records 441 drawings on Linux x86-64: 17 contents under nine moves, scales and turns, each with a running animation of `opacity`, `transform` or `filter`. 227 are within 2 steps in every pixel, the largest difference is 62, and the lowest SSIM is 0.9936. The rules were made while we looked at these and at 800 random ones.

Then we wrote down bounds, and what we expected to miss them, and recorded 800 new ones: an SSIM of at least 0.99, and at most 10 steps, or 40 with a text or a round corner. **They are missed:**

| New random drawings | Drawings | Within 2 steps | SSIM below 0.99 | More steps | Largest | Lowest SSIM |
| --- | --- | --- | --- | --- | --- | --- |
| Upright (seed 4801) | 394 | 241 | 2 | 5 | 180 | 0.953 |
| Turned (seed 4802, `TURN=1`) | 258 | 73 | 0 | 21 | 221 | 0.991 |
| Turned, with an animation of `filter` | 138 | 17 | 2 | 18 | 103 | 0.987 |
| An image alone that is scaled unevenly, upright and turned | 10 | 0 | 6 | 10 | 102 | 0.927 |

The table has the numbers after two repairs. In these sets we saw that a text under a box ends the rule for a box alone, and that a turned picture lost a row if its size was a whole number. 400 more drawings with just these cases (`AGAIN=1`, seed 4803) confirmed both.

So these numbers are not fresh for the final rules. A last set of 400 was, and nothing was changed after it. **It misses the bounds too, with 36 drawings.** In the sets above it was 54 of 800:

| The last set (seed 4804, `TURN=half`) | Drawings | Within 2 steps | SSIM below 0.99 | More steps | Largest | Lowest SSIM |
| --- | --- | --- | --- | --- | --- | --- |
| Upright | 199 | 116 | 2 | 9 | 153 | 0.967 |
| Turned | 131 | 37 | 0 | 13 | 137 | 0.992 |
| Turned, with an animation of `filter` | 65 | 8 | 0 | 9 | 55 | 0.996 |
| An image alone that is scaled unevenly or cut | 5 | 0 | 4 | 5 | 157 | 0.915 |

What is behind the misses of all sets:

- **The last two rows** of both tables are classes that whoever writes the list has to warn about.
- **An opaque image that covers the whole element, over a coloured box.** Chromium fills the last row and column then, and we do not, because our rule only looks at boxes and gradients. This is the upright one with 0.967. Whoever writes the list has to warn about these too. The next table says why the rule does not count images.
- **Upright, and the page cuts off less than 1 px.** Our other edges are hard then, where Chromium's are soft. This is the upright one with 0.989.
- **The two upright ones below 0.99 in seed 4801** are ties: a text whose baseline, and an edge that, lies exactly between two pixels.
- **Turned, more steps:** mostly single pixels at the corners and edges.
- **Turned opaque boxes with a text that the page cuts off.** Chromium gives a turned picture hard edges if a part of it is not needed. With a text in it, our rule for this is wrong in 8 of 133 drawings that were made for it, and in one of the random ones, down to an SSIM of 0.987. Without a text it was right in all. We did not find the rule.
- **Upright, scaled by 1, with an opaque background and a text:** the last row and column are up to 50 steps off, with an SSIM of 0.9936. In the new sets it did not come up.
- **An image that is alone, evenly scaled and smaller than its element:** its own edges are up to 44 steps off, with an SSIM of at least 0.998.
- **Letters that reach out of the element, scaled:** a few pixels at their edges are up to 62 steps off, with an SSIM of at least 0.9983.

**A rule for opaque images was tried, and missed.** We wrote it down first: an image whose file has no alpha channel counts as an opaque box. Then 400 new drawings (`OPAQUE=1 TURN=half`, seed 4805) were recorded on Linux x86-64 and compared once, with the bounds from above. 109 were outside, so the rule is not in `pkg/draw`:

| Kind | The rule fills | Drawings | Outside of the bounds |
| --- | --- | --- | --- |
| An image without an alpha channel covers the element | yes | 80 | 29 |
| A part of one does, by `object-fit: cover` | yes | 40 | 30 |
| One and a box cover it together | yes | 40 | 22 |
| One covers it, and something small lies on top | yes | 40 | 7 |
| One covers it, and no colour has half of the size | no | 40 | 8 |
| The file has an alpha channel, and all of it is 255 | no | 40 | 7 |
| The image has clear pixels | no | 40 | 2 |
| The image has round corners | no | 40 | 2 |
| The image is 1 px too short | no | 40 | 2 |

Of the 80 in the first row, all 21 over an opaque box with round corners are inside of the bounds. 11 of 36 over a smaller opaque box are outside, and 18 of 23 over a translucent one. We saw that only after the comparison, so it is a guess and no rule. The set has no control without the rule, so it does not say how much of a miss comes from the rule and how much from drawing an image in a picture.

**Which kind it is** was recorded on Linux x86-64 for 33 combinations of animations, `will-change` and own transforms, each with 30 boxes in one colour that a scale moves between two pixels. Each drawing was compared with the same box that has only one animated property. In each combination all drawings in which two kinds differ show the same one, and [the contract](contracts/display-list.md#pictures) has the rule. An animated `transform` together with `backface-visibility: hidden`, a 3D function or `position: fixed` was not recorded.

**Where these rules come from.** All of them were read from recordings, each against other forms: which elements get such a picture, what counts for its box, the whole number of its pixels, the colour in its last pixels, a box alone, an image alone, and the 2 px of a turned one that is cut. That Chromium counts with 32 bits here was tried because 25 px at 1.2 have 31 pixels, and it then held for 142 of 142 sizes.

### Clips

[The contract](contracts/display-list.md#clips-inside-each-other) says which clips become one shape and which multiply their coverage. `capture_clips.mjs` records 485 drawings on Linux x86-64: two to four clips inside each other, with and without round corners, under eight transforms, with a transform, a group or a drawing between them, and with fills, images and groups inside. 100 of them are random. No case has a text. How far shadows and texts reach was tried one by one, and is only in our own tests.

369 of them have the bytes of Chromium in every pixel. The other 116:

- 105 have round corners, and 5 have turned edges. They differ at those edges as fills do, by up to 57 steps at the corners and up to 7 at the turned edges.
- 2 have images that differ by 1 step in 303 pixels.
- 4 others differ in 1, 2, 2 and 540 pixels, by 3, 1, 1 and 1 steps. "Known differences" has them all.

**Drawings beside a clip.** A drawing outside of a clip can still count as drawn in it, because Chromium takes the box of a clip that is seen through a transform outwards to whole numbers. `capture_clip_boxes.mjs` records 330 cases on Linux x86-64, and ours are the same in all of them. 54 are frames from 1,600 animations, all those in which this rounding matters: a layer slides into a card with `overflow: hidden`, alone or with a turn, a growth or a skew, and a cover with the same clip lies on it. 120 are frames in which the layer lies outside even after the rounding, as close as they come. In 60 it lies inside. 64 are 16 single transforms and 32 are 8 nested ones, with a layer 1/8 px before and after the place that decides. If a side of the clip lies between two pixels, a wrong answer shows as a line along it for one frame, by up to 64 steps. That the box goes outwards to whole numbers is general knowledge, source unknown, confirmed by these recordings. The tolerance of 0.0001 is our own value.

### Elements that are only scaled

[The contract](contracts/display-list.md#pure-scales) says when a transform is a pure scale, and that Chromium then puts the whole element together before the clips around it count. `capture_scales.mjs` records 284 drawings on Linux x86-64: pure scales and other transforms with the same matrix, in square and round clips, inside each other and in groups. 100 of them are random, and 63 have a shadow, most of them under a scale that stretches. No case has a text.

201 of them have the bytes of Chromium in every pixel. The other 83:

- 18 have a round clip, and differ along its corners by up to 22 steps.
- 3 have a turn or a skew, and differ at its edges by up to 7 steps.
- 8 have a gradient, and differ by up to 2 steps because of the dither. 6 of them are one gradient alone, scaled and mirrored, with 1 step.
- 4 have a ring or a shadow, and differ by 1 step in at most 50 pixels. Two of these are not pure.
- 3 are random. Two have a scaled image in a clip, and differ by 5 and 11 steps in 20 and 43 pixels, see "Places in images cut by a clip" below. The third has four clips inside each other and no pure scale, and differs by 4 steps in 1 pixel, for a reason that we do not know.
- 38 have a shadow under a scale, and differ by 1 step in at most 70 pixels, and by 2 in two pixels of one case.
- 9 have such a shadow of a turned box, and differ along its edges. In eight it is by up to 7 steps, and by 50 for a box that is only 2.5 px wide.

**In a page that is running, Chromium can show something else.** It does not always decide again whether an element is only scaled. If a script changes only `transform`, from `scale(1)` to `scale(1.2)`, the element stays without a group. From `scale(0)` up to 0.95 it keeps the group, loses it at `scale(1)`, and does not get it back at 0.9. If `left`, `opacity` or the children change in the same step, it decides again, but not for a new background colour alone. So its picture depends on the frames before. Our frames must not, so we always draw what a page shows that is loaded at that frame. The difference only matters where a clip ends inside of a pixel, and there it was up to 62 steps of 255. Expect it in comparisons with frames that were recorded in a running page.

### Paths

`capture_paths.mjs` records 295 cells with paths on Linux x86-64, and `path_tests.blood` compares them. The same pictures from Linux arm64 are equal in every byte. Points, curves and clips follow the rules for outlines above, with these additions:

- **A row** has the exact area of the path, in 1/256 and rounded down, as long as no edges cross in it. If some do, it is the mean of 16 lines, and each line has exact ends. The same holds for rows with more than 32 edges, or with ends of edges at more than 7 heights inside of the row. This is our own choice.
- **The place of a point** on the surface is rounded to an `f32`. Edges often lie exactly on the limit between two quarters of a pixel, as in icons at half their size, and then the last digit of a relative step decides. `capture_path_ties.mjs` records 205 edges at five heights that come close to the limit in steps of 2^-21 px, on Linux x86-64. All fall to the same side here. Without the rounding they do not.
- **An arc** of a conic becomes 1, 2, 4 or more quadratic curves of equal angle. It takes as few as keep the middle of the curve within 1/4 px of the arc.
- **A cubic curve** is cut where it turns up or down. Each part becomes 1, 2, 4 or more straight pieces that are at most 1/8 px away from it. The ends of a part go to 1/4 px, and the points between them stay. This number of pieces is our own choice. Of 131 curves whose pieces were measured, Chromium took the same number for 111 and fewer for 20.
- **A small box** keeps its exact place. This is a path that is nothing but one upright box on the picture. It may have more points in its sides and may be open, but it has no other subpath and no curve, and does not go back in a side. The whole pixels that it touches have to be 3 to 32 wide, and their width, rounded up to a multiple of 4, times their height at most 1,024. What a clip cuts off counts too. The coverage is the area in 1/255, rounded down. Below 8 it is 0, and above 247 it is 255. All other boxes have the heights of their points on 1/4 px. The 24 small ones of 40 boxes by chance are equal to Chromium in every byte, and the other 16 are at most 1 step off.
- **Between two clips** a path counts as [the contract](contracts/display-list.md#clips-inside-each-other) says, also if its colour is clear. All 34 cases for that are equal.

| Cases | | Equal | Pixels that differ | Largest difference |
| --- | --- | --- | --- | --- |
| Curves by chance and steep ones | 88 | 0 | 7,275 | 112 |
| Arcs and circles | 17 | 0 | 1,485 | 37 |
| Both fill rules, holes, a star | 10 | 2 | 670 | 36 |
| Open and flat paths | 5 | 2 | 170 | 5 |
| 5 to 23 lines that cross each other | 10 | 0 | 3,117 | 51 |
| Boxes | 79 | 52 | 1,089 | 6 |
| Under transforms | 9 | 2 | 866 | 70 |
| Cut by the picture or a clip | 33 | 4 | 1,749 | 73 |
| Colours and groups | 10 | 4 | 678 | 12 |
| Between two clips | 34 | 34 | 0 | 0 |

The SSIM of each case, in the box around the shape and 2 px more, is at least 0.95. The lowest is 0.9725. Flat areas are equal within 2 steps.

**Where these rules come from.** The fill rules are those of [SVG 2](https://www.w3.org/TR/SVG2/painting.html#FillRuleProperty). Read from recordings: the `f32` of a point, and how the coverage of a small box is rounded. General knowledge, source unknown, and confirmed by our recordings: the 1/4 px and the 120 degrees behind the number of curves in an arc, and the sizes of a small box. Our own values: the pieces of a cubic curve, the mean of 16 lines, and all [limits](#limits).

### Lines along paths

A line that is wider than 1 px on the surface becomes its outline, which is filled like a path with the nonzero rule. The outline is made in the space of the path, so a transform that stretches also stretches the line. The same script records 284 cells with lines on Linux x86-64, `strokes.png`, and `stroke_tests.blood` compares them.

- **The width** that decides: `max(x, y) + min(x, y) / 2`, with `x` and `y` the width times `a` and `b` of the transform, without signs. The same with `c` and `d`, and the larger one counts. All steps are rounded to `f32`. This matters for an icon of 24 px with lines of 1.5 px that is shown at 16 px: that is exactly 1, and a thin line. A line of at most 1 px is not an outline in Chromium, see [Thin lines](#thin-lines).
- **The side of a curve** is one quadratic curve with the directions of the side at its ends. It is halved until its middle is within 1/4 px of where it should be. This value is our own choice. With 1/16, 1/8, 1/4 and 1/2 px, 371, 210, 64 and 208 of 1,083 cases have a pixel that differs by more than 40 steps.
- **A cubic curve** is cut first where it changes the side to which it bends.
- **Where a curve turns back** in one point there is a round dot, with any kind of join.
- **Joins.** The inner side of a corner goes through the corner itself. A round join is an arc of 90 degrees and then one for the rest. There is no join if the cosine of the turn is above 0.9999, which is our own choice.
- **Caps.** A round one is two arcs of 90 degrees.

| Cases | | Equal | Pixels that differ | Largest difference |
| --- | --- | --- | --- | --- |
| Curves by chance, steep ones, circles | 86 | 0 | 9,103 | 98 |
| Curves that turn back | 12 | 0 | 1,003 | 255 |
| Caps and dots | 54 | 14 | 2,235 | 55 |
| Joins | 75 | 9 | 7,366 | 44 |
| Under transforms | 14 | 2 | 1,778 | 98 |
| Cut by the picture or a clip | 21 | 2 | 1,621 | 77 |
| Colours and groups | 3 | 0 | 211 | 5 |
| Between two clips | 18 | 18 | 0 | 0 |
| The known miss | 1 | 0 | 87 | 98 |

The known miss has an SSIM of 0.9417, see [below](#known-differences). For all others the lowest is 0.9770. Flat areas are equal within 2 steps. The 255 is a curve that turns back exactly at its own end. The rules were written before these cells were recorded.

**Where these rules come from.** The shape of a line, its caps, its joins and the miter limit are those of [SVG 2](https://www.w3.org/TR/SVG2/painting.html#StrokeProperties). Read from recordings: the round dot where a curve turns back, and which steps of the width are rounded to `f32`. General knowledge, source unknown, and confirmed by our recordings: that a line of at most 1 px is drawn in another way, how its width is measured there, and how a round join and cap become arcs. Our own values: the 1/4 px for the side of a curve, and the cosine of 0.9999.

#### Lines around a rectangle

Chromium covers pixels by the exact place of the line around an upright `<rect>`, as it does for a border, and not in quarters of rows, as for a `<path>` of the same shape. So `pkg/scene` sends such a line as a FillRing, and as a FillRect if nothing is free inside. That needs sharp corners, miter joins with a limit of at least the square root of 2, and no dashes. The `<rect>` can be scaled in any way, mirrored and turned by 90 degrees. Everything else stays a StrokePath.

720 random shapes on Linux x86-64, 60 of each kind, as the largest difference in each. The expectation was written down before they were recorded.

| Kind | As a StrokePath: median, largest | As sent: median, largest | Lowest SSIM as sent |
| --- | --- | --- | --- |
| `<rect>` at a fraction of a pixel | 28, 32 | 1, 2 | 1.0000 |
| Scaled the same in both directions | 25, 32 | 1, 2 | 0.9999 |
| Stretched by 1.02 to 1.5 | 27, 32 | 1, 13 | 1.0000 |
| Stretched by 1.5 to 20 | 40, 224 | 21, 222 | 0.9864 |
| Line that is wider than the `<rect>` | 21, 32 | 1, 2 | 0.9999 |
| Turned by 90 degrees | 27, 32 | 1, 2 | 0.9999 |
| Line of at most 1 px, scaled the same in both directions | 50, 123 | 23, 99 | 0.9969 |
| Round joins, stays a StrokePath | 4, 26 | the same | 0.9999 |
| Bevel joins, stays a StrokePath | 6, 10 | the same | 0.9999 |
| Miter limit of 1, stays a StrokePath | 5, 11 | the same | 1.0000 |
| Round corners (`rx`), stays a StrokePath | 9, 86 | the same | 0.9992 |
| `<circle>`, stays a StrokePath | 9, 65 | the same | 0.9985 |

300 more were recorded before, as a `<rect>` and as a `<path>`. The `<path>` as a StrokePath is at most 7 off in all of them. The differences that are left are in [Known differences](#known-differences).

**Where this rule comes from.** That the line covers pixels like a border: our own rule for borders, confirmed by these recordings. What a miter is: [SVG 2](https://www.w3.org/TR/SVG2/painting.html#LineJoin). `svg-frames.html` in `fixtures/layout` has a line of each kind.

### Thin lines

A line of at most 1 px on the surface has no outline. `thin.png` has 217 cells with such lines from Linux x86-64, from the same script.

- **A straight piece** is 1 px high, or 1 px wide if it is steeper than 45 degrees. In each column its middle is the height of the line at the middle of the column. The two pixels there share it by how far it reaches into them, so together they always get the same. For a steep piece rows and columns change places.
- **At the end** of a line, a column gets as much as the line covers of it.
- **The width** is how strong the piece is: 0.5 px gives half. We take the real width on the surface, across the piece. This is our own choice, and Chromium has something else in a turn, see [below](#known-differences).
- **Pieces in one pixel** lie on top of each other, each with the alpha of the colour. So a line is darker at its corners and where it crosses itself, also if the colour is translucent.
- **Curves** become straight pieces: quadratic ones at most 3/8 px away from the curve, and at least two, cubic ones at most 1/8 px. An arc becomes quadratic curves first, as in a filled path. These values are our own choice.
- **Caps** make the line longer: a square one by 1/2 px, a round one by pi/8 px. A single point is a line of its two caps. Joins do nothing.
- **Under a transform that stretches** we refuse the line. `width` times the largest scale of the transform and `width` times the smallest may differ by 8/255 px (`UNSURE_WIDTH`). This limit is our own choice.
- **If one direction is wider than 1 px** the line is not thin, and Chromium fills its outline as we do. On Linux x86-64 we compared 48 pages, with 12 transforms such as `scale(0.3, 3)` and a skew of 60 degrees, and lines of 0.5 to 2 px. 5 are refused. 41 of the other 43 have an SSIM of at least 0.985, flat areas within 2 steps and as much colour within 5%, see [below](#known-differences) for the other two. Lines of 1 px under `skewY` of 6 and 12 degrees have an SSIM of at least 0.9991, and are at most 24 steps off.

| Cases | | Equal | Pixels that differ | Largest difference |
| --- | --- | --- | --- | --- |
| Straight lines | 38 | 5 | 1,851 | 7 |
| Curves by chance, steep ones, circles | 71 | 0 | 5,147 | 76 |
| Caps and dots | 33 | 3 | 1,993 | 28 |
| Corners and crossings | 24 | 0 | 3,070 | 121 |
| Under transforms | 16 | 2 | 1,579 | 79 |
| Cut by the picture or a clip | 23 | 2 | 1,450 | 37 |
| Colours and groups | 4 | 1 | 183 | 3 |
| Between two clips | 8 | 8 | 0 | 0 |

The lowest SSIM is 0.9733, and flat areas are equal. The rules were written before these cells were recorded, except for the limit of stretching.

**Where these rules come from.** Read from recordings, each against at least one other form: how the two pixels of a column share a piece, what the first and last column get, and that pieces lie on top of each other. General knowledge, source unknown, and confirmed by our recordings: the lengths of the caps, and that joins do nothing. Our own values: the width across the piece, the number of pieces of a curve, and which stretched lines are refused.

### Dashes

Dashes are cut out of the path as pieces of the same curves, and the line is drawn along these pieces. The places of the dashes are those of [the SVG specification](https://www.w3.org/TR/SVG2/painting.html#StrokeShape), so each subpath begins again. `capture_dashes.mjs` records 240 cells on Linux x86-64, `dashes.png`, and `dash_tests.blood` compares them. We compared pairs of pictures in Chromium, one with dashes and one with the pieces drawn by hand, and found these differences to the specification, on Linux x86-64 and arm64:

- **An offset that is just the end of a dash** begins with what comes next. The specification has a dash without a length there, which would be a dot with a round cap. A dash that has no length in the list is a dot.
- **A dash without a length** lies along the axes of the path's space, like a single point, and not along the path.
- **A closed subpath.** If one dash ends at its start and another one begins there, they are one piece with a join. A line of at most 1 px on the surface has two ends there.
- **A box in one dash** stays closed, if it is all of the path and its sides lie along the axes of its space. Any other closed path that is all in one dash has two ends at its start, as in the specification. In 240 random closed paths of 3 to 5 sides, all 218 that can show it have the ends.

These two are our own choice:

- **The length of a curve** is exact, to less than 0.001 px. Chromium has another length for dashes, see [below](#known-differences).
- **No dash begins in the last 0.05 px** of a subpath with a curve in it (`TAIL`). For straight lines it is what the rounding of an `f32` can do (`TINY`). In videos a line often draws itself: one dash as long as the path, and an offset that goes from that length to 0. The length is rounded, and a round cap would be a dot at the end of the path in the first frame. In 45 random curves and circles Chromium draws nothing there either: it takes them for 0.08 to 1 px shorter than they are.

| Cases | | Equal | Pixels that differ | Largest difference |
| --- | --- | --- | --- | --- |
| A line that draws itself, 6 shapes | 126 | 25 | 9,381 | 193 |
| Dots | 24 | 9 | 216 | 6 |
| Ends of the path, and offsets that are just an end | 18 | 6 | 323 | 6 |
| Two subpaths, a single point | 18 | 9 | 214 | 6 |
| Closed paths | 24 | 11 | 71 | 9 |
| Closed paths in one dash | 24 | 8 | 2,010 | 35 |
| Corners inside of a dash | 6 | 0 | 1,114 | 29 |

The lowest SSIM is 0.9757, and flat areas are equal within 2 steps. The largest differences are at the end of a dash on a curve.

**Where these rules come from.** The places are from the specification, and the four differences to it were read from recordings. The exact length and the last 0.05 px are our own choice.

### The box of an `<svg>`

An `<svg>` in a page has shadow, background, border and round corners like a `<div>`, and `pkg/scene` sends the same commands for both. For the drawing in it, with "border" and "padding" of one side:

- It **starts** at the corner of the box, rounded to whole pixels, plus border and padding as they are. So with a padding of 2.25 px it starts between two pixels.
- It is **cut off** at the inside of border and padding, rounded to whole pixels.
- **Round corners** are a second cut: the round box, less border and padding as they are.

We measured this in local Chrome (Linux arm64). The first two rules fit in 60 of 60 random places with square corners. The next best way to round fitted in 40 of them on one side, and in 4 on the other. The third one came from 60 places with round corners. It fits in 60 of 60 others, to 0.002 px.

360 random boxes of 15 kinds on Linux x86-64, recorded after the rules were fixed, have an SSIM of at least 0.998. The same boxes as an empty `<div>` have that too. Kinds are, for example, a pale border, a padding on each side, `50%` corners, a shadow, a turn, a `skewY` and a `viewBox`. In the 48 square boxes without a turn or a skew, with one plain colour inside, every pixel is equal. With round corners the edge of the cut adds small differences: up to 17 steps where the `<div>` has none, and up to 12 more than the `<div>` where it has some. A skewed cut adds up to 10. `svg-borders.html` in `fixtures/layout` has 31 such boxes.

**Where these rules come from.** That an `<svg>` has a CSS box: [SVG 2](https://www.w3.org/TR/SVG2/render.html#OverflowAndClipProperties) and CSS. The three rules were found by comparing all ways to round once and add once, and then two cuts together.

### Gradients of paths

[Gradients](contracts/display-list.md#gradients) says what the numbers mean, from [the SVG specification](https://www.w3.org/TR/SVG2/pservers.html) and for the two circles from [the text on canvas in the HTML standard](https://html.spec.whatwg.org/multipage/canvas.html#dom-context-2d-createradialgradient). `capture_gradients.mjs` records 124 cells on Linux x86-64, `gradients.png`, and `gradient_tests.blood` compares them.

- **The colour** is mixed in `f64` at the centre of the pixel, multiplied by its alpha and the opacity, and then rounded once to the nearest step. It is blended like that of FillLinearGradient.
- **A thin line** that crosses itself lies over itself, each piece with the alpha of its own pixel, as a line of one colour does.
- **Where the specification and Chromium differ, we follow Chromium,** because that is what people compare with. For a gradient without a length and with reflect or repeat, SVG 2 says: "If ‘x1’ = ‘x2’ and ‘y1’ = ‘y2’, then the area to be painted will be painted as a single color using the color and opacity of the last gradient stop." Chromium shows the mean colour. The writer resolves this, so nothing of it is in the list. For a focus on the circle and repeat, SVG 2 says that the area beyond the circle has the average colour. In Chromium it stays clear, and here too.
- **Refused:** a focus almost on the circle. There the colours change very fast with the last digits. The limit of 1/20 is our own choice, and nothing was measured for it. Exactly on the circle, up to the rounding of an `f32`, is drawn.

The limits were set before 1,200 random cells were compared (`SEED=9203 MORE=1200`, Linux x86-64). Half of them are radial. They are fills, lines, thin lines, dashed lines, and `<ellipse>` and `<rect rx>` drawn as paths of conics, a third of them each upright, turned and stretched. "Inside" is at least one pixel from the edge of the shape and from a hard change of colour. A focus between 0.95 and 1.05 radii from the centre is not among them.

| | Limit | Upright | Turned or stretched |
| --- | --- | --- | --- |
| At most 2 steps in every pixel inside | 99% | 308 of 311 | 641 of 643 |
| SSIM of at least 0.95 | 99% | 400 of 400 | 799 of 800 |

In the 5 cells beyond the limit 8 of 217,561 pixels inside differ, by up to 14 steps. They all lie where sides or dashes of a line meet, and the same line in black differs there too. The cell below 0.95 has 0.9478: a sharply bent curve with dashes, 12.6 px wide, which differs by up to 157 steps in black.

At the edges 240 of the 1,200 cells differ by more than 25 steps, up to 135. In every one of them the same shape in black (`SOLID=1`) also differs by more than 25 steps. So these come from the shapes, not from the gradients. They are 84 of 198 fills with curves, 73 of 198 dashed lines, 37 of 270 wide lines, 20 of 132 thin lines, 19 of 198 round boxes and ellipses, and 7 of 204 fills with straight sides.

**Where these rules come from.** The meaning of the numbers is from the two specifications above. Read from recordings: where Chromium differs from them, and how the colour is rounded. The refused band around the circle is our own value.

### Gradients of boxes, and in Oklab

[Gradients](contracts/display-list.md#gradients) has the formulas. FillPaint and FillLinearGradient share one drawing code, and a test compares their bytes. `capture_css_gradients.mjs` records 144 cells on Linux x86-64, `css_gradients.png`, 48 for each `mix` from 2 to 4: linear, round, repeating, turned and in a group, with alpha and with colours outside of sRGB. All 349,326 pixels inside of the shapes are within 2 steps of Chromium.

The limits were set before random cells were compared, all on Linux x86-64 and half of them radial. "Inside" is at least one pixel from the edge of the shape and from a hard change of colour. Cells with a colour that is more than 1/4 outside of sRGB are counted apart as "far".

| At most 2 steps in every pixel inside | Limit | Upright | Turned or stretched | Far, upright | Far, turned |
| --- | --- | --- | --- | --- | --- |
| `mix` 2 | 99% | 150 of 150 | 149 of 149 | 50 of 50 | 50 of 50 |
| `mix` 3, Oklab | 99% | 331 of 331 | 319 of 319 | 362 of 362 | 357 of 357 |
| `mix` 4, Oklab as in SVG | 99% | 150 of 150 | 146 of 147 | 50 of 50 | 49 of 49 |

`mix` 2 and 4 are 400 cells each (`SEED=8123 MORE=1200`), and `mix` 3 has 1,600 (`SEED=9461 MORE=1600 MIX=oklab WHERE=in,out,far,far`). SSIM is 0.95 or better in every cell that is drawn.

**Refused colours.** In the first 1,200 cells `mix` 3 missed the limit in turned boxes, with 147 of 149. All 5 misses of `mix` 3 and 4, of up to 14 steps, had a colour outside of sRGB for which one of the three numbers between Oklab and light was almost 0. For `oklab(0.1732 -0.2815 -0.2245)` the first is 0.013, and Chromium takes 0.018. This was found by calculating the last colour back from pictures on Linux arm64. We found no rule for how far it moves. So [the contract](contracts/display-list.md#gradients) refuses such colours, with a wide limit of our own, and the 1,600 cells are a new set for that. Of them 223 are refused: none of the 408 inside of sRGB, 153 of the 400 up to 1/4 outside, and 70 of the 792 far ones. Most of these would have been right. The one miss of `mix` 4 is refused now too.

At the edges 84 of the 1,377 drawn cells of `mix` 3 differ by more than 25 steps, 27 of `mix` 2 and 22 of `mix` 4, by up to 62. In every one of them the same box in black (`SOLID=1`) also differs by more than 25 steps.

One gradient that covers 1920 by 1080 px, best of 30 (release build, Linux arm64 with 16 cores, load 22):

| | Opaque, 1 thread | With alpha, 1 thread | Opaque, 8 threads | With alpha, 8 threads |
| --- | --- | --- | --- | --- |
| `mix` 2 | 19 ms | 29 ms | 3.6 ms | 4.3 ms |
| `mix` 3 | 73 ms | 82 ms | 11.4 ms | 12.1 ms |
| `mix` 4 | 68 ms | 77 ms | 10.8 ms | 11.5 ms |

The curve of sRGB is read from a table. Where the table could give another step than the exact curve, the exact curve is calculated, so the bytes are the same.

**Where these rules come from.** Mixing with alpha, the matrices of Oklab and the curve of sRGB are in [CSS Color 4](https://www.w3.org/TR/css-color-4/), and the places of the stops in [CSS Images 4](https://www.w3.org/TR/css-images-4/). Read from recordings: that colours outside of sRGB are mixed as they are and cut after that, and that SVG mixes without alpha. Which colours are refused is our own choice.

### Repeated gradients

[Repeated gradients](contracts/display-list.md#repeated-gradients) has the rules. They come from recordings, and other forms were tried on 357 of them on Linux x86-64: 120 grids and dots with fixed sizes, and 237 random cells. These numbers compare forms and are not the result of this package. They come from a model in JavaScript, which puts the layers together without rounding, leaves out the corners where lines cross at the side of the box, and counts a cell as right up to 2.5 steps.

| Form | Grids and dots | Random |
| --- | --- | --- |
| **a small picture, its size rounded up as an `f32`, and exact weights of four pixels** | **117** | **231** |
| the same, its size rounded up without the `f32` | 117 | 231 |
| the same, its size rounded to the nearest | not counted | 114 |
| the same, its size rounded down | 73 | 50 |
| the same, with weights in sixteenths, as for repeated pictures | 68 | 65 |
| the nearest pixel of the picture | 60 | 45 |
| no small picture, the colour at the centre of each pixel | 60 | 38 |
| no small picture, the mean over each pixel | 10 | 18 |

The weights in sixteenths were compared later, with colours that are rounded in between. There the exact weights had 119 and 229.

`pkg/draw` itself has 113 of the 120 grids and dots within 2 steps. It rounds each layer to steps of 255 and counts all pixels that are 1 px inside. The other 7 are grids with alpha, with 3 steps where lines cross. A test holds these numbers.

The `f32` matters for sizes such as 25 px at a scale of 0.6. Of 80 pairs of a size and a scale whose exact product is whole, recorded on Linux arm64, 6 have one pixel more, and those are the 6 whose product is above that as an `f32`.

The limits were set, and the code was frozen, before 3,350 new cells were recorded on Linux x86-64 (`MORE=1600 SEED=7103`, `EDGES=400 SEED=7207` and `GROUNDS=1350 SEED=6101`). 107 cells are refused, all for a hard edge on a pixel. SSIM is 0.9945 or better in the other 3,243. At first it was 109: two tiles that are much longer across the gradient than along it were refused for no reason. They are within 1 step.

**The rule for differences.** Every pixel inside that is more than 2 steps away is a miss, and this table lists all of them. Up to 3 steps nothing tells of it in a render. A warning on most grids for one step in a few pixels would only teach people to ignore warnings. From 4 steps on the render warns: every kind of box in which a pixel was 4 steps away gets the warning, whatever its own pixels do. A background colour counts as a layer.

| Layers | Box | Cells | With a miss | Pixels | Most steps | Warning |
| --- | --- | --- | --- | --- | --- | --- |
| one | both | 1,397 | 3 | 3 | 3 | no |
| two, opaque or with holes | square | 140 | 3 | 4 | 3 | no |
| the same | round | 373 | 3 | 3 | 3 | no |
| two, one translucent | square | 225 | 31 | 867 | 3 | no |
| the same | round | 378 | 57 | 1,551 | 3 | yes |
| a colour under one opaque layer | both | 44 | 0 | 0 | 2 | no |
| a colour under one translucent layer | square | 61 | 6 | 43 | 3 | no |
| the same | round | 117 | 9 | 58 | 3 | yes |
| a colour under two opaque layers | both | 21 | 0 | 0 | 2 | no |
| a colour under two layers, one translucent | square | 65 | 19 | 95 | **4** | yes |
| the same | round | 132 | 29 | 528 | **4** | yes |
| two opaque ones in a round parent that clips | both | 27 | 0 | 0 | 2 | no |
| two in a round parent, one translucent | square | 124 | 14 | 55 | 3 | no |
| the same | round | 139 | 13 | 51 | 3 | yes |

So 187 of 3,243 cells have a miss, and 60 of them are in boxes without a warning, all with 3 steps. Round boxes with two layers get the warning although they had 3 steps at most, because those with a colour below had 4.

Two limits from before the recording were missed:

- **Opaque grids:** 99% of the cells within 2 steps. It was 204 of 210, 97.1%. The 6 misses are 1 or 2 pixels where two lines cross, and all have a colour in `oklab()`. We do not know the cause.
- **At most 3 steps with a translucent layer.** One pixel of a square box and 4 pixels of two round ones have 4.

One layer reached its 99%: 1,127 of 1,130, and all 267 lines with a hard edge from the list. The 8 cells with a hard edge and two opaque layers are all within 2 steps too.

**Hard edges on a pixel.** Where an edge lies exactly on a pixel of the small picture, the last digit decides which colour the pixel gets. We have no rule for that, so [a list](contracts/display-list.md#repeated-gradients) says which edges are drawn, and all others are refused. The list is what `capture_tile_edges.mjs` recorded on Linux x86-64: lines at 1, 2 or 4 px in even tiles from 8 to 64 px, to the right and to the bottom, in sRGB and in Oklab, on every number of pixels from 1/4 to 3 times the size at which the edge lies on one. These are 1,060 combinations, nearly all at two scales. All of them had the colour after the edge. A test compares the list in the code with that file, so it can be neither wider nor narrower. Of 1,500 other edges, recorded on Linux arm64, 258 had the colour before. No frame of a zoom from 1/2 to 2 and of three springs is refused, with 6,000 combinations of a frame, a tile and a grid or dot in each.

**Two layers of which one is translucent**, such as a grid of `rgba(0, 0, 0, 0.1)`, had a line of their own from the start: at most 3 steps, more than 2 only where lines of both layers cross, and an SSIM of at least 0.985. In the new cells it holds for all 309 grids and lines, 225 in square boxes and 84 in round ones. 42 of them have a miss, 31 and 11.

**Round boxes.** With two or more layers, a background colour included, Chromium applies the round corners once to all of them. So the clip has to go around [a group](contracts/display-list.md#layers-with-repeated-gradients). The line of 3 steps was set for these boxes too, before anything was recorded. **It was missed**, by one cell of the second set with 4 steps. So they are drawn, and `needs_of_tiles` tells the writer to warn. Both ways on the same cells, Linux x86-64:

| Two layers in a round box, at least one translucent | Cells | Lowest SSIM | Below 0.985 | Most steps inside |
| --- | --- | --- | --- | --- |
| clip on each layer, first set | 229 | 0.979 | 1 | 3 |
| clip on the group, first set | 229 | 0.996 | 0 | 3 |
| clip on each layer, second set | 235 | 0.991 | 0 | 3 |
| clip on the group, second set | 235 | 0.995 | 0 | **4** |

Other boxes, recorded before the code was frozen. Each entry is the lowest SSIM, the cells below 0.985 and the most steps:

| Box | Cells | Clip on each layer | Clip on the group |
| --- | --- | --- | --- |
| two opaque layers | 76 | 0.973, 4, 2 | 0.998, 0, 2 |
| layers that are only translucent between their stops | 236 | 0.984, 2, 3 | 0.997, 0, 3 |
| a colour under one layer | 78 | 0.971, 1, 3 | 0.997, 0, 3 |
| a square box in a round parent that clips | 80 | 0.998, 0, 3 | 0.973, 2, 3 |

- **The corners of a parent do not count.** The last row says why: with a group 2 of 80 are below 0.985, and without one none is.
- **A layer with holes** is one like `#ccc 1px, transparent 1px`: opaque or clear, and nothing between. Two of them need the group and no warning, as in 52 of the 76 cells with opaque layers. Beside a translucent layer the box gets the warning: 169 of the 480 recorded cells of the first two sets have such a pair.

**The rule for the warning was changed after this result.**

- **Square boxes.** The rule from before was: if a single pixel is 4 steps away, this kind of box is refused by name. The cell `square, colour below, 746` broke it: a translucent colour under two layers, with one pixel. We do not refuse such boxes, but warn: a square box with three or more layers, the colour included, and a translucent gradient among them. Round boxes with the same difference were treated like that already, and a refusal would take the whole background away for one pixel.
- **Round boxes with an opaque colour under a translucent layer** had no warning before, and get it now.

Only the condition of the warning changed. The pictures of all 3,350 cells have the same bytes as before. The new condition was then checked with 540 other cells (`GROUNDS=540 SEED=9311`). It was written down before that a cell with more than 2 steps has to get a warning, except square boxes with two layers and opaque grids in `oklab()`, both with up to 3, and that no cell may have more than 4. That holds for all 525 cells that were drawn. None has more than 3, and 6 square boxes with two layers have 3 without a warning.

**Three translucent layers.** In the stored cell `colour below two, 32` one of 6,840 pixels is 4 steps away, at (60, 52). It is in the test as a known miss. Our guess is that each layer adds its own rounding. In 233 other cells with a colour under two layers no pixel was more than 3 steps away.

**Speed.** Two layers of a grid with tiles of 40 px on 1920 by 1080 px, best of 30 (release build, Linux arm64 with 16 cores, load 22 to 26). A FillPaint for each copy is what a writer would have to send without FillTiles. The white page alone takes 5 ms with one thread.

| Scale | FillTiles, 1 thread | FillPaint for each copy, 1 thread | FillTiles, 8 threads | FillPaint for each copy, 8 threads |
| --- | --- | --- | --- | --- |
| 1 | 39 ms | 74 ms | 7 ms | 13 ms |
| 1.03 | 60 ms | 75 ms | 11 ms | 15 ms |

At a scale of 1 both ways give the same bytes. The small picture is made once for each command, by one thread, before the bands are drawn. [Limits](#limits) says how large it can be.

### Shadows

[The contract](contracts/display-list.md#shadows) has the rules for shadows in numbered steps. They were found from captures on Linux x86-64 and arm64. More than 3,000 of them go over the limits between the ways to blur in small steps. Both machines gave the same pictures, except for 2 cases with a difference of 1 step.

A shadow counts as a drawing in a group, also if its colour is clear. It always needs a layer, also if it is alone. So a box with its own shadow is two drawings. A shadow whose offset, blur and spread are all 0 does not count.

`capture_shadows.mjs` records 346 cases of 160 by 120 px: 196 picked ones, 100 random ones without a box, and 50 random cards, whose box has an opaque colour. The random ones were recorded after the rules were written down. No case has a text. "Changed" are the pixels that differ from the ground in either picture or between the two. "By a side" is at most 2 px from a side of the box or of the cut, and "by a corner" at most 4 px from a round corner.

| | Changed | Differ | By more than 1 step | Largest |
| --- | --- | --- | --- | --- |
| Picked, away from the box | 784,023 | 2,937 (0.37%) | 0 | 1 |
| Picked, by a side | 49,315 | 1,500 | 836 | 228 |
| Picked, by a corner | 330,660 | 16,409 | 4,780 | 63 |
| Random, away from the box | 246,709 | 2,564 (1.04%) | 7 | 2 |
| Random, by a side | 17,314 | 976 | 163 | 102 |
| Random, by a corner | 51,222 | 4,668 | 527 | 46 |
| Cards, away from the box | 116,709 | 916 (0.78%) | 0 | 1 |
| Cards, by a side | 22,654 | 1,212 | 379 | 7 |
| Cards, by a corner | 89,871 | 5,789 | 1,608 | 35 |

124 cases have the bytes of Chromium. Flat areas differ by at most 1 step.

The difference of 228 is one pixel of a turned box, see "The cut of a shadow along a turned box" below. The other large ones are at round corners without a blur, where the outline of every round corner differs. In 39 of the picked cases the box is not drawn, so that the end of the shadow under it shows. In a page it is hidden, except at the edge.

- **Missed lines.** Away from the box, at least 99% of the changed pixels should be equal and none should differ by more than 1 step. The random cases have 98.96% and the cards 99.22%. 7 pixels in two cases differ by 2 steps, both turned.
- **SSIM** should be 0.9995 or better for each case. One of the 346 has less. It has corners of different sizes, up to 35 by 25 px, without a blur, and 0.99944.
- **Round corners with a blur of 12 px or more** should differ by at most 4 steps. 75 of 165,733 pixels differ by more. 73 of them lie on the round edge of the box itself or of the cut. That is the difference that all round corners have. The other two differ by 5 or 6 steps.

### Icons

2,720 pictures of icons on Linux x86-64, read with `pkg/svg` and drawn with `pkg/draw`: 60 icons by chance of each set at 12, 16, 24 and 48 px, and all 324 outline icons of Heroicons at 16 px. Each is compared in the box around it and 2 px more. Three are below an SSIM of 0.95, all in Heroicons at 16 px, see [Ends of thin lines](#known-differences). Flat areas are equal within 2 steps. The icons are not in this repository. Four pictures of one icon of Bootstrap Icons with a `transform` were left out.

| Set | Version | Licence | Pictures | Lowest SSIM |
| --- | --- | --- | --- | --- |
| Lucide | 1.96.0 | ISC | 240 | 0.9842 |
| Tabler, outline | 3.64.0 | MIT | 240 | 0.9773 |
| Tabler, filled | 3.64.0 | MIT | 240 | 0.9922 |
| Feather | 4.29.2 | MIT | 240 | 0.9604 |
| Heroicons, outline | 2.2.0 | MIT | 240 | 0.9786 |
| Heroicons, outline, all at 16 px | 2.2.0 | MIT | 324 | 0.9350 |
| Heroicons, solid | 2.2.0 | MIT | 240 | 0.9926 |
| Bootstrap Icons | 1.13.2 | MIT | 236 | 0.9767 |
| Material Design Icons, filled | 0.14.15 | Apache-2.0 | 240 | 0.9937 |
| Material Design Icons, outlined | 0.14.15 | Apache-2.0 | 240 | 0.9806 |
| Material Design Icons, two-tone | 0.14.15 | Apache-2.0 | 240 | 0.9840 |

### Known differences

- **Lines between two rows.** If the baseline of scaled text comes out almost exactly between two rows of pixels, the last digit decides, and the line can be 1 px higher or lower than in Chromium in that frame. This is rare: 456 of 115,230 lines in slow zooms are within 0.0001 px of such a tie. [The rule](fonts.md#what-a-renderer-does) puts 3 of these 456 on the other row on Linux x86-64, and we do not know why. They are lines 187, 189 and 242 of `baselines.tsv`. An older rule of ours had line 242 right. The numbers below are for lines that are as close to a tie, in a local Chromium on Linux arm64, which agrees with x86-64 on all 456:

  | Lines | On the other row |
  |---|---|
  | An element at a fraction of a pixel, text at a fraction, nested boxes with fractions, line heights with fractions | 1 of 842 |
  | A background above the text in the scaled element | 5 of 456 |
  | **Translation and scale in one `transform`**, such as `translateY(10px) scale(1.1)` | 20 of 456 |
  | A scale inside of another scale | 85 of 480 |
  | `will-change: transform` | 39 of 456 |
  | `matrix(...)` instead of `scale(...)` | 42 of 456 |

  With a translation Chromium adds from its tiles of 256 px instead of from the text. Our frames must not depend on tiles, and the display list does not say how the page wrote its transform.

  Text above the upper edge of the picture and mirrored text were checked with 167 picked lines in `scale(1, s)`, in the same Chromium on arm64. All are on its row.

  Two more differences matter only for such lines. Chromium takes the ascent of the font size on the page, and we take that of the size that is drawn: 20.48 px becomes 20.46875 px, with an ascent of 21 instead of 22 px. And above 8,192 px we take the ascent for 8,192 px, while Chromium goes on up to 10,000 px.
- **Slivers with cubic curves.** A path that is less than 1 px wide over most of its length shows every small difference of its two sides. Of 600 closed cubic curves by chance (`MORE=600 node pkg/draw/testdata/capture_paths.mjs`, x86-64), 3 have an SSIM below 0.95: 0.6098, 0.8978 and 0.9434, by up to 67 steps. All three are slivers.
- **Lines along cubic curves with a sharp bend.** Chromium's sides are not exact there, and ours differ from them. Of 1,083 recorded lines one has an SSIM below 0.95: a random cubic curve, 1.33 px wide with a sharp bend, has 0.9417, with differences of up to 98 steps. It is in the stored test as a known miss, so it can only get better. The next lowest have 0.9510 and 0.9630. 800 of the lines are random ones from `MORE=400 node pkg/draw/testdata/capture_paths.mjs` with the seeds 4001 and 4002, on x86-64.
- **Small stars with a wide line.** Where many sides of a line lie over each other, Chromium leaves small holes and notches. We draw the shape that [the SVG specification](https://www.w3.org/TR/SVG2/painting.html#StrokeShape) describes. Of 2,400 random lines whose sides are mostly shorter than the line is wide (`capture_short_sides.mjs`, and with `TINY=1 SEED=9103`, Linux x86-64), 12 have an SSIM below 0.95: 11 of 800 with bevels, the lowest with 0.8146, one of 800 with miters with 0.9429, and none of 800 with round joins. All 12 are closed stars with ten corners. In them we are at most 34 steps away from the exact shape, and Chromium 112 to 221. Nothing tells of them: of the lines that are most like them, 9 of 42 are below 0.95.
- **Corners of a `<rect>` with a thin line.** If a transform makes one side of the line thinner than 1 px, a few pixels at the corners differ, by up to 222 steps. In 60 random ones that are stretched by 1.5 to 20, 48 have such a side. 33 differ by 4 steps or more there, in all of them together 252 pixels by more than 20. The lowest SSIM is 0.9864. The same happens without a stretch if the line is thinner than 1 px: in 60 random ones 66 pixels differ by more than 20, up to 99, with a lowest SSIM of 0.9969. There is no warning.
- **Lines around round shapes.** In 60 random `<rect>`s with round corners 61 pixels differ by more than 20 steps, up to 86, with a lowest SSIM of 0.9992. In 60 circles it is 52 pixels, up to 65, and 0.9985. There is no warning.
- **Square caps on a turned line of about 1 px.** One straight line with square caps differs by up to 37 steps in a turn, with an SSIM of 0.984. The same lines with butt or round caps differ by at most 10 steps. We do not know the reason. Linux x86-64.
- **A curve that turns back at its own end.** If all points of a cubic curve lie on one line and it turns back exactly where it ends, Chromium leaves out the round dot at that turn. We draw it. In 60 random curves on one line every dot that can be seen is there.
- **Thin curves.** Of 3,600 random thin curves on Linux x86-64 (`MORE=1600` with the seeds 5011 to 5013), 30 have an SSIM below 0.95: 15 of 1,200 quadratic ones, the lowest with 0.8919, and 15 of 1,200 arcs, the lowest with 0.8930. No cubic one is below. The differences reach 129 steps in single pixels, where our curve goes through the next pixel. Almost all of these curves lie near a bend where the number of our straight pieces changes, and Chromium's changes elsewhere. Nothing tells of them: a warning for all curves near such a bend was tried, and 550 of the 578 curves that it told of were fine.
- **Thin lines that are stretched a little.** Of 2,400 random lines and curves that are turned and stretched up to the limit of 8/255 px (`STRETCH=8 MORE=1200` with the seeds 5008 and 5009), 11 are below 0.95, the lowest with 0.9131. Of 2,400 with up to 2/255 px (`STRETCH=2`, seeds 5016 and 5017) 10 are, the lowest with 0.8726. No straight one is below. Nothing tells of these either, because nearly all are fine.
- **Straight thin lines** mostly differ by up to 8 steps along their whole length. In one of 1,200 new random ones a pixel at the end differs by 35. Before this was measured, a bound of 1 step was set. It did not hold: 97 of 120 lines had more than 2. We draw the line where it is, and Chromium a little beside it.
- **Ends of thin lines at exactly 45 degrees.** Three icons of Heroicons at 16 px are below an SSIM of 0.95: `chevron-double-right` with 0.9350, `chevron-double-up` with 0.9383 and `arrow-trending-up` with 0.9449. The pixels at the ends of such lines differ by up to 96 steps. Nothing tells of these.
- **Thin lines in a turn** are weaker here than in Chromium. In 67 random lines that are turned, and stretched up to the limit, a line of 0.75 px was up to 27 steps off, and one of 0.5 px up to 18. So Chromium does not take the real width of the line. We do not know what it takes. In 600 other straight lines, stretched by up to 2/255 px, single pixels are up to 59 steps off, and the lowest SSIM is 0.9665. With more stretch the difference grows, so we refuse such lines: at 1.4 to 0.5 the SSIM was 0.9455.
- **Dashes on curves.** Chromium takes a curve for a little shorter than it is, so its dashes lie further along the path, and the more so the longer it is. Our dashes have their exact length. Of 1,200 random dashed curves and circles on Linux x86-64 (`MORE=1200 node pkg/draw/testdata/capture_dashes.mjs` with the seeds 6001 and 6002), 20 have an SSIM below 0.95: 17 of 400 circles, the lowest with 0.8485, 2 of 400 quadratic curves, the lowest with 0.9221, and one of 400 cubic ones with 0.9491. None of the 1,200 with straight sides is below, the lowest with 0.9712.
- **Sharp corners.** Of 1,200 random closed paths in one dash (`MORE=1200 WHOLE=1` with the seed 6003) one is below 0.95, with 0.8677: a line of 2.13 px around a triangle with a very sharp corner. Chromium leaves a gap inside of the corner, also without dashes. It is the difference of the small stars above.
- **Thin lines whose dash begins just at a corner.** With round or square caps the pixel at the corner is up to 64 steps darker in Chromium.
- **Lines that are almost exactly 1 px wide.** The last digit decides whether a line is thin. For 38 transforms with 9 neighbouring widths each, 14 of 342 are on the other side than in Chromium on Linux arm64, all of them within two `f32` of the limit.
- **Dither.** Chromium adds a pattern of 8 by 8 px to gradients. We do not. One gradient differs by up to 2 steps of 255. In a stack of translucent gradients every layer adds the same part of the pattern to a pixel, so the difference grows: after 25 layers with an opacity of 5% it is up to 18 steps in single pixels, and up to 8.7 in the mean of the pattern. Our value lies between the lowest and the highest of the pattern in all 40 stacks.
- **A rounded box with a translucent border.** Chromium blends its background to the nearest step instead of rounding down, so its flat inside can differ by 1 step. This happens only if the corners are round and the border is visible and translucent.
- **Shadows under a transform that stretches.** In a group Chromium cuts them off with a hard edge, and so do we, see [the contract](contracts/display-list.md#pure-scales). On a page of 48 boxes with stretches of up to 50 to 1, half of them in a pure scale, the 36 square boxes differ by at most 1 step, except for two: one with a stretch of 10 to 1 by up to 16 steps in 18 pixels close to the box, for a reason that we do not know, and one with 20 to 1 by 2 steps. The 12 boxes with round corners differ by up to 27.
- **Large blurs of round boxes.** From a blur of 200 px on, Chromium's shadow has seams of up to 39 steps at the borders of its tiles. Ours has none.
- **Shadows with a blur below 12 px at round corners.** Here the outline matters more than the blur. Single pixels differ by up to 63 steps, as at round corners without a shadow.
- **The cut of a shadow along a turned box.** A pixel whose centre is less than 0.02 px from the edge can be on the other side of it. Then it has all of the shadow or none. In most captures this happens to 1 to 4 pixels of a box. For a square that is turned by exactly 45 degrees, where many centres lie on the edge, it was 35.
- **Slim images.** An image that lies inside of one row or one column of pixels covers 1 step less in Chromium than we draw. The same holds for a box.
- **An image moved with its clip.** In the three captures of an image in a clip that is moved by 0.1 and 0.3 px, one pixel differs by up to 3 steps.
- **Clips inside each other.** In one of the 217 captures with boxes, one pixel differs by up to 3 steps, under a transform that turns by 90 degrees. In two of 51 captures about the order, 2 pixels differ by 1 step. There a box ends exactly where the clip begins.
- **Clips whose box ends exactly on a whole number in a transform.** The last digit decides there whether Chromium takes the next number. In 11 of 32 scaled clips it did, all of them at most 14 px wide, and ours never does. This matters only if a drawing begins within 1 unit beside such a clip.
- **What counts as drawn in a clip.** Chromium leaves out a drawing that lies beside the clips, and decides that before layout moves the boxes to whole pixels. The display list only has them after that. In a page a drawing can reach into a clip by a part of a pixel and just touch it in the list. So we draw everything that the list has, and only its maker can leave something out. For the same reason two clips can sometimes become one here and not in Chromium, or the other way round.
- **Pages with boxes between pixels.** `capture_cells.mjs` records 29 small pages, picked from 2,304 random ones because they went wrong in some version of our code. The lists are those of the painter, with `pure_scale` added by hand. 11 of them are equal, and 13 more differ by at most 6 steps. Four have round corners and differ by 11 to 24. In one of these, `1:15,29` with 11 steps, Chromium leaves out an image that we draw, and we do not know why. With a photo instead of the noise it was 21. The last one, `4:9,26`, has no round corners and differs by 14, and its boxes on whole pixels give another picture in Chromium too.
- **The last digit of a clip.** If a side of a clip lies half way between two quarters of a pixel, the last digit decides where it goes, and Chromium's depends on every step of its transforms. A wrong side changes its row by 64 steps. If all sides of the clip are then on whole pixels, its left and right side can change by 32. We compared 12 ways to round nested transforms with recordings, and none was right everywhere. With our rule 265 of 3,601 upper and lower sides that lie exactly on such a middle are wrong, and 651 are without it. They come from up to three nested scales. With a single transform no such side was wrong. The rule has a price: of 3,000 sides that we placed a few steps beside a middle, 257 are wrong, and 160 are without it. These cases are made up, so they do not show how often each kind occurs in real videos. `unsure_clip_steps` tells how much a clip can differ by this. Above 2 steps the painter gives the [warning BV5013](css.md#painting). All these wrong sides were ones that it names. For a box whose four sides all go to whole pixels, with no middle of two quarters in reach, the answer is 0 under any number of transforms: then the exact places do not matter. It takes all open transforms and computes how large the places are on the way, with the absolute value of every number. So moves that cancel each other out count with their size. For one transform a side is unsure within 2 steps of an `f32` of that size, and for two or three within 5, which is from recordings. For `n` transforms beyond that it is a bound and not a measurement, so it also names many sides that are right. One rounding changes a number by at most `u = 1 / 2^24` of it, and `k` of them by at most `k u / (1 - k u)`. We take `k = 8 n`, so eight for each transform: three moves with one sum each (to the place, to the origin and back), a matrix with one product and two sums, and one each for a number of the matrix and of a move. With 1,024 transforms that is 0.00048852 of the size. All this holds as long as every number on the way keeps its 24 binary digits in an `f32`. If one does not, because it is too large or because it is below `1 / 2^126` and not 0, the answer is 255, also if a later scale brings it back to an ordinary size. So 255 can also stand for a clip that is right. An example is the box at (1, 10) of 40 by 10 px in a scale of `2^19`, inside turns of -90 and 90 degrees, inside a scale of `1 / 2^19`: the cosine of 90 degrees is not quite 0 in a computer, and what is left of it becomes 7e-39, which is too small to keep its digits. With `2^18` it does not happen, and neither with the small scale or a turn alone. This is checked in both orders: from the clip outwards, and with the transforms multiplied from the outermost inwards. A square, upright clip with a side on the surface that is too large for an `f32`, under more than one transform, is refused with `TooLarge`. It also counts the straight sides of clips with round corners, which are drawn without the new rule: there 122 of 731 were wrong. `clip-ties.tsv` has 360 cases, recorded with `capture_clip_ties.mjs` on Linux x86-64.
- **Scaled elements with nothing in them.** In Chromium an element that is only scaled uses the clips around it even if it is empty, as long as it has a size and lies in them. A later clip then does not become one with the clip around, see [the contract](contracts/display-list.md#clips-inside-each-other). The display list has nothing for such an element. We measured a clip in an equal clip that ends inside of a pixel, white on black: without the empty element both we and Chromium cover half of the pixel, and with it Chromium covers a quarter, so 64 steps less. That is the most that two clips can differ by.
- **A thin drawing beside a stretched shadow.** In a group the shadow is cut at the box around all drawings. A box of 2 by 280 px that begins 120 px above the shadow should make that box larger, but Chromium still cut the shadow as if it were alone. We do not, and differ by up to 19 steps there. With closer or wider boxes both are the same.
- **Groups and images with an opacity.** In `clips.tsv` one group and two images with an opacity differ by 1 step in 303 to 540 pixels for a reason that we do not know.
- **Plain clips.** Two ways to blend a layer differ by at most 1 step, and Chromium chooses by the clips around it. Our rule for that is in "Opacity". Where it should choose wrongly, the steps add up: 25 layers with an opacity of 1% to 3% on top of each other differ by up to 25 steps on a dark ground.
- **Places in images cut by a clip.** Chromium counts the columns of an image from the edge of a clip that is a box, and we count from the edge of the image. If a place falls exactly between two weights, this can change it. In 2 of 16 captures of scaled images in such clips one column differs, by up to 9 steps.
- **Places in images on large pages.** Where a place in an upright image falls exactly between two weights of the filter, the last digit decides. That digit depends on where the picture stands on the page. For Chromium it is the place in the browser's own tile, as far as the captures show, and for us the place in the frame. So whole rows or columns of a scaled image can differ, and more on noise than on photos. On pages of up to 480 by 360 px it hardly happens: of 410,935 pixels of scaled noise none differs by more than 1 step, and 78 by 1. In the 62 upright cells of `images.png` one column of one cropped image differs, by up to 13 steps. On the page `image-translucent` seven columns differ by 1 step, and none if we count from the tile. We do not, because a frame must not depend on tiles.
- **Last digits in turned images.** Our numbers are more exact than Chromium's. Inside a turned or skewed image 1 or 2 pixels of 100 differ, by 1 step.
- **Copies of copies.** Chromium can make a smaller copy of an image from another copy that it made for an earlier frame. What it shows then depends on what was drawn before. We always start from the image itself.
- **A scaled image that is alone in a backdrop.** If it is the only thing in an element with `backdrop-filter`, or the only thing before it in the same group, Chromium scales it in another way. We did not find how. A smooth image differs by up to 84 steps in single pixels and 1.9 in the mean, and one of noise by up to 123 and 15. There is a [warning](css.md#painting). With a second drawing, on the page itself, or after the element with the backdrop, the image is the same.
- **Backdrops.** An opaque flat background with something on it fills the last pixel of the contents in Chromium, where we draw a part. Nothing of the backdrop can be seen there. With `matrix(0.9, ...)` Chromium's backdrop was one pixel off in 4 of 35 places, and never with `scale(0.9)`, so we do not copy it. An element without any drawing that sticks out of the backdrop makes Chromium's picture of the contents larger. The display list has no such elements.
- **Elements that an animation moves.** While `transform` or `opacity` is animated by CSS, and for elements with `translateZ(0)` or `will-change: transform`, Chromium puts the element on the page as a surface of its own, which rounds in another way. We recorded random stacks of 1 to 8 boxes on Linux x86-64, with and without the animation. A running `transform` animation changes a channel by at most 3 steps, the others by at most 2. This compares Chromium with itself, for plain boxes. In 12 other pages, with 8 translucent circles that have a border, a shadow and a moving scale each, flat areas of our picture are up to 4 steps off, and at most 1 if nothing moves. arm64 rounds in another way. The display list has a [command](#elements-with-a-picture-of-their-own) for such elements, but the painter does not send it yet, so we draw every element as one that is not animated.
- **Repeated images.** With seams in both directions a place can lie exactly between two sixteenths of a pixel, and Chromium then takes the other one in some rows or columns. This changed 61 of 428 upright cells by 3 to 17 steps. 2 of 622 cells with a seam in one direction also differ, by up to 18. The outlines of turned ones differ like those of single images, by up to 29 steps in a few pixels. That was before outlines were cut at the clips around them. Of the 240 cells below two have changed since, from 29 and 9 steps to 5, and now none is more than 13 steps off. Inside of the outline, 149 of 150 turned cells are within 2 steps. The other one, and one of 60 that we looked at before, differ in the whole area by up to 134 steps, with an SSIM of 0.92 and 0.96. Both have a seam in one direction. We do not know why.
- **Smaller copies that Chromium still has.** Chromium keeps the smaller copies of an image, and makes a new one from an old one if it can. That one is a little different from one that is made from the image. So an image that shrinks in a video can depend on the frames before it there. Ours never does.
- **Tiles.** Chromium draws in tiles, and cuts an outline at each border and rounds the height again there. A long edge that is almost level then moves. We measured the upper edge of 48 boxes turned by 0.1 to 2 degrees. Inside one tile it differs by at most 0.03 px. For boxes of 600 px, which cross a border, it is up to 0.19 px near the border and 0.01 px at the end. For one of them, turned by 0.1 degrees, Chromium loses most of a row of pixels after the border. A sheared corner of 800 px differs by up to 18 px of width in one row, which is less than 1/5 px of height. With tiles that are large enough for it, Chromium draws its first two rows 601 and 730 px wide, and we draw 600 and 729 px. The largest differences of two pages below are at such borders too: 90 steps on `shadows`, at a border at x = 256, and 35 on `image-scaled`, at one at y = 256. With the box moved off the border they fall to 68, and from 43 to 10 for a full box in place of the image. Chromium's own pixels change by 57 and 34 then, on Linux arm64. The same holds for a box of 120 px with a radius of 40 px on the layout page `order-clips`, with a border at x = 512 in its corner. One pixel there differs by 84 steps. In Chromium it changes by 84 when the box is moved off the border. Then it differs by 1 step from ours, and the whole box by at most 21. This depends on the browser's tiles and not on the page, so we do not copy it.
- **Lines under a transform that is almost flat.** Under a matrix with a determinant of 0.03 (`matrix(0.6 0.6 0.5 0.55 0 0)`) lines of 2 px are only about 0.05 px wide on the surface where they are narrowest. Six shapes with them have 9.9% less colour than in Chromium, and the `<rect>` 37% less, by up to 47 steps in a pixel. Under `skewX(80)` a line of 0.5 px differs by 3 and 4 steps in three pixels of a flat area. There is no warning.
- **Lines that bend back close to themselves.** One of 141 random shapes under a transform on Linux x86-64 has 3 pixels in a row that Chromium leaves lighter, by up to 104 steps. There a curve of a solid line runs close to another part of the same line. Measured against the shape drawn 16 times larger, we are at most 6 steps away in these pixels, and Chromium up to 104. The SSIM around the shape is above 0.96. There is no warning for this.
- **Curves of small corners.** Single pixels at round corners differ by up to 68 steps of 255. Where a tile border goes through the corner it is more, see "Tiles". A round clip has the same pixels as a round box there. Most of the straight pieces are the same, but where two of them meet inside of a row, Chromium sometimes gives a pixel more or less than the part that they cover. We do not know the rule. It is one for curves: we took the 50 pixels with a difference of more than 8 steps in 12 captures of corners cut by a clip, and gave our straight pieces to a local Chromium on Linux arm64 as a polygon. In 48 of them it then agrees with us, to 8 steps, and in the other two it is closer to us than to its own corner.
- **Upright sides that end inside of a row.** If the upright side of a polygon ends at 1/4 or 1/2 of a row and a slanted side goes on down from there, Chromium fills the pixel there as if the side went on to the end of the row. In a test on Linux arm64 it gives 255 where 205 of 255 are covered. We do not do that. At 3/4 of a row, or with the slanted side above the upright one, Chromium gives the covered part too, to 4 steps.
- **Round corners cut by a clip.** In 330 cases on Linux x86-64, 779 pixels differ by more than 8 steps, and 2,595 did before we cut the curves as Chromium does. The sum of all differences falls by 43%. With 14 more cases from a page, 279 of 344 got better, 60 stayed the same and 5 got worse. These did so by little, except for one where the largest difference went from 17 to 56. That pixel is not next to the clip. What is left is that of all round corners, see "Curves of small corners". It includes single pixels in the column next to a clip at the left or right, by up to 52 steps on Linux arm64. Of 2,304 random small pages 124 come closer to Chromium with this cut and 5 get slightly worse. All five have a clip that is 0.1 to 0.6 px thin. The clearest one has a clip 0.1 px wide with a radius of 3 px, and its largest difference goes from 9 to 17 steps. We do not know the reason.
- **More curves for radii of 66 to 110 px.** The captures do not show clearly where Chromium changes from 4 to 8 curves. The two choices differ by less than 0.05 px in the mean row.
- **Nested turns that cancel each other out.** Images have one filter if the matrix is upright and another if anything is left off its diagonal, however small. The matrices of nested elements have 32 bits here, so a rest that Chromium keeps can be gone. For `rotate(-30deg) rotate(20deg)` inside `rotate(10deg)`, Chromium on Linux x86-64 draws an image as turned, which changes it by up to 22 steps of 255, and we draw it as upright. Matrices of 64 bits would mend this case, but break `rotate(143deg)` inside `rotate(37deg)`, which is upright in both today.

### Compared pages

SSIM is the mean of the worst channel. "Flat" is the largest difference where the 5 by 5 pixels around have one colour in both pictures. The pass lines are 0.985 and 2.

| Page | SSIM | Flat | Largest difference |
| --- | --- | --- | --- |
| rounded-corners | 0.99997 | 0 | 29 |
| gradients | 0.99734 | 0 | 2 |
| transforms | 0.99998 | 0 | 12 |
| transform-nested | 0.99986 | 0 | 40 |
| transform-text | 0.99994 | 0 | 61 |
| text-colours | 0.99987 | 0 | 55 |
| image-fixed | 0.99999 | 0 | 36 |
| image-scaled | 0.99997 | 0 | 35 |
| image-translucent | 0.99999 | 0 | 9 |
| opacity | 0.99998 | 0 | 20 |
| shadows | 0.99951 | 0 | 90 |

Boxes around lines of text have to reach 0.95. The three lines of `transform-text` have 0.9998 (turned by 6 degrees), 0.9997 (scaled by 2) and 0.9999 (moved by 0.4 px). The ten colours of `text-colours` have 0.9996 to 0.9997.

Rounded borders, 58 boxes in `testdata/rings.png`: SSIM is 0.995 or better for each box of 128 by 128 px, and flat areas are equal. No box has the bytes of Chromium in every pixel. Opaque borders of one width from 2 to 20 px differ by at most 13 steps, and by at most 31 if they are turned. Translucent ones of 2 px and more on a background differ by up to 28 steps upright and 50 turned. The lowest are borders of 1 px, where single pixels differ by up to 100: Chromium draws lines of up to 1 px in another way, and we do not copy that yet. A border without one of its sides differs by up to 41 steps.

The picture is from x86-64. On arm64 Chrome draws one box differently: the last one, turned by 0.2 rad with a translucent border of 4 px on an opaque background. There 23 pixels differ by 1 step of 255.

`capture_images.mjs` records 72 cells of 72 by 60 px with small images of noise, which shows every wrong weight. They are scaled by 0.1 to 1.5, turned, skewed, mirrored, cut like `object-fit: cover`, some are 1 px high or wide, and one shrinks past half its size in nine steps. SSIM is 0.9998 or better for each. In all cells together 167 pixels differ by more than 2 steps, on round corners, on the edges of turned images, and in the one column above. A second file has the edges of 600 images that are moved by a part of a pixel, and a third has pixels of 300 images with one colour that are turned. Our blending gives the bytes of Chromium for all of them.

`capture_tiles.mjs` records 240 repeated images of noise on x86-64, each with its own picture. The copies are 2 to 74 px wide, on whole pixels and between them, translucent, scaled, mirrored and turned. SSIM is 0.9995 or better for each. Of the 210 upright ones, 120 of 121 with a seam in one direction are within 2 steps in every pixel, and 76 of 89 with seams in both. The rules come from other captures. We set four limits before we looked at 1,200 new cells, which are these 240 and 960 more:

| Limit | Result |
|---|---|
| Seams in one direction: 98% of the cells within 2 steps | **missed**: 633 of 706, 89.7% |
| Seams in both directions: 70% within 2 steps | 370 of 494, 74.9% |
| At most 1% of all cells above 25 steps | 2 of 1,200 |
| SSIM of 0.95 for at least 99% of all cells | all but one |

The miss is in the turned images, of which 13 of 84 are within 2 steps. 620 of 622 upright ones are. See "Repeated images" under [Known differences](#known-differences).

Chromium on Linux arm64 does not draw images as on x86-64. In the first 60 cells, 11 differ: turned and skewed images by up to 21 steps, and a translucent one by 1. In a stack of 25 translucent images it is up to 9 steps. We draw what x86-64 shows, with the same bytes on every machine.

For 46 single glyphs under 24 transforms, the sum of all differences is at most 0.9% of the glyph's ink. The exception is a turn by 0.0005 away from upright, with 2.3%: there a difference of 1/64 px in an edge can move its height by 1/4 px.

The largest differences are single edge pixels. In `transform-nested` they are along edges that cross a tile border.

## Speed of images

A JPEG of 4000 by 3000 px (4.8 MB) that covers 1920 by 1080. Release build, Linux arm64 with 16 cores, on a busy machine (load 32). The time of the first frame includes the smaller copy. Reading the file takes 92 to 96 ms before that.

| | First frame, 1 thread | Later frames, 1 thread | First, 8 threads | Later, 8 threads |
| --- | --- | --- | --- | --- |
| Still | 56 ms | 38 to 41 ms | 25 ms | 7 to 17 ms |
| Slow zoom | 57 ms | 38 to 39 ms | 30 ms | 7 to 13 ms |
| Turned, larger than half size | 49 ms | 47 ms | 8 ms | 7 to 12 ms |

The whole program takes 73 MB. A frame needs no copy of its bytes: the 8.3 MB are drawn in place.

## Speed of shadows

The shadow of the title card's picture: 640 by 800 px, turned by 2 degrees, a radius of 36 px and a blur of 80 px, on an empty picture of 1920 by 1080. Release build, Linux arm64 with 16 cores, on a busy machine (load 17).

| | 1 thread | 8 threads |
| --- | --- | --- |
| Shadow that moves in each frame | 13 to 14 ms | 2.5 to 7 ms |
| Shadow that stays | 4 to 5 ms | 0.6 to 1 ms |
| The same list without a shadow | 0.1 to 0.2 ms | 0.04 to 0.1 ms |

A shadow is kept for the next frame and used again if the shape, the transform and the blur stay the same. Its colour may change. It is forgotten after a frame without it.

The most work that a list can ask for is the limit of 128 MiB full of shadows. That took 0.3 to 1.7 s with 1 thread and 0.05 to 0.23 s with 8, at a load of 13. The slowest are those with a blur of just under 4 px.

## Speed of paths

The time that a list full of edges takes, at the limit of 134,217,728. Release build, Linux arm64, 1 thread, load 4. The lists take 64 to 131 million, and their time is scaled up to the limit.

| | Time |
| --- | --- |
| 230 paths, each with 64 lines that cross each other over 1,080 rows | 4.2 s |
| 720,000 short lines on 8 rows, which begin and end at different heights | 3.6 s |
| 7,000 lines that cross each other over 1,080 rows | 1.6 s |
| 6,000 lines over 1,000 rows, most of which do not cross | 0.4 s |

A list over the limit is refused after at most 14 ms.

## For the code that writes display lists

For images, the part `from` of `DrawImage` has to lie in the image. Leave out a background that an opaque image fully covers, because it would show as a dark fringe at round corners. Every command of a list is drawn.

The clip of a box with a border and `overflow: hidden` depends on its corners. If one of them is round, take the border box after layout moved it to whole pixels, and give it to `RoundedRect.inside` with the widths of the border. If the border uses it up, nothing inside is drawn. With `left: 10px` and a border of 1 px this is so for a width of 2.1 to 2.4 px. If all corners are square, layout moves the inside to whole pixels by itself, and the same box shows one pixel, which lies on its border. This was not checked on Linux x86-64 yet. In a local Chromium on arm64 no column of 960 boxes with a round corner was different. Only columns were compared there. In 77 other boxes, also on arm64, the rows fit too.

A turn by a multiple of 180 degrees needs exact zeros in its matrix. `sin(pi)` is 1.2e-16 on a computer, which is not 0 in `f32` either, and an image counts as upright only with zeros.

A border on a rounded box is a `FillRing` between the border box and the padding box. Make the padding box with `RoundedRect.inside`. Report the border as unsupported if `RoundedRect.has_ring` says no. Chromium does not paint the background out to the edge of an opaque one, because it would show as a fringe at the corners:

- **Opaque border:** first the background, on the box made smaller by half of the border's width on each side, with radii smaller by the same amount. Then the ring.
- **Translucent border:** first the background on the whole border box, then the ring.
- **Square corners:** the background covers the whole border box, also under an opaque border.

A border of one colour on a box with square corners is drawn in one of three ways. They only differ where its edges lie between two pixels:

- **One side, or an opaque border without all four sides:** a `FillRect` for each side, over the full length of that side. A pixel where two of them end is then covered twice.
- **Four sides of the same width:** a `FillRing` with the exact place of its edges.
- **All others:** also a `FillRing`. Its corners lie on quarters of rows, as those of all outlines do. The drawing sees this from the widths.

So opaque sides of 6, 6, 0 and 3 px are three rectangles, and the same sides in a translucent colour are one ring. An opaque colour can cover itself, and only a pixel at the edge shows that it was filled twice. Two translucent rectangles would show their colour twice in the whole corner where they cross, and in the recordings the corner has the same colour as the sides.

These rules come from recordings of 120 boxes in the same Chromium on Linux arm64, scaled, turned or moved by part of a pixel. `fixtures/layout/border-widths.html` and `border-widths-2.html` have 120 others, recorded on Linux x86-64 and compared for the first time after the rules were fixed. In all 96 upright ones no pixel differs by more than 2 steps of 255. The 24 turned ones differ by up to 14 steps along their edges.

The first rule for round corners also holds for a translucent background and for sides of different widths. Measured on 26 boxes with a background: SSIM is 0.9975 or better below an opaque border and 0.996 or better below a translucent one. Ending the background at the inner edge of the border leaves a seam (down to 0.977), and drawing it out to the outer edge leaves a fringe (down to 0.994).

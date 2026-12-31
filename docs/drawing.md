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

Every command of the display list: solid fills, linear gradients, rounded rectangles, rings, box shadows, transforms, clips, glyphs, lines around glyphs, images, opacity layers, filled paths and lines along paths. These parts are refused with `Unsupported`: a StrokePath with dashes, one that is at most 1 px wide on the surface, paths with `smooth: false`, and a StrokeGlyphs with letters of more than 256 px on the surface.

A transform whose determinant is 0 flattens everything to a line. Nothing is drawn under it, and a clip under it hides everything. This also holds for the transforms inside it, and for transforms that flatten only together, because their numbers become too small for an `f64`. A transform that is almost flat can still colour a few pixels, because heights are rounded to 1/4 px.

## Limits

- **Clips.** All clips that are open at the same point may take 16 MiB for each worker (`MAX_CLIP_BYTES`). A clip takes 32 bytes for each column of the picture, so 136 can be open one inside the other at 3840 columns, and 273 at 1920. More fail with `TooManyClips`. Clips that are closed again do not count.
- **Layers.** Layers that are open at the same point may take 16 MiB for each worker (`MAX_LAYER_BYTES`). A layer takes 128 bytes for each column of the picture, so 34 can be open one inside the other at 3840 columns, and 68 at 1920. More fail with `TooManyLayers`, before anything is drawn. A layer holds only the 32 rows that a worker is drawing, never the whole picture, and rows that its contents do not touch need none. Groups that need no layer do not count, except inside a group with an opacity of 0. An element that is only scaled is a group too.
- **Shadows.** The shadows of one list may take 128 MiB (`MAX_SHADOW_BYTES`), with the memory that is needed while they are made. A shadow needs one byte for each pixel of three pictures: the shape as far as the blur reads it, the result of the first pass, and what can be seen. A large box without round corners needs only one byte for each of its rows and columns. The title card's shadow, on 1920 by 1080, needs about 2.2 MB. Equal shadows count once, and one that cannot be seen needs none. More fail with `TooManyShadows`, before anything is drawn.
- **Filters.** The pictures of the groups with a blur or a drop shadow may take 512 MiB in one list (`MAX_FILTER_BYTES`), with the memory that is needed while they are made. A full one of 1920 by 1080 px takes 8 MB, and three times that for a moment. At most 16 may be inside each other. More fails with `TooManyFilters`.
- **Glyphs.** The visible parts of all glyphs of a picture may take 128 MiB (`MAX_INK_BYTES`), one byte for each pixel. Equal glyphs share theirs. Lines around glyphs count too. Equal ones share theirs within one command, and there all of the different ones may take 128 MiB as well, with the parts outside of the picture. Their outlines also count for the limits of paths. A page of text at 3840 by 2160 takes at most 8 MB, however many letters it has, unless their boxes overlap. More fails with `TooMuchText`.
- **Smaller copies.** The smaller copies of images that one list needs may take 256 MiB (`MAX_COPY_BYTES`). The same copy counts once, and an image that cannot be seen needs none. More fails with `TooManyCopies`. A copy is at most as large as one with half the sides of its image, so four images of 8192 by 8192 px fit. Odd sides are rounded up and a side of 1 px stays, so the copy of another image can be larger, up to twice as large.
- **Paths.** All points of a path, also control points, have to be within 1,048,576 px of the corner of the picture in x and in y (`MAX_REACH`), after the transform. Else the list fails with `TooFar`. The paths of a list may become 1,000,000 straight pieces (`MAX_PIECES`). Every piece counts, also a level one. More fail with `TooManyEdges`. The time for a path depends on the rows that its edges cross. So each edge also counts 16 for each row and 1 for each column that it touches in the picture, and the sum may be 134,217,728 (`MAX_WORK`). More fails with `TooManyRows`. [Speed of paths](#speed-of-paths) has the time for that much. An edge takes 40 bytes. All three limits are checked before anything is drawn. A line along a path counts with its outline: the tips of its miters have to be near enough too, if they are drawn, and the pieces of the outline count while it is made.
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
- **The colour of a gradient** is that at the centre of the pixel. It is interpolated between colours that are multiplied by alpha.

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

`node pkg/draw/testdata/capture_filters.mjs masks` records 106 drawings over noise on Linux x86-64: nine kinds of content under eight gradients, and masks with an opacity, a filter, a clip, a transform or another mask around them or in them. 82 are within 2 steps of 255 in every pixel. The other 24 have a text, a round corner, a turned edge or a gradient, which differ a little also without a mask. The largest difference is 17 steps, at a round clip, and the lowest SSIM is 0.9997.

400 random drawings (`MASKS=1`, seed 4716) were recorded twice, the second time with a clip and an opacity in place of the mask (`CONTROL=1`). The bounds were written down before the recording:

- **The SSIM is at least 0.99.** This holds. The lowest is 0.9994.
- **Drawings that are within 2 steps without the mask** (339) stay within 2 steps with it. **This bound is missed by 46.** 28 are 3 steps off, in at most a few pixels. 11 are up to 9 steps off, in single rows or columns of a scaled image, where a place lies exactly between two weights, as in [Known differences](#known-differences). The last seven are 4 to 6 steps off in up to 10 pixels. We found no rule that is better.

An earlier set (seed 4715) found a mistake: we cut the finished group at the border box, and Chromium cuts each drawing in it. That was up to 20 steps at an edge between two pixels where drawings overlap. So the set above is a new one.

**Where these rules come from.** That a mask multiplies by its alpha, that it covers the border box, and the order of filter, mask and opacity: [CSS Masking 1](https://www.w3.org/TR/css-masking-1/). Read from recordings, each against other forms: that the gradient counts with its dither, that the product is rounded to the nearest of 255, that the group is blended to the nearest step, and that each drawing is cut at the border box.

### Backgrounds in the letters of a text

`background-clip: text` is a [mask](contracts/display-list.md#masks) with the text in it. `node pkg/draw/testdata/capture_filters.mjs letters` records 51 such texts and one plain text over noise on Linux x86-64: five gradients at three angles and two sizes, the text's own colour over it, a background that is moved, and a group, a filter, a clip, a mask or a transform around the element. The bounds were written down before the recording:

- **The SSIM is at least 0.99.** This holds. The lowest is 0.9996.
- **No pixel is more than 40 steps off,** which is the bound for a text. **This is missed by 18 of the 51,** with 58 steps at most. In nearly all of them it is one pixel at the edge of an "o", and the same text without a background is 58 steps off there. So it comes from the letters and not from the mask.

**Where these rules come from.** Read from recordings, each against other forms: that the letters in the mask are black, what is in the mask besides them, the order of background, shadow and text, and that a part of a pixel below one half is not drawn at the edge of the background. The last one was found on arm64 and is the same on x86-64, in 77 rows of numbers.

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

- **The width** that decides: `max(x, y) + min(x, y) / 2`, with `x` and `y` the width times `a` and `b` of the transform, without signs. The same with `c` and `d`, and the larger one counts. All steps are rounded to `f32`. This matters for an icon of 24 px with lines of 1.5 px that is shown at 16 px: that is exactly 1, and a thin line. A line of at most 1 px is not an outline in Chromium. We refuse it for now.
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

### Lines around letters

A StrokeGlyphs draws the outline of each letter as a [wide line](#lines-along-paths), with mitred corners. It differs from a path in this:

- **The place** of a letter is that of DrawGlyphs: a quarter of a pixel along the baseline, and a whole row across it. Without this, text that is scaled by 0.8 was up to a row off.
- **The coverage** gets the contrast of letters, [step 2](fonts.md#step-2-contrast), with the colour of the line. Without it more pixels differ in 78 of 80 cells.
- **A letter that the picture cuts** has the pixels of a whole one. Its curves are not cut at the edge, as those of paths are.
- **A thin line** is a wide one here too. There is no other way of drawing for lines of at most 1 px, as there is for paths.

`capture_text_lines.mjs` records cells of 320 by 160 px on Linux x86-64, with Poppins and PT Serif in two weights. 42 of them are stored and compared by `text_stroke_tests.blood`. The other three sets were recorded after the rules were written. All passed when they were first compared. After that only the rule for cut letters came, for a reason that is not in these cells, and the numbers are those with it.

| Cells | | Lowest SSIM | Flat | Pixels that differ | by more than 40 | by more than 100 | Largest |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Stored ones | 42 | 0.9995 | 0 | 68,128 | 346 | 9 | 196 |
| `7201`: 16 to 200 px, lines from 0.64 px to 0.16 em, scales of 0.8 to 1.2, turns and skews | 240 | 0.9985 | 0 | 339,592 | 822 | 3 | 210 |
| `7202 0.25,0.5,0.75`: thin lines | 240 | 0.9961 | 0 | 257,675 | 889 | 0 | 79 |
| `7203 0.5,1,1.5,2,4,8 stretch`: 0.4 to 2.2 in x and in y, each by itself | 240 | 0.9957 | 0 | 217,617 | 881 | 1 | 120 |

**The miter limit is 4.** With 10 instead, the lowest SSIM of the stored cells falls from 0.9995 to 0.9861, and single pixels in corners are off by 235 steps. In one cell 10 is better: a line of 3 px around the "g" of "Light" differs by 196 steps in one corner with 4. Chromium does not cut this corner off, and we do. We do not know why.

**Where these rules come from.** That the line lies on the middle of the outline is from the [Compatibility Standard](https://compat.spec.whatwg.org/#the-webkit-text-stroke). The mitred corners and the limit of 4 were found by comparing pictures. That the place and the contrast are those of the letters was a guess, and the recordings confirm it.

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
- **Square caps on a turned line of about 1 px.** One straight line with square caps differs by up to 37 steps in a turn, with an SSIM of 0.984. The same lines with butt or round caps differ by at most 10 steps. We do not know the reason. Linux x86-64.
- **A curve that turns back at its own end.** If all points of a cubic curve lie on one line and it turns back exactly where it ends, Chromium leaves out the round dot at that turn. We draw it. In 60 random curves on one line every dot that can be seen is there.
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
- **Repeated images.** With seams in both directions a place can lie exactly between two sixteenths of a pixel, and Chromium then takes the other one in some rows or columns. This changed 61 of 428 upright cells by 3 to 17 steps. 2 of 622 cells with a seam in one direction also differ, by up to 18. The outlines of turned ones differ like those of single images, by up to 29 steps in a few pixels. That was before outlines were cut at the clips around them. Of the 240 cells below two have changed since, from 29 and 9 steps to 5, and now none is more than 13 steps off. Inside of the outline, 149 of 150 turned cells are within 2 steps. The other one, and one of 60 that we looked at before, differ in the whole area by up to 134 steps, with an SSIM of 0.92 and 0.96. Both have a seam in one direction. We do not know why.
- **Smaller copies that Chromium still has.** Chromium keeps the smaller copies of an image, and makes a new one from an old one if it can. That one is a little different from one that is made from the image. So an image that shrinks in a video can depend on the frames before it there. Ours never does.
- **Tiles.** Chromium draws in tiles, and cuts an outline at each border and rounds the height again there. A long edge that is almost level then moves. We measured the upper edge of 48 boxes turned by 0.1 to 2 degrees. Inside one tile it differs by at most 0.03 px. For boxes of 600 px, which cross a border, it is up to 0.19 px near the border and 0.01 px at the end. For one of them, turned by 0.1 degrees, Chromium loses most of a row of pixels after the border. A sheared corner of 800 px differs by up to 18 px of width in one row, which is less than 1/5 px of height. With tiles that are large enough for it, Chromium draws its first two rows 601 and 730 px wide, and we draw 600 and 729 px. The largest differences of two pages below are at such borders too: 90 steps on `shadows`, at a border at x = 256, and 35 on `image-scaled`, at one at y = 256. With the box moved off the border they fall to 68, and from 43 to 10 for a full box in place of the image. Chromium's own pixels change by 57 and 34 then, on Linux arm64. The same holds for a box of 120 px with a radius of 40 px on the layout page `order-clips`, with a border at x = 512 in its corner. One pixel there differs by 84 steps. In Chromium it changes by 84 when the box is moved off the border. Then it differs by 1 step from ours, and the whole box by at most 21. This depends on the browser's tiles and not on the page, so we do not copy it.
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

For 46 single glyphs under 24 transforms, the sum of all differences is at most 0.9% of the glyph's ink. It was up to 2.3% before sizes, the matrix and points between two controls were rounded as in [step 1](fonts.md#step-1-rounding-the-outline):

| Rounded | Sum of all 46 | Pixels off by more than 10 steps |
| --- | --- | --- |
| As before | 25,940 | 426 |
| Sizes and the matrix | 14,734 | 103 |
| Also points between two controls | 12,410 | 31 |

A few glyphs got a little worse. With the sizes and the matrix these were a hyphen turned by 6 degrees (sum 26 to 32), one stretched to twice its width (16 to 29) and one that is skewed (19 to 26). With the points between two controls these were an R in a half turn (125 to 135), one in a quarter turn (184 to 185), and an r at two of its turns by 45 degrees (1,158 to 1,166 and 1,396 to 1,424). The last one has a pixel that is off by 36 steps, the most of all.

On 15 painted pages with text, the largest difference of a pixel was between 20 and 87 steps before the points between two controls were rounded. It is between 5 and 14 now, except for 48 on `fractions`. That pixel lies on the round corner of a box, see "Curves of small corners" above. The texts of this page differ by at most 7 steps.

- **Curves in a zoom** could be further off in single places after the sizes were rounded, because the wrong size used to hide a fault of the curves. The numbers here are from before the points between two controls were rounded, and were not measured again since. In a test film with five lines of text that grow over 90 frames, the straight edges that were wrong in 65 frames are gone, and the pixels that are off by more than 2 steps went from 298,010 to 188,700. But 263 of its 8,280 letters have a place that got worse and is now off by more than 20 steps. These films were compared on Linux arm64:

  | Film | Places that got worse, now above 20 steps | Worst place, before and now |
  | --- | --- | --- |
  | Five growing lines, 90 frames | 286 | 3 and 114, on the round top of a "0" |
  | Turned text, 6 frames | 37 | 1 and 52, under the foot of an "m" |
  | Cards, 90 frames | 8 | 0 and 49 |
  | Growing title, 6 frames | 7 | 1 and 45 |
  | Growing font sizes, 90 frames | 1 | 2 and 33 |
  | List with springs, 6 frames | 1 | 0 and 22 |
- **The hyphens** differ by at most 7 steps in any pixel.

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

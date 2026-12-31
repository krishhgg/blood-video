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

Every command of the display list: solid fills, linear gradients, rounded rectangles, rings, box shadows, transforms, clips, glyphs, images and opacity layers.

A transform whose determinant is 0 flattens everything to a line. Nothing is drawn under it, and a clip under it hides everything. This also holds for the transforms inside it, and for transforms that flatten only together, because their numbers become too small for an `f64`. A transform that is almost flat can still colour a few pixels, because heights are rounded to 1/4 px.

## Limits

- **Clips.** All clips that are open at the same point may take 16 MiB for each worker (`MAX_CLIP_BYTES`). A clip takes 32 bytes for each column of the picture, so 136 can be open one inside the other at 3840 columns, and 273 at 1920. More fail with `TooManyClips`. Clips that are closed again do not count.
- **Layers.** Layers that are open at the same point may take 16 MiB for each worker (`MAX_LAYER_BYTES`). A layer takes 128 bytes for each column of the picture, so 34 can be open one inside the other at 3840 columns, and 68 at 1920. More fail with `TooManyLayers`, before anything is drawn. A layer holds only the 32 rows that a worker is drawing, never the whole picture, and rows that its contents do not touch need none. Groups that need no layer do not count, except inside a group with an opacity of 0. An element that is only scaled is a group too.
- **Shadows.** The shadows of one list may take 128 MiB (`MAX_SHADOW_BYTES`), with the memory that is needed while they are made. A shadow needs one byte for each pixel of three pictures: the shape as far as the blur reads it, the result of the first pass, and what can be seen. A large box without round corners needs only one byte for each of its rows and columns. The title card's shadow, on 1920 by 1080, needs about 2.2 MB. Equal shadows count once, and one that cannot be seen needs none. More fail with `TooManyShadows`, before anything is drawn.
- **Filters.** The pictures of the groups with a blur or a drop shadow may take 512 MiB in one list (`MAX_FILTER_BYTES`), with the memory that is needed while they are made. A full one of 1920 by 1080 px takes 8 MB, and three times that for a moment. The pictures for `backdrop-filter`, and those of a [PushPicture](#elements-with-a-picture-of-their-own) that is turned or lies between two pixels, count too. For these a list may also draw at most 2,097,152 edges and letters again (`MAX_REPEATED`). At most 16 may be inside each other. More fails with `TooManyFilters`.
- **Glyphs.** The visible parts of all glyphs of a picture may take 128 MiB (`MAX_INK_BYTES`), one byte for each pixel. Equal glyphs share theirs. A page of text at 3840 by 2160 takes at most 8 MB, however many letters it has, unless their boxes overlap. More fails with `TooMuchText`.
- **Smaller copies.** The smaller copies of images that one list needs may take 256 MiB (`MAX_COPY_BYTES`). The same copy counts once, and an image that cannot be seen needs none. More fails with `TooManyCopies`. A copy is at most as large as one with half the sides of its image, so four images of 8192 by 8192 px fit. Odd sides are rounded up and a side of 1 px stays, so the copy of another image can be larger, up to twice as large.
- **Images in memory.** The images that one list names may take 1 GiB (`MAX_PICTURE_BYTES`), with 4 bytes for each pixel of the whole file: 129 of 1920 by 1080, or 4 of 8192 by 8192. The same image counts once, and also counts if it cannot be seen. More fails with `TooManyPictures`. From one list to the next, a drawer keeps images and smaller copies up to the limit it was given. Those that were not used for the longest time go first, and `missing_pictures` names what has to be read again. This changes no pixel.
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
- **A curve** becomes 2 straight pieces if it bends less than 3.75 px, 4 below 15.75 px, 8 below 63.75 px, and so on: twice as many from 1/4 px below each power of 4. The bend is `|P0 - 2 P1 + P2|`, taken as the longer of x and y plus half of the shorter. A curve that turns up or down is cut there first. The upper end goes to 1/4 px, and the whole curve moves with it. Then each point between the ends is rounded, from the upper end down. If it lies at least 2 px below the point before it, both not rounded, it goes to the nearest whole row, and moves sideways with the line that comes from the rounded point before it. Else its height goes to 1/4 px, halves up, and it does not move sideways. No point lies below the rounded lower end. This was read from curves that were drawn four times, moved by 1/4 px, and then checked with 64 random ones on Linux arm64: the largest difference fell from 77 to 13 steps, and a limit of 1.9 or 2.1 px instead of 2 fits worse. The limits at 15.75 px fit 48 sheared corners on Linux x86-64 better than 15 or 16. For the larger ones we only have captures of [glyphs](fonts.md), because such a corner is larger than a tile.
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

### Clip paths

[The contract](contracts/display-list.md#clip-paths) has the rule for the CSS property `clip-path`. `node pkg/draw/testdata/capture_filters.mjs clip-paths` records 117 drawings on Linux x86-64: `inset()` with and without round corners, `circle()` and `ellipse()`, on whole pixels and between them, over texts and groups, under a move, two scales and a turn, together with a filter, a mask and an opacity, and with a backdrop inside. The bounds were written down before the recording: an SSIM of at least 0.99, 2 steps for boxes and 40 for round corners.

- **The SSIM is at least 0.99.** This holds. The lowest is 0.9924.
- **63 are within 2 steps in every pixel.** 39 of the others have a round outline, and are up to 29 steps off. Four are turned (up to 4), and four have a text (up to 6, and 47 in one that nothing is cut from).
- **The last 7 have a backdrop inside and are 1.3 times as large.** They miss the bounds, by up to 57 steps along the edges. We did not find the rule.

**A backdrop in a clip path between two pixels.** 400 random drawings without a scale (`BACKDROPS=1 CARDS=inside PATHS=1`, seed 4725) were recorded twice on Linux x86-64, as for the [cards](#backdrops) and with the same bounds. 102 of them have a scaled image that is alone, or an opaque box that covers the backdrop. 19 of these are below 0.99, and such drawings get a warning also without a clip path. None of the other 298 is below 0.99, and the lowest is 0.9951. Six of them have more than 40 steps in single pixels, with 57 at most: a row or a column at an edge, or a letter.

**Where these rules come from.** Filter, clip, mask and opacity in this order: [Filter Effects 1](https://www.w3.org/TR/filter-effects-1/#placement). That a clip path ends what a backdrop sees: the [Backdrop Root](https://drafts.csswg.org/filter-effects-2/#BackdropRoot) of Filter Effects 2. Read from recordings, each against other forms: that the numbers are not rounded, that `circle()` has the edges of a round box, and that with a backdrop inside all pixels that a square outline touches stay whole. The last one was wrong in the first version. We changed it after we had seen this list, so the fresh drawings had to confirm it.

### Elements with a picture of their own

[The contract](contracts/display-list.md#pictures) has the rules for `PushPicture`: an element that Chromium draws once by itself, and then moves as a finished picture, mostly because an animation runs on it. At whole pixels, neither scaled nor turned and in no round clip, it changes no byte. The painter sends it for elements with a running animation, see [css.md](css.md#elements-with-an-animation).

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
- **Dither.** Chromium adds a pattern of 8 by 8 px to gradients. We do not. One gradient differs by up to 2 steps of 255. In a stack of translucent gradients every layer adds the same part of the pattern to a pixel, so the difference grows: after 25 layers with an opacity of 5% it is up to 18 steps in single pixels, and up to 8.7 in the mean of the pattern. Our value lies between the lowest and the highest of the pattern in all 40 stacks.
- **A rounded box with a translucent border.** Chromium blends its background to the nearest step instead of rounding down, so its flat inside can differ by 1 step. This happens only if the corners are round and the border is visible and translucent.
- **Shadows under a transform that stretches.** In a group Chromium cuts them off with a hard edge, and so do we, see [the contract](contracts/display-list.md#pure-scales). On a page of 48 boxes with stretches of up to 50 to 1, half of them in a pure scale, the 36 square boxes differ by at most 1 step, except for two: one with a stretch of 10 to 1 by up to 16 steps in 18 pixels close to the box, for a reason that we do not know, and one with 20 to 1 by 2 steps. The 12 boxes with round corners differ by up to 27.
- **Large blurs of round boxes.** From a blur of 200 px on, Chromium's shadow has seams of up to 39 steps at the borders of its tiles. Ours has none.
- **Shadows with a blur below 12 px at round corners.** Here the outline matters more than the blur. Single pixels differ by up to 63 steps, as at round corners without a shadow.
- **The cut of a shadow along a turned box.** A pixel whose centre is less than 0.02 px from the edge can be on the other side of it. Then it has all of the shadow or none. In most captures this happens to 1 to 4 pixels of a box. For a square that is turned by exactly 45 degrees, where many centres lie on the edge, it was 35.
- **Slim images.** An image that lies inside of one row or one column of pixels covers 1 step less in Chromium than we draw. The same holds for a box.
- **An image moved with its clip.** In the three captures of an image in a clip that is moved by 0.1 and 0.3 px, one pixel differs by up to 3 steps.
- **Clips inside each other.** In one of the 217 captures with boxes, one pixel differs by up to 3 steps, under a transform that turns by 90 degrees. In two of 51 captures about the order, 2 pixels differ by 1 step. There a box ends exactly where the clip begins.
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
- **Repeated images.** With seams in both directions a place can lie exactly between two sixteenths of a pixel, and Chromium then takes the other one in some rows or columns. This changed 61 of 428 upright cells by 3 to 17 steps. 2 of 622 cells with a seam in one direction also differ, by up to 18. The outlines of turned ones differ like those of single images, by up to 29 steps in a few pixels. Inside of the outline, 149 of 150 turned cells are within 2 steps. The other one, and one of 60 that we looked at before, differ in the whole area by up to 134 steps, with an SSIM of 0.92 and 0.96. Both have a seam in one direction. We do not know why.
- **Smaller copies that Chromium still has.** Chromium keeps the smaller copies of an image, and makes a new one from an old one if it can. That one is a little different from one that is made from the image. So an image that shrinks in a video can depend on the frames before it there. Ours never does.
- **Tiles.** Chromium draws in tiles, and cuts an outline at each border and rounds the height again there. A long edge that is almost level then moves. We measured the upper edge of 48 boxes turned by 0.1 to 2 degrees. Inside one tile it differs by at most 0.03 px. For boxes of 600 px, which cross a border, it is up to 0.19 px near the border and 0.01 px at the end. For one of them, turned by 0.1 degrees, Chromium loses most of a row of pixels after the border. A sheared corner of 800 px differs by up to 18 px of width in one row, which is less than 1/5 px of height. With tiles that are large enough for it, Chromium draws its first two rows 601 and 730 px wide, and we draw 600 and 729 px. The largest differences of two pages below are at such borders too: 90 steps on `shadows`, at a border at x = 256, and 35 on `image-scaled`, at one at y = 256. With the box moved off the border they fall to 68, and from 43 to 10 for a full box in place of the image. Chromium's own pixels change by 57 and 34 then, on Linux arm64. This depends on the browser's tiles and not on the page, so we do not copy it.
- **Curves of small corners.** Single pixels at round corners differ by up to 68 steps of 255. Where a tile border goes through the corner it is more, see "Tiles". A round clip has the same pixels as a round box there. Most of the straight pieces are the same, but where two of them meet inside of a row, Chromium sometimes gives a pixel more than the part that they cover. We do not know the rule.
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

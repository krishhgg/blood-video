# DisplayList, version 0

One message holds everything a backend needs to draw one picture. It has no pointers and no frame number, so two frames that look the same have the same bytes. Read [the shared rules](README.md) first. Format name: `BVDL`.

An encoded list never changes. Its identity is the SHA-256 of all its bytes.

| Field | Type | Meaning |
|---|---|---|
| header | 12 bytes | |
| `width`, `height` | `u32`, `u32` | Surface size in pixels, never 0 |
| colour space | `u8` | 1: sRGB |
| alpha | `u8` | 1: premultiplied |
| reserved | `u16` | 0 |
| `resources` | `Resource[]` | |
| `commands` | `Command[]` | |

A `Resource` is a kind (`u8`, 1 image or 2 font), a font face index (`u32`, 0 for images) and the SHA-256 of the asset file (32 bytes). Commands refer to resources by position. List each one once, in the order that commands first use them, and list no others. The reader refuses a table that breaks this.

## Shapes and colour

| Type | Fields, all `f32` |
|---|---|
| `Point` | `x`, `y` |
| `Rect` | `x`, `y`, `width`, `height` |
| `RoundedRect` | `Rect`, then a `Point` of horizontal and vertical radius for top left, top right, bottom right, bottom left |
| `Color` | `r`, `g`, `b`, `a` |
| `Transform` | `a`, `b`, `c`, `d`, `e`, `f`, as in CSS `matrix()` |

The origin is the top left and y points down. Sizes and radii are never negative. On each side, the two radii add up to no more than its length, compared as `f64`. The reader refuses radii that overlap. Use `RoundedRect.reduced` to make them fit. It shrinks all eight by one factor, as CSS does, and is the only place that does this, so equal shapes get equal bytes.

Paths have three more types. A `Segment` begins where the one before it ends:

| `Segment`, `u8` kind | Fields |
|---|---|
| 1 Move | `to: Point` |
| 2 Line | `to: Point` |
| 3 Quad | `control: Point`, `to: Point` |
| 4 Cubic | `first: Point`, `second: Point`, `to: Point` |
| 5 Conic | `control: Point`, `to: Point`, `weight: f32` |
| 6 Close | |

A `Path` is a `Segment[]`. A `Paint` is a `u8` kind and its fields:

| Paint | Fields |
| --- | --- |
| 1 Solid | `color: Color` |
| 2 Linear | `start: Point`, `end: Point`, `spread: u8`, `mix: u8`, `stops: PlainStop[]` |
| 3 Radial | `focus: Point`, `focus_radius: f32`, `centre: Point`, `radius: f32`, `matrix: Transform`, `spread: u8`, `mix: u8`, `stops: PlainStop[]` |

A `PlainStop` is `offset: f32`, `x: f32`, `y: f32`, `z: f32`, `a: f32`. `mix` says what `x`, `y` and `z` are. They are **not** multiplied by alpha, unlike a `Color`. [Gradients](#gradients) has the rules.

Colour channels are sRGB-encoded and already multiplied by alpha, so each is between 0 and `a`. All blending is source-over on these encoded values, as browsers do it. The surface starts fully transparent.

## Commands

A command is a `u16` number, then its fields. Later commands draw over earlier ones.

| Number | Name | Fields |
|---|---|---|
| 1 | PushTransform | `matrix: Transform`, `pure_scale: bool` |
| 2 | PopTransform | |
| 3 | PushClip | `shape: RoundedRect` |
| 4 | PopClip | |
| 5 | PushLayer | `opacity: f32` |
| 6 | PopLayer | |
| 8 | PushGroup | |
| 9 | PushClipPath | `shape: RoundedRect` |
| 10 | PopClipPath | |
| 13 | PushClipOutline | `path: Path`, `rule: u8` |
| 11 | PushPicture | `box: Rect`, `kind: u8`, 1 Layer, 2 Filter or 3 Still |
| 12 | PopPicture | |
| 14 | PushBlend | `mode: u8`, 1 Screen, 2 Multiply, 3 Luminosity, 4 Overlay or 5 Difference, `opacity: f32` |
| 15 | PopBlend | |
| 32 | FillRect | `rect: Rect`, `color: Color` |
| 33 | FillRoundedRect | `shape: RoundedRect`, `color: Color` |
| 34 | FillLinearGradient | `shape: RoundedRect`, `start: Point`, `end: Point`, `stops: Stop[]` |
| 35 | BoxShadow | `shape: RoundedRect`, `offset: Point`, `blur: f32`, `spread: f32`, `color: Color`, `opaque_box: bool` |
| 36 | FillRing | `outer: RoundedRect`, `inner: RoundedRect`, `color: Color` |
| 37 | FillPath | `path: Path`, `rule: u8`, `smooth: bool`, `paint: Paint` |
| 38 | StrokePath | `path: Path`, `width: f32`, `cap: u8`, `join: u8`, `miter_limit: f32`, `dashes: f32[]`, `dash_offset: f32`, `smooth: bool`, `paint: Paint` |
| 39 | FillPaint | `shape: RoundedRect`, `paint: Paint` |
| 40 | FillTiles | `rect: Rect`, `tile: Rect`, `repeat_x: bool`, `repeat_y: bool`, `paint: Paint` |
| 64 | DrawImage | `image: u32`, `from: Rect`, `to: Rect` |
| 65 | TileImage | `image: u32`, `tile: Rect`, `to: Rect`, `repeat_x: bool`, `repeat_y: bool` |
| 66 | PushPattern | `tile: Rect`, `to: Rect` |
| 67 | PopPattern | |
| 96 | DrawGlyphs | `font: u32`, `size: f32`, `color: Color`, `glyphs: Glyph[]` |
| 128 | PushFilter | `functions: Filter[]` |
| 129 | PopFilter | |
| 130 | PushMask | |
| 131 | UseMask | |
| 132 | PopMask | |
| 133 | PushBackdrop | `shape: RoundedRect`, `functions: Filter[]`, `opacity: f32` |
| 134 | PopBackdrop | |

Reserved numbers: 1–31 stacks, 32–63 shapes, 64–95 images and video, 96–127 text, 128–159 filters and effects. The rest are unassigned.

- **Stacks.** Transforms, clips, clip paths, pictures, layers, blend modes, filters, masks, backdrops and patterns share one stack. Each pop must match the last push still open, all pushes are closed at the end, and at most 1024 are open at once.
- **PushTransform** applies to a point before the transforms already on the stack. All shapes, clips included, use the current transform. `pure_scale` says that the element is only scaled, and then what is in it is put together first. [Pure scales](#pure-scales) has the condition and the rule.
- **PushClip** intersects with the clips already open. Its edges are anti-aliased. [drawing.md](../drawing.md#drawing-like-chromium) says how the edges of a clip that is a box are rounded. That depends on whether more than one PushTransform is open, and not on what their product looks like. Chromium loses digits after each transform, and a backend that multiplies them exactly does not. So a side near the middle of two quarters can go the other way, also after moves that cancel each other out. `unsure_clip_steps` says so for any number of open transforms. Two clips that cover a pixel partly either become one clip first, or their coverage is multiplied. [Clips inside each other](#clips-inside-each-other) says which.
- **PushClipPath** and **PushClipOutline**, each up to its **PopClipPath**, cut an element like the CSS property `clip-path`. [Clip paths](#clip-paths) has the rule.
- **PushPicture** and **PopPicture** hold an element that the browser draws as a finished picture and then moves, such as one with a running animation. [Pictures](#pictures) says which elements these are, and what changes.
- **PushBlend** and **PopBlend** hold an element with the CSS property `mix-blend-mode`. [Blend modes](#blend-modes) has the rule.
- **PushLayer** draws its contents to a clear surface, then composites that once with `opacity`, from 0 to 1. The transforms and clips that are open around it hold as for any other command. With an opacity of 1 it changes nothing, not even the rounding. If a layer holds only one FillRect, FillRoundedRect, FillLinearGradient, FillPaint, FillRing, FillPath, StrokePath, FillTiles, DrawImage or TileImage, a backend may give the opacity directly to it. Each of them colours a pixel at most once, so this can only round to another step of 255. DrawGlyphs always needs the layer, because letters can overlap. [drawing.md](../drawing.md#opacity) has the rules of Chromium, which `pkg/draw` follows.
- **PushGroup** draws its contents to a clear surface too, and composites that once, always and without an opacity. PopLayer ends it. The clips that are open around it cover the result once, instead of each drawing in it. If only one drawing can be seen in it, it needs no surface, as with a [pure scale](#pure-scales). A writer sends it for [layers in a round box](#layers-with-repeated-gradients).
- **FillLinearGradient.** A `Stop` is `offset: f32` and `color: Color`. `start` has offset 0 and `end` has offset 1. There are at least two stops, and offsets never decrease. They may be outside 0 to 1. Colours are interpolated premultiplied, and the first and last colours continue outside the stops. If `start` equals `end`, the last colour fills the shape. Else it is the short form of a FillPaint with a Linear paint, `spread` pad and `mix` 2, and has the same bytes.
- **FillPaint** colours the box `shape` with a `Paint`, and with the same edges as a FillRoundedRect. The points and circles of the paint do not depend on `shape`, because CSS counts them from another box than the one it paints if there is a border. [Gradients](#gradients) has the rules.
- **FillTiles** fills the box `rect` with copies of `tile`, each painted with `paint`. `paint` is meant for the copy at `tile`, in the same space. [Repeated gradients](#repeated-gradients) has the rules.
- **BoxShadow** is a CSS outer shadow of the box `shape`. `RoundedRect.outside` gives the shape that is blurred. Nothing is drawn inside `shape` itself, except along its edge if `opaque_box` is true. [Shadows](#shadows) says how it is blurred, and what `opaque_box` means.
- **FillRing** fills what is inside `outer` and outside `inner`, such as a rounded border of one colour. The coverage of a pixel is that of `outer` minus that of `inner`, and never below 0. Subtract first and then blend once, so that no seam shows. No edge of the rectangle of `inner` may lie outside that of `outer`: `inner.x >= outer.x` and `(inner.x - outer.x) + inner.width <= outer.width`, computed as `f64`, and the same for `y` and `height`. Equal edges are allowed, for a side without a border. `inner` may have no width or no height, and then the ring is all of `outer`. Use `RoundedRect.inside` to make `inner` from `outer` and the widths of the border. It is the only place that does this, and the reader accepts every result, also where `f32` cannot hold the exact edge. A width that is negative or not finite is an error. Report the border as unsupported if `RoundedRect.has_ring` says no. That is where a curve runs into the border on the side opposite, for example in a quarter circle. Browsers then paint a shape that no `RoundedRect` has. The curves are not checked: next to a side without a border the inner curve can reach outside the outer one, and the coverage is 0 there.
- **FillPath** fills a path, and **StrokePath** draws a line along it. Each colours a pixel at most once, also where the path crosses itself. [Paths](#paths) says what they mean.
- **DrawImage** scales the part `from`, in image pixels, to `to`. The drawing backend decodes the image to premultiplied sRGB. `from` must lie inside the image. A backend refuses a part that reaches more than 1/64 px outside, and takes less than that as rounding. [Scaling images](#scaling-images) says which colour each pixel gets.
- **TileImage** fills `to` with copies of the whole image, side by side without gaps. `tile` is the place and size of one copy, and all others lie whole tiles away from it, in both directions. It may lie outside of `to`, and `to` often begins left of it or above it. `repeat_x` and `repeat_y` say in which directions there are more copies, and at least one is true. In a direction that does not repeat, `to` lies inside `tile`, and the reader takes up to 1/64 px outside as rounding. Clips, groups and the hash treat the command like a DrawImage whose box is `to`, and it colours a pixel at most once. [Repeated images](#repeated-images) says which colour each pixel gets, and what the limits are. Under a turn or a skew a backend may draw it, but the painter does not send it yet: turned ones [missed a limit](../drawing.md#known-differences).
- **PushPattern** begins one copy of a pattern, and **PopPattern** ends it and fills `to` with copies. [Patterns](#patterns) has the rule.
- **DrawGlyphs.** A `Glyph` is `id: u32`, then the baseline origin `x: f32`, `y: f32`. `size` is pixels per em. Anti-aliasing is greyscale, never subpixel.
- **PushFilter** draws its contents to a clear surface, changes the colours of that surface with its functions, and then composites it once. There is at least one function. [Filters](#filters) has the formulas and the rounding. The transforms and clips that are open around it hold as for any other command.
- **PushMask** begins a mask and **UseMask** its content, and **PopMask** ends both. [Masks](#masks) has the rule.
- **PushBackdrop** changes what lies behind an element, and **PopBackdrop** ends its contents. [Backdrops](#backdrops) has the rule.

## Filters

A `Filter` is a `u8` kind, then its fields:

| Kind | Name | Fields | Meaning |
|---|---|---|---|
| 1 | Brightness | `amount: f32`, at least 0 | red, green and blue times `amount` |
| 2 | Grayscale | `amount: f32`, from 0 to 1 | the matrix of `grayscale()`. 1 is grey, 0 changes nothing |
| 3 | Saturate | `amount: f32`, at least 0 | the matrix of `saturate()`. 0 is grey, 1 changes nothing |
| 4 | Blur | `deviation: f32`, at least 0 | a blur of all four channels |
| 5 | DropShadow | `offset: Point`, `deviation: f32`, at least 0, `color: Color` | a shadow of the alpha of the surface, under it |

They are functions of the CSS property `filter`, in the order of the page. The formulas are those of [Filter Effects 1, "Filter primitive representation"](https://www.w3.org/TR/filter-effects-1/#ShorthandEquivalents), on sRGB-encoded values. The writer limits an amount of `grayscale()` above 1 to 1, as CSS says. It reports every other function.

- **The steps.** The colours of the surface have 8 bits and are multiplied by alpha. Red, green and blue are divided by alpha. Then each function in turn gives new values, which are limited to 0 to 1 and not rounded. At the end they are multiplied by alpha again and rounded once, to the nearest of 255. Alpha stays as it is.
- **Putting it down.** The opacities that belong to the group come first. Then a group whose functions only change colours is blended to the nearest step, `color + round(there * (255 - alpha) / 255)`, like an image that is not upright. One with a blur or a drop shadow rounds like a group without a filter.
- **Blur** is that of [feGaussianBlur](https://www.w3.org/TR/filter-effects-1/#feGaussianBlurElement): three averages in a row, whose size `d = floor(deviation * 3 * sqrt(2 * pi) / 4 + 0.5)` counts in pixels of the surface. If `d` is even, the first two lie half a pixel to different sides, and the third is `d + 1` wide. With `d` of 0 or 1 nothing is blurred. The sums are exact, and are rounded once after the rows and once after the columns, to the nearest of 255. A scale around the filter multiplies the deviation, across and down by itself. Everything outside of the contents is clear.
- **DropShadow** takes the alpha of the surface, blurs it in the same way and moves it. Then it is multiplied by the colour, and the surface is composited over it. Each part of the move goes down to a whole px of the page, and then is scaled. If that is not a whole number of pixels, the two nearest rows or columns are mixed.
- **These two read pixels around their own.** So a clip around the filter cuts only the result, and what lies outside of it or of the picture still shows. The colour functions before and after them are rounded by themselves.
- **They are refused** in a transform that turns, skews or mirrors, with more than 200 pixels of deviation on the surface, and a DropShadow without a blur that moves by parts of a pixel. The writer reports the first.
- **A filter is always a group,** also with one drawing in it, and also with functions that change nothing. The writer sends `grayscale(0)` too, but nothing for `filter: none`.
- **The order in CSS** is filter, then clip, then opacity. So the PushFilter of an element comes inside of its PushTransform and PushLayer, and around everything that the element draws.

## Masks

What is drawn between PushMask and UseMask is the mask, and what is drawn between UseMask and PopMask is its content. Each of the two may use every command, masks and filters too, and closes in itself all that it opens: on the stack UseMask takes the place of its PushMask.

- **The mask counts by its alpha,** and its colours do not matter. It is drawn to a clear surface like anything else, with the rounding and the dither of what is in it. Where nothing is drawn, nothing of the content is seen. So a mask without a drawing hides everything.
- **The rounding.** The content is drawn to a clear surface of its own. Each of its bytes is multiplied by the alpha of the mask, `round(byte * alpha / 255)`. Then it is blended to the nearest step, `color + round(there * (255 - alpha) / 255)`, like a [filter](#filters).
- **CSS.** `mask-image` is one linear gradient over the border box of the element. Chromium also cuts each drawing of the content at that box. So the writer puts a PushClip with the box right after the UseMask, and an edge between two pixels counts twice. The order is filter, then mask, then opacity: the PushMask of an element comes inside of its PushTransform and PushLayer and around its PushFilter.

## Clip paths

PushClipPath cuts everything up to its PopClipPath at `shape`, with the same edges and the same rounding as a PushClip. There are two differences:

- **It is a group for a backdrop.** If a PushBackdrop lies in it, its contents are drawn to a clear surface, and that is cut and composited once. The PushBackdrop sees only what is on that surface. Without a PushBackdrop in it there is no surface, and each drawing is cut by itself, as in a PushClip.
  With one, a `shape` that is square and upright on the surface leaves all pixels whole that it touches, for everything in it. A round one cuts as always. Under a scale Chromium does something else that we did not find. A writer that sends such a list warns: a PushBackdrop in a PushClipPath, under a scale, if a side of `shape` lies between two pixels.
- **What it cuts in CSS.** It cuts everything that is inside of the element, also absolute boxes whose containing block lies further out, and the shadow and the border of the element itself. `overflow` does none of that. So the writer opens and closes it around the whole element, where it opens a PushLayer, and not where it opens the PushClip for `overflow`.

For the writer:

- **The order on one element** is that of [Filter Effects 1](https://www.w3.org/TR/filter-effects-1/#placement): filter, then clip, then mask, then opacity. So the PushClipPath comes inside of the PushTransform, PushLayer and PushMask, and around the PushFilter.
- **The numbers are not rounded.** Layout puts boxes on whole px, but the sides of `inset()` and the centre and radius of `circle()` stay as they are.
- **The shapes.** `inset()`, also with `round`, is a RoundedRect. `circle()` and `ellipse()` are one whose radii are half of its width and height.
- **An outline without an area,** such as `inset(50%)` or an `inset()` whose sides cross, is sent with a width or height of 0. Then nothing is drawn. That is no error.
- **It must not be left out** if a PushBackdrop is in it, also if it cuts nothing.
- `path()`, `url()` and a box name such as `content-box` are errors, each with its name.

**PushClipOutline** is a PushClipPath with a path, for `polygon()`. All of the above holds for it too, except what is said about `shape`.

- **What it leaves.** Each pixel keeps the part that a FillPath with the same `path` and `rule` would cover, under the same transforms. The smallest box around the path, in its own space, cuts like a PushClipPath too. So where a side of this box covers only a part of a pixel, that part counts twice. A subpath that is not closed is closed for this. The path follows the rules of [Paths](#paths), and may have curves.
- **A path that is nothing but one upright box** in its own space is the PushClipPath with this box, and nothing more.
- **`rule`** is 1 for nonzero and 2 for even-odd, as in a FillPath, and as the first word of `polygon()` in CSS. In a polygon that crosses itself, such as a star drawn in one line, nonzero keeps the middle and even-odd leaves it out.
- **Edges on the border between two pixels** cut neither of them, and two parts of a path that meet there leave no seam.
- **A path without an area,** such as a polygon whose points are all on one line, leaves nothing. That is no error. Points are rounded one by one, so three or more on a slanted line can leave a faint trace, as in Chromium. Two or more points are needed for a path. The writer sends a polygon with one point as a PushClipPath with a width and height of 0.
- The path never becomes one clip with another one, as [clips inside each other](#clips-inside-each-other) can. The box around it can, like that of a PushClipPath.

## Pictures

Chromium draws some elements once by themselves, on whole pixels, and then moves the finished picture to its place. Its edges and its turned text look different from those of an element that is drawn where it is.

**Which elements.** The writer sends a PushPicture for an element with one of these, and for no other:

| What the element has | A picture of its own |
|---|---|
| An animation of `opacity`, `filter`, `transform` or `translate`: running, paused, or in its delay, with or without `backwards`. Also if its values are all the same | yes |
| The same after its end, also with `forwards`. Without a duration or with 0 iterations it is at its end | no |
| A transition of one of these, while it runs | yes |
| `will-change` with `opacity`, `filter`, `backdrop-filter`, `transform` or `top`; `backface-visibility: hidden` | yes |
| An animation of `scale` or `rotate`; `will-change` with `scale`, `rotate` or `translate`; a 3D function in `transform`, such as `translateZ(0)` or `translate3d()`; `position: fixed` | only while all its transforms together turn or scale it |
| `will-change` with `right`, `bottom`, `left`, `inset`, `mix-blend-mode`, `offset`, `offset-path`, `offset-position`, `perspective` or `transform-style`, and the `-webkit-` forms of these and of the names above | while its transforms turn or scale it. For one that a transform only moves this is not recorded: then the writer sends no PushPicture, and warns |
| Animations of other properties, such as `background-color`, `width`, `left` or `clip-path`; `opacity` or `filter` without an animation; `perspective`, `transform-style`, `isolation`, `contain` | no |

Each line was recorded with an element that is scaled, and all but the one with `right` also with one that a transform moves by a part of a pixel. An element with `backdrop-filter` has its own command.

**What is drawn.** `box` is the smallest one, in the space of the element, around its border box and all boxes in it. It cuts nothing.

- Every box counts, also an empty one, one with `opacity: 0`, and that of a text. A text is as high as the ascent and the descent of its font, each in whole pixels, whatever the height of its line, and as wide as its advances. Where its ink reaches out of that, on any side, the ink counts, outwards to whole px. The box of a line does not count, and neither does one with `visibility: hidden`.
- A child that is placed against an element further out counts like any other. One that is a picture of its own does not count, with all that is in it.
- The transforms of the boxes count, and an `overflow` cuts what is inside of it.
- A side that lies further out than the border box goes outwards to a whole px.
- A backend adds the drawings that reach out of `box`: a shadow by `spread + 1.5 * blur`, a `blur()` by three deviations. A writer does not count them.
- A box, a ring, a gradient, an image or the start of a text that sticks out of `box` by 1 px or more, after the clips inside, is an error. `box` was too small then.

1. **The picture** has whole pixels: from the left and upper edge of `box`, or of a drawing that reaches out of it, `ceil` of its size on the surface. The size is multiplied with the scale as `f32`, so 25 px in a scale of 1.2 have 31 pixels. It is drawn upright, at the scale that all transforms together have now, and clear where nothing is.
2. **Moved and scaled.** The picture is moved to its exact place like the contents of a [PushBackdrop](#backdrops) between two pixels, in sixteenths. Its outer edges are where they are, so the last pixels can lie outside of `box`. With the kind Filter, pixels that `box` does not touch are left out.
3. **Turned.** The picture is read like a turned image of the same size, also if a text is in it. The weights of its pixels are exact, and only after a half turn they go down to sixteenths. If a part of the picture is not needed, the middle of each pixel decides at all four edges, except for the kind Filter. After a quarter or a half turn this is so if a clip or the edge of the surface leaves out a whole column or row. For other turns, take the box of whole pixels that can be seen of it, 2 px larger on each side, turn that back, and take the box around it in the picture: this is so if that box does not have the whole picture.
4. **With a text** that can be seen, an upright element is drawn where it is, and the edges of the picture cut it once more.
5. **Opaque contents.** If opaque square boxes in one colour or with a gradient leave nothing of the picture free, its last column and row are full: the whole picture gets one colour first, and then everything is drawn on it. That is the colour of the last drawing in one colour that has at least half of the size of the picture, also with round corners or turned. A translucent one is laid over the colour before it. Gradients and images give no colour, and without a colour nothing is filled.
6. **A box alone.** If the last drawing is an opaque square box in one colour that covers the picture, only this box is drawn, whatever lies under it, and also a translucent one if it is the only drawing. A text under it ends this, also if nobody can see it. It lies at its exact place, or, if it is upright, goes up to the nearest whole pixels if the picture begins at a whole one in both directions.
7. **An image alone.** If an image is all that can be seen, whole, without an opacity or a clip in the picture, and scaled by the same factor in both directions, it is drawn straight from the file to its exact place, as without a PushPicture. This does not hold for the kind Filter in a turned element. An image that is scaled unevenly or cut looks different in Chromium too, but we did not find how. It is drawn by the other rules, and the writer has to warn.

For the kind Still, neither 5, 6 nor 7 happens.

**`kind`** says what makes it a picture. The first line that fits counts:

1. **Filter:** `filter` is animated, alone or together with anything else in the table.
2. **Layer:** `opacity` is animated, or the element has a `will-change` that makes it a picture, alone or together with an animation of `transform`, `translate`, `rotate` or `scale`.
3. **Still:** one of these four is animated, and the element's own transform now scales it or turns it, but moves nothing. That is the product of its `translate`, `rotate`, `scale` and `transform`, so `translate(3px) translate(-3px)` moves nothing, and `scale(2) scale(0.5)` does nothing at all. The place of the element, `transform-origin` and the transforms around it do not count.
4. **Layer:** everything else, such as an own transform that does nothing in an element around it that scales.

An `opacity` below 1 or a `filter` that is not animated, and animations of other properties such as `color`, change nothing about that. For a turn that is no half turn, Still and Layer look the same.

**For the writer.** The command comes inside of the PushTransform and the PushLayer of the element, and around all that it draws. PushPicture is no backdrop root. An element that is not in the table gets no command.

`pkg/draw` refuses the command by name for an element that is skewed, mirrored, or scaled more in one direction than in the other, and inside of another picture, of a `blur()`, a `drop-shadow()` or a PushBackdrop that is moved. The writer leaves it out there and warns. It also warns for the kind Filter in a turned element, whose edges are up to 103 of 255 steps off, for the images that rule 7 names, and for opaque images: if images whose files have no alpha channel, alone or together with the opaque square boxes of the element, leave nothing of `box` free, and something else is drawn in it too. A part of an image counts there like a whole one, as with `object-fit: cover`. An image with an opacity or in a round clip does not count. [The numbers](../drawing.md#elements-with-a-picture-of-their-own) are in drawing.md.

## Blend modes

The contents of a PushBlend are drawn to a clear surface, like those of a PushLayer. At its PopBlend that surface is mixed once with what the surface around it has so far, with `mode` and `opacity`, from 0 to 1. The formulas are those of [Compositing 1](https://www.w3.org/TR/compositing-1/#blending). Where there is nothing below, the contents stay as they are. The transforms and clips that are open around it hold as for any other command. There is always a surface, also with one drawing in it.

**What an element mixes with** is what its stacking context has drawn before it, and nothing further out. In a list, that is the surface of the innermost PushLayer with an opacity below 1, PushGroup, PushFilter, PushMask, UseMask, PushBlend or [pure scale](#pure-scales) that is still open, or the page. In CSS more things end it than there are surfaces in a list. So for each element that has such a child in its own stacking context, the writer puts a PushGroup around its contents, with its own background and border in it, if it has one of these and gets no such surface by itself:

| Ends it | Does not end it |
|---|---|
| any value of `transform`, `translate`, `rotate` or `scale` but `none`, also one that does nothing | a box without any of these, `position: relative` without `z-index`, `opacity: 1` |
| `z-index` with a `position`; `position: fixed` and `sticky` | `overflow: hidden`, also with round corners |
| `opacity` below 1, `filter`, `backdrop-filter`, `clip-path`, a mask, an own `mix-blend-mode` | the value `none` of these |
| `isolation: isolate`, `perspective`, `transform-style: preserve-3d` | `backface-visibility: hidden` |
| `contain` with `paint` or `layout` | `contain: size` |
| `will-change` with `transform`, `translate`, `opacity`, `filter`, `clip-path`, `perspective`, `isolation` or `mix-blend-mode` | `will-change` with `left`, `top`, `z-index`, `color`, `contents` or `scroll-position` |
| an animation of `transform`, `opacity` or `filter` | an animation of `color` or `left` |

Each entry was recorded on Linux x86-64. An element without a child with a mode gets no PushGroup for this, so nothing changes for it.

**The page.** The colour of `html`, or that of `body` if `html` has none, belongs to what an element on the page mixes with. Without either there is nothing below, and white comes under the finished page. So the writer sends that colour as the first drawing, and no white in its place.

**The order on one element** is filter, clip path, mask, and then the mode together with the opacity. So PushBlend stands where a PushLayer would, and takes its `opacity`. An element with a mode never gets a PushLayer too.

**In an SVG** fewer things end it, also recorded on Linux x86-64: `opacity` below 1, `filter`, `mask`, `clip-path`, `isolation: isolate`, an own mode, `will-change: opacity` and an animation of `opacity`. A `transform` does not, as an attribute or in `style`, and neither do a plain `<g>`, `<a>`, `<use>`, an inner `<svg>` or the outer `<svg>` itself. So an element in an SVG can mix with what lies behind the whole SVG. A PushTransform for a transform in an SVG is no pure scale, because that would make a group. The mode counts only in `style`: an attribute `mix-blend-mode` does nothing.

**Errors by name,** from the writer: all other modes, `background-blend-mode`, and a mode in an SVG that the writer cannot draw this way. `pkg/draw` refuses a PushBlend inside of a `blur()`, a `drop-shadow()`, a PushBackdrop or a PushPicture, and a PushBackdrop inside of a PushBlend.

## Backdrops

They are elements with the CSS property `backdrop-filter`. What lies behind such an element is changed and put on top of itself, and then the element is drawn over it.

1. **What lies behind it** is all that the surface around it has so far. That surface begins at the innermost PushLayer with an opacity below 1, PushFilter, PushMask, UseMask, PushClipPath or PushBackdrop that is still open, or it is the page. These are the [backdrop roots](https://drafts.csswg.org/filter-effects-2/#BackdropRoot) of Filter Effects 2 that the list has. PushTransform and PushClip are none, also not a [pure scale](#pure-scales), and neither is a PushLayer with an opacity of 1. A writer that opens another kind of group for a reason that is not in CSS needs a mark for it.
2. **The box.** Chromium takes whole pixels: from `floor` of the left and upper edge of `shape` on the surface, `ceil` of its width and height. The page cuts the box, and so do the clips around a group that is the surface. The clips inside that group only cut what is drawn.
3. **The functions** are those of a [filter](#filters), with the same averages and the same rounding. A blur reads nothing outside of the box. It mirrors the pixels at its edges, and those at the edge count twice: `c b a | a b c`. Where the box is cut, it mirrors there.
4. **The result** is cut like by a PushClip with `shape`, moved back to the whole pixel where the box begins. The open clips cut it too. It is drawn once with `opacity`.
5. **The contents** are drawn to a clear surface and composited with `opacity` too, after the result and not together with it. `shape` does not cut them.

- **A group that changes nothing** is still a root, such as `blur(0)`, an opaque mask or `clip-path: inset(0)`. The writer must not leave it out if a PushBackdrop is in it.
- **Between two pixels.** If the box does not begin at a whole pixel, Chromium draws the contents as if it did, and then moves the finished picture.
  - The picture has the whole pixels of the box and of all that sticks out of it. It is clear where nothing is drawn. Where something sticks out, it goes to the next whole px of the space that the PushBackdrop is in.
  - A part `f` of a pixel gives `(k * own + (16 - k) * before) / 16` with `k = floor(16 * (1 - f))`. At its two ends the picture repeats its last pixel, and covers as much of the pixel there as its exact place does. If the surface or an open clip cuts off a whole column or row of the picture, it covers such a pixel fully or not at all: the middle of the pixel decides.
  - The last column and row are left out if `shape` itself does not reach them.
  - Everything is drawn where it is, as in any other group, if a DrawGlyphs in the contents can be seen, or if they are only one square box in one colour that covers `shape`. A DrawGlyphs in a PushBackdrop inside does not count.
  - With such a DrawGlyphs, and without a scale or a round clip, the contents are cut once more at the exact edges of the box and of all that sticks out of it. An edge there counts twice. If a whole column or row is cut off, the middle of the pixel decides here too.
- **Clips whose sides lie between two pixels,** if all of them in the same group are square and upright:
  - They leave all pixels whole that they touch, for the result and for the contents. If they cut off a whole column or row of the contents, and nothing is scaled, the middle of the pixel decides for the contents.
  - In a PushLayer with an opacity below 1 and a PushBackdrop in it, all else is cut too: clips around it and in it leave the share of a pixel that lies inside of them, and not quarters. On a side where what is in the clip ends inside of it or at it, the clip does not cut at all, so an edge that both have counts once.
- **Under a scale** a blur mirrors in another place. Say the part of the box that is not cut goes from `a` to `b`, in pixels from the left edge of the box. Then it is mirrored at `ceil(a * scale)` and `floor(b * scale)`, and in the same way down. Between the box and such a place outside of it everything is clear.
- **The order in CSS** is `opacity`, then `backdrop-filter`. The writer sends one PushBackdrop with the opacity in place of a PushLayer, because a PushLayer around it would be the surface that it reads.

`pkg/draw` refuses the command by name with `drop-shadow()` in it, under a turn, a skew, a mirror or a scale that is not the same in both directions, inside of a `blur()` or a `drop-shadow()`, and inside of another one whose contents are moved as a picture.

## Paths

`pkg/draw` draws FillPath and StrokePath. It refuses lines of at most 1 px on the surface if a transform stretches them. [drawing.md](../drawing.md#thin-lines) says how it measures the width and the stretch.

**The path** has 2 to 65,536 segments. A `Move` begins a subpath. The first segment is a `Move`, and so is each one after a `Close`. No `Move` stands before another `Move` or at the end. The writer leaves such a move out, because nothing is drawn for it, and so equal shapes get equal bytes.

- **Close** joins the end of the subpath to its start, with a join and no caps. A `Line` back to the start leaves two caps and no join.
- **Conic** is `((1-t)² P0 + 2wt(1-t) P1 + t² P2) / ((1-t)² + 2wt(1-t) + t²)`, where `w` is `weight`. With `w = cos(angle / 2)` it is an exact arc of an ellipse, and it stays one under every transform. `weight` is at least 0.5 and below 1. The writer cuts an arc into `ceil(angle / 120°)` equal parts. With a weight of 1 it would be a `Quad`, and the writer sends that. An arc must not be sent as cubic curves: in Chromium 161 on Linux arm64 a filled circle with a radius of 40 px, as a path of two arcs and as one of four cubics (control points at 0.5522847498 of the radius), differs in 308 pixels by up to 78 steps of 255. With radii of 3, 8 and 20 px it is up to 44, 40 and 67.
- **A subpath without a length** is allowed: `Move` and `Close`, or segments whose points are all the same. FillPath draws nothing for it. StrokePath draws its two caps: a circle if they are round, a square along the axes of the path's own space if they are square, and nothing if they are butt.

**FillPath.** `rule` is 1 for nonzero and 2 for even-odd. A subpath that is not closed is closed for the fill.

**StrokePath.**

- `width` is above 0. The writer sends nothing for a width of 0. It is measured before the transforms, so a transform that stretches also stretches the line.
- `cap` is 1 butt, 2 round or 3 square.
- `join` is 1 miter, 2 round or 3 bevel. `theta` is the angle between the two sides of a corner, before the transforms. A miter is drawn if `1 / sin(theta / 2) <= miter_limit`. Else the join is a bevel, and also where the path goes straight back.
- `miter_limit` is at least 1. It is 4 if `join` is not miter, so that equal strokes get equal bytes.
- `dashes` has the lengths of a dash, a gap, the next dash and so on, and then begins again. It is empty for a line without gaps. Else it has an even number of lengths, at most 1,024, none is negative, and their sum is above 0. The writer sends a list with an odd number twice.
- `dash_offset` is how far into the dashes the line begins. It is 0 if there are none. Else `0 <= dash_offset < sum`, where `sum` is taken in `f64` from the first to the last. The writer brings other values into that range, also negative ones. If the `f32` of the result is not below the sum any more, it sends 0. It can even lie above: for the dashes `1, 3 · 2^-25` and an offset of `-2^-27` it is 1.0000001192, and the sum is 1.0000000894.

**Where the dashes lie** is defined by [SVG 2, "Computing the shape of the stroke"](https://www.w3.org/TR/SVG2/painting.html#StrokeShape) (13.5.7), with the four differences below.

- Lengths are measured along the path, before the transforms.
- The pattern begins again at every `Move`, `dash_offset` into it. What was left of a dash or gap at the end of a subpath is lost. For example, two open lines, each 3 units long, with the dashes `2, 2` and no offset are both drawn from 0 to 2. With an offset of 1 both are drawn from 0 to 1. If the pattern went on, the second line would be drawn from 1 to 3 without an offset.
- The side that `Close` draws is a part of the subpath. A dash goes on over the corner where that side begins, and ends at the start of the subpath at the latest.
- Every dash has a cap at both ends, and a join at each corner that it goes over.
- A dash with a length of 0 in `dashes` is only its two caps: a circle if they are round, a square if they are square, and nothing if they are butt.

Chromium differs from that text in four points, and this contract follows Chromium. Each was seen on Linux x86-64 and arm64, in pairs of pictures: one with dashes, and one with the pieces drawn by hand. The cells named here are recorded on x86-64 in `pkg/draw/testdata/dashes.png` and `dashes.tsv`. [drawing.md](../drawing.md#dashes) has the other rules of the drawing.

- **An offset that is just the end of a dash.** The line begins with the gap after it. In the specification it begins with a dash of length 0, which would be a dot with round caps. Cells "ends, an offset of a gap" and "dots, at the offset".
- **The square of a dash of length 0** lies along the axes of the path's own space, like that of a subpath without a length. In the specification it is turned with the path. Cells "dots, slanted".
- **Dashes that meet at the start of a closed subpath.** If one ends there and another one begins there, they are one piece with a join. In the specification they are two dashes with caps. Cells "closed, over the start".
- **One dash over all of a path that is only one box**, with its sides along the axes of its space, stays closed. In the specification it has two ends at the start, and every other closed path has them in Chromium too. Cells "closed, all in one dash" for the box, and "whole, …" for the others.

**`smooth`** is true for edges as all other shapes have them. It is false for `shape-rendering: crispEdges`. How such edges are drawn is not decided yet, so a writer reports them, and a backend refuses `smooth: false`. The field is there already because the fields of a command cannot change later.

A backend can have a limit for how far points reach on the surface, and must report a path beyond it. That of `pkg/draw` is in [drawing.md](../drawing.md#limits).

## Gradients

A Linear or Radial paint gives each pixel a colour by a number `t` at its centre, in the space of the path or box, before the open transforms.

- **Linear.** `t` is 0 at `start` and 1 at `end`, and the same along each line at a right angle to the way between them: `t = ((P - start) · (end - start)) / |end - start|²`.
- **Radial.** `matrix` leads from the space of the two circles to that of the path or box. For each `t` there is a circle with the centre `focus + t (centre - focus)` and the radius `focus_radius + t (radius - focus_radius)`. A point has the largest `t` whose circle goes through it with a radius of at least 0. A point without such a circle is not painted.
  - The focus lies **on** the circle if `|centre - focus|` and `|radius - focus_radius|` differ by at most `m / 2^21`, taken in `f64`, where `m` is the largest absolute value of the six numbers of the two circles. Then they count as equal, whatever the last digits are: all circles touch in one point, and the points on their common tangent and beyond it are not painted. A writer can calculate the numbers in any way that is exact to an `f32`.
  - `pkg/draw` refuses a focus that is not on the circle, but where the two differ by less than 1/20 of `|radius - focus_radius|`. That is our own choice. `focus_place` in `pkg/contract` tells both apart for backends and writers.
- **`spread`** is 1 pad, 2 reflect or 3 repeat. With pad the colour of the first stop goes on before it, and that of the last stop after it. Repeat takes `t - floor(t)`. Reflect goes back and forth: with `k = t - 2 floor(t / 2)` it takes `k`, or `2 - k` if `k` is above 1.
- **`stops`.** There are 2 to 1,024. Offsets are from 0 to 1 and never decrease. At an offset that several stops share, the last one of them counts.
- **`mix`** says what `x`, `y` and `z` of the stops are, and how the two stops around `t` are mixed:

| `mix` | `x`, `y`, `z` | Mixed | For |
| --- | --- | --- | --- |
| 1 Plain | Red, green and blue, sRGB-encoded, from 0 to 1 | All four numbers as they are | SVG |
| 2 Premultiplied | The same, but any finite numbers | Multiplied by alpha first. The result is divided by the mixed alpha. | CSS `in srgb`, and CSS without a space if all colours have an old form |
| 3 Oklab | `L` (0 is black, 1 is white), `a` and `b` of Oklab, any finite numbers | As 2 | CSS `in oklab`, and CSS without a space if a colour has a newer form |
| 4 PlainOklab | As 3 | As 1 | SVG if a colour has a newer form |

An old form is a name, `#f00`, `rgb()`, `hsl()` or `hwb()`. A newer one is `oklch()`, `color()` and all others.

**Why there are two for Oklab.** As soon as one stop of an SVG gradient has a newer form, Chromium mixes in Oklab, but does not multiply by alpha first. 200 random gradients of this kind were within 1.31 steps of 255 of `mix` 4. As `mix` 3 they would be up to 93 steps off, and as `mix` 1 up to 117 (Linux arm64).

**The colour of a pixel** is made in this order, and nothing is rounded before the end:

1. Mix the stops at `t`, as the table says. Where the mixed alpha is 0, the pixel is clear.
2. For `mix` 3 and 4: with `p = L + 0.3963377773761749 a + 0.2158037573099136 b`, `q = L - 0.1055613458156586 a - 0.0638541728258133 b` and `r = L - 0.0894841775298119 a - 1.2914855480194092 b`, the linear light is
   - red `4.076741636075958 p³ - 3.307711539258062 q³ + 0.2309699031821045 r³`,
   - green `-1.268437973285032 p³ + 2.6097573492876887 q³ - 0.34131937600265727 r³`,
   - blue `-0.004196076138675557 p³ - 0.7034186179359363 q³ + 1.7076146940746117 r³`.

   These are the matrices of [CSS Color 4](https://www.w3.org/TR/css-color-4/#color-conversion-code), multiplied together. Then each channel `v` is encoded: `12.92 v` up to 0.0031308, and `1.055 v^(1/2.4) - 0.055` above.
3. Cut red, green and blue to 0 to 1, each by itself. A writer never cuts the stops: a colour outside of sRGB is mixed as it is, and cut first it would be up to 167 steps off (Linux arm64).
4. Multiply by alpha, and round once to the nearest step of 255, halves up.

**Refused stops.** For `mix` 3 and 4, a backend refuses a stop that lies outside of sRGB if one of its `p`, `q` and `r` is closer to 0 than 0.1. Chromium mixes from a colour a little beside such a stop, by a rule that we do not know. The limit is our own choice, and 0.1 is a round value with room: where we saw a difference above 2 steps, the number was at most 0.02. "Outside" means an encoded channel below -0.001 or above 1.001. `is_unsure_stop` in `pkg/contract` says it for backends and writers, so that a writer can report the colour with its place in the source. No colour of sRGB is refused, and none of the 286 colours of Tailwind 4.

**How exact.** Before the rounding, each channel has to be within 1/100 step of 255 of these formulas. So a backend can be one step off only where the exact value is that close to the middle between two steps. `pkg/draw` calculates in `f64`, only with `+ - * /` and square roots in a fixed order, without a mathematics library and without fused steps. So it has the same bytes on every machine. `srgb_encoded` in `pkg/contract` is that curve. For a channel from 0 to 1 its error is below 1.1e-13. That is measured, with a bound for the parts of the two series that are left out, and it is not a full proof of the rounding. `oklab_light` has the matrices. Writers that convert colours use them too.

The reader refuses an alpha outside 0 to 1, with `mix` 1 also such a colour, a negative radius, `start` equal to `end`, two equal circles, two circles with a radius of 0, and a `matrix` whose determinant is 0 in `f64`. The writer resolves these cases.

**Gradients of SVG.** `paint_of` in `pkg/svg` does it for a gradient whose attributes are found, so that no writer needs its own rules:

- **`gradientUnits` and `gradientTransform`** go into `start` and `end` of a linear gradient, with `end` moved so that the lines of equal colour stay at a right angle. Those of a radial gradient go into `matrix`, because a stretched circle is no circle.
- **Opacity** of a stop, a fill or a stroke is multiplied into `a`.
- **Offsets** are cut to 0 to 1, and raised to the one before if they are below it.
- **One stop** is Solid.
- **A gradient without a length** is Solid: a linear one whose ends are equal, and a radial one whose two radii are 0 and whose focus is the centre. With pad it has the last colour, as [SVG 2](https://www.w3.org/TR/SVG2/pservers.html) says. With reflect and repeat SVG 2 says the last colour too, but Chromium shows the mean over `t` from 0 to 1, and so do we. Each sRGB-encoded channel and alpha have their own mean, and are multiplied after that. This holds for `mix` 4 too. The channels are not cut before the mean, and below 0 the curve is mirrored.
- **The colour after the `url()`**, or nothing if there is none, is painted if the determinant of the transform is 0, or if `gradientUnits` is `objectBoundingBox` and the box of the shape has no width or no height. This holds whatever the stops are.
- **Nothing is painted**, even with a colour after the `url()`, for two radii of 0 with a focus that is not the centre, and without stops.
- **Reported, not sent:** a focus almost on the circle, as above, with the advice to move `fx` and `fy` inward, two equal circles, `color-interpolation: linearRGB`, and a refused stop, as above.

**Gradients of CSS.** The writer turns them into a paint like this:

- **Colours** go to the space of the mix without being cut, except that the lightness of `oklab()` and `oklch()` is cut to 0 to 1, as in Chromium, and `opacity` of the element is not in them. A component that is `none` takes the value of the stop next to it. A stop between two others can need two stops at one place for that.
- **Places outside of 0 to 1.** Without repeating, `start` and `end` of a linear gradient move out to the first and the last stop. A radial one has no colour before 0. If its first stops lie there, it begins at 0 with the mixed colour of that place. Two things about that colour were measured with 80 gradients of each form on Linux arm64, all within 1.3 steps of 255. If the CSS names no space, it is mixed in sRGB, multiplied by alpha, also where the rest of the gradient is mixed in Oklab. With `in oklab` it is mixed in Oklab. And without a named space, all colours count for the space of the rest, except the last one below 0.
- **Repeating** is `spread` 3. Then `start` and `end`, or the two radii, are the places of the first and the last stop. If that is before 0 for a circle, both move out by the same number of whole lengths.
- **`radial-gradient`** has `focus` equal to `centre`. An ellipse is a circle with a `matrix`.
- **Without a length,** as Chromium shows them: a `linear-gradient` whose stops are all at one place has a hard change there. The last colour alone is seen for a `repeating-linear-gradient` like that, and for a `radial-gradient` with a size of 0 in one or both directions. A `repeating-radial-gradient` with a size of 0 has the mean colour.
- **Reported, not sent:** `conic-gradient`, another space than sRGB and Oklab, a refused stop, as above, a tile that [cannot be drawn yet](#repeated-gradients), and a place alone between two colours, as in `red, 25%, blue`. There Chromium's colours are not those of the formula in the specification.

### Repeated gradients

A FillTiles is a CSS gradient with a `background-size`. The pixels of the surface do not show the gradient itself: it is drawn once into a small picture, and that picture is repeated. This holds under every open transform that only scales and moves.

1. **The picture** of a tile has `max(1, ceil(f32(width * sx)))` by `max(1, ceil(f32(height * sy)))` pixels, where `sx` and `sy` are the scales of the open transforms as `f32`. So a tile of 25 px at a scale of 0.6 has 16 pixels, because the product is a little above 15 in `f32`. Pixel `i` has the colour of the paint at `tile.x + (i + 1/2) * width / pixels`, and the same in the other direction. It follows the rules above and is rounded to steps of 255, multiplied by alpha.
2. **The place.** The centre of each pixel of the surface goes back through the transforms to a place in the picture. The colour is mixed from the four pixels around that place, with exact weights, and each channel is rounded once, halves up. After the last pixel of the picture comes the first one again.
3. **On pixels.** If a direction of the picture starts within 0.0001 px of a pixel and has the size of the pixels to one part in 1,000,000, its weights are exactly 0 and 1. These two limits are our own choice.
4. **A last digit of Chromium.** If one direction lies on pixels and the other one does not, some copies show the last row or column of the picture in place of their first one. For copy `k`, counted from the first copy that reaches the box, and a side of `n` pixels, that is so exactly if `f32(f32(k * n) * f32(1 / n)) < k`. With `n` = 55 these are the copies 1, 2, 4 and 8, and with `n` = 20 there are none.
5. **The edges** are those of a FillRect of `rect`. A round box is a PushClip of its shape around the FillTiles. Chromium also multiplies the coverage of the two. With more than one layer it needs [a group](#layers-with-repeated-gradients).

**Limits.** All numbers are finite, and `tile` has a width and a height above 0. At least one direction repeats. In each direction that does, at most 1,048,576 copies fit between the start of `tile` and either side of `rect`. In one that does not, `rect` reaches at most 1/64 px out of `tile`. The reader refuses anything else. Both numbers are limits of this contract and not measured.

**A writer** sends a FillPaint if one copy covers the box in both directions, because Chromium then colours each pixel by itself. If a side of the tile and of its box differ by at most half a pixel, the tile takes the size of the box. Its gradient is stretched with it, and its place is counted with the old size.

**Refused by a backend, so a writer reports them:**

- a gradient that repeats in one direction only,
- a transform that turns, skews or mirrors,
- a hard edge that lies exactly on a pixel of the picture. There the last digit decides which of the two colours it gets, and we have no rule for that. "Exactly" is within 1/100,000 of the way that the place on the gradient goes across the picture (`sqrt(x² + y²)` of the ways in the two directions), plus the rounding of the numbers in the list. This is our own choice. It is taken along the gradient, so a tile can be as long as it likes in the other direction. The edge can lie beside a pixel at one scale and on it at another, so only the drawing knows. An edge at 1, 2 or 4 px, an even size of the tile, or two stops a little apart help.

  Drawn are only the edges that were recorded, and they all had the colour after the edge: a linear gradient straight to the right or to the bottom that begins where the tile does, with `spread` pad and `mix` 2 or 3, an edge at 1, 2 or 4 px from the start of the tile, a side of the tile with an even number of px from 8 to 64, and a picture with 1/4 to 3 times as many pixels on that side. These are 1,060 combinations, and `pkg/draw/testdata/tile_edges.tsv` has each of them. This is a list and not a rule. In other gradients 258 of 1,500 such edges had the colour before.

### Layers with repeated gradients

Chromium applies the round corners of an element once to all layers of its background, if one of them is a repeated gradient. Those of a parent that clips are applied to each layer. And where several translucent layers cross, single pixels can differ from Chromium. `needs_of_tiles` in `pkg/contract` says what a writer does. It gets the element's own shape and its layers from the lowest to the highest, with a background colour as a FillRect.

| Answer | When | What the writer sends |
|---|---|---|
| `Nothing` | no layer repeats, or none of the rows below fits. Single pixels can still be up to 3 steps away, and [drawing.md](../drawing.md#repeated-gradients) lists that | each layer by itself, in the PushClip for the box if one is needed |
| `Warning` | a square box, three or more layers, and a translucent gradient among them | the same, and it warns |
| `Group` | a round box and two or more layers | PushClip, PushGroup, all layers with square shapes, PopLayer, PopClip |
| `GroupAndWarning` | the same, with a translucent gradient among the layers | the same group, and it warns |

The warning says that single pixels where the layers cross can differ by a few steps of 255. Fewer layers or opaque colours avoid it, and in a box with two layers also no `border-radius`.

A background colour is a layer, unless it is completely clear. A gradient is translucent if a stop has an alpha between 0 and 1, or if two neighbouring stops at different places have different alphas. The lines of a usual grid, `#ccc 1px, transparent 1px`, are opaque with holes, and not translucent. [drawing.md](../drawing.md#repeated-gradients) has the measurements.

## Pure scales

`pure_scale` says a fact about the page. It is true exactly if the product of the element's own transform functions has `b = c = e = f = 0` and is not the identity. The place of the element and its `transform-origin` do not matter for this, although they are in `matrix`.

| True | False |
| --- | --- |
| `scale(1.2)`, `scale(1.2, 1)`, `scale(0)` | `scale(1)`, `scale(2) scale(0.5)` |
| `scaleX(-1)`, `matrix(1.2, 0, 0, 1.2, 0, 0)` | `translate(5px) scale(1.2)`, any other move |
| `scale(1.2) scale(0.9)`, `scale(1.2) translate(0px)` | all other turns, and skews |
| `rotate(180deg)`, which is `scale(-1)` | |

An element with `left`, `top` or another origin, or in another transform, has the same value as without. `pure_scale` is false for every SVG element, also for a root `<svg>` with a CSS scale. An HTML element around it follows the table. The half turn is measured in `fixtures/layout/pure-scales.html`: at a clip between two pixels Chromium gives it the pixels of `scaleX(-1)`, and not those of a box without a transform. A message with `pure_scale: true` and a `b` or `c` that is not 0, or with `a = d = 1`, is refused. A move in the matrix is allowed.

**What a backend does.** From this PushTransform to its PopTransform everything is a group: it is drawn to a clear surface, and that is then composited once, with an opacity of 1. The clips that are open around the element cover the result once, instead of each drawing. So a background and a border that end at such a clip inside of a pixel leave no seam there. This also holds without a clip around, because the steps of 255 are rounded in another way. A group in which only one drawing can be seen, and no transform, clip or layer is opened, needs no surface of its own. That drawing keeps its transform, also for the colours of a gradient.

**How far shadows reach in a group.** This holds for a pure scale, for a PushGroup and for a PushLayer with an opacity below 1. The surface of the group is the box around the drawings in it, and what lies outside is cut off. A BoxShadow counts there with the box of its shape, moved by the offset and made larger by `spread + 1.5 * blur` on each side. The sides of this box go outwards to whole numbers in the space of the shadow, and once more to whole pixels after the transform. This second time a side that reaches less than 0.001 px into a pixel does not count for that pixel: it often lies exactly between two, and the numbers of the list are only `f32`. The [deviation](#shadows) is the same in all directions, so after a transform that stretches, a shadow can reach further than this. Then it ends there with a hard edge, unless something else makes the surface larger. Without a group nothing is cut off.

## Clips inside each other

Two clips that both cover half of the same pixel can leave half or a quarter of it. Every backend follows these rules, which come from captures of Chromium (`pkg/draw/testdata/clips.tsv`).

**A clip becomes one with the clip directly around it** if all of this holds:

1. Both are boxes, or one is a box that contains the whole rectangle of the other one, round corners included. Equal sides count as contained.
2. No PushTransform was opened between them and is still open. One that does nothing, or only moves by whole pixels, counts too.
3. No PushLayer with an opacity below 1 was opened between them and is still open. One with an opacity of 1 does not matter.
4. Nothing was drawn between them that uses the outer clip, see below.

The two shapes are intersected in their own space, before any transform and any rounding. Two boxes give the box that they share, which is empty if they do not meet. A box and a rounded rectangle give the rounded rectangle. The result can become one with the next clip inside it. Only the last shape is placed on the surface and rounded. The four sides of the result are kept as `f64`: written back as `x` and `width` in `f32`, an edge can move by 1 step. Whether one shape contains the other is compared on the right and the lower side after rounding both to `f32`.

**All other clips multiply their coverage,** each rounded by itself: `(a * b + 127) / 255`, rounded down.

**A drawing uses the clips** that are open around it if its box shares an area with them. The box of the drawing is not rounded, and is taken in its own space. The clips and the frame count there as boxes too, together as the box that they share. At each PushTransform this box is taken again from the one before, and not once from the product of all transforms: it becomes the smallest upright box around it in the new space, **and then its sides go outwards to whole numbers of that space**. So a drawing up to 1 unit beside a clip can still use it. A side that is less than 0.0001 beyond a whole number stays there, because the numbers of the list are only `f32`. Without a PushTransform nothing is rounded. After a turn by 45 degrees and one back the box is larger than the clip. These details matter:

- Here a group is a layer with an opacity below 1 or a [pure scale](#pure-scales).
- A FillRect, FillRoundedRect or FillRing with an alpha byte of 0 only uses the clips around the innermost group that it is in, and none without a group. Text, shadows, gradients, images and paths always count.
- A shadow reaches `spread + 1.5 * blur` beyond the box, moved by its offset. Text has the box around its glyphs.
- FillPath has the smallest upright box around its curves, not around their control points. The ends and the turning points of **every** part count, also those of a subpath that is only a `Move` and a `Close`. Only a path whose whole box has no width or no height shares no area with a clip.
- StrokePath has the box that FillPath would have, larger on every side by `width / 2 * f`. `f` is the largest of 1, `sqrt(2)` if the caps are square, and `miter_limit` if the joins are miters. The caps count also if every subpath is closed, and the miter limit also if there is no corner. Only for a path of one `Move` and one `Line` the miter limit does not count.
- Inside a group a PushClip counts like a drawing, also if nothing is drawn in it, but it only uses the clips around that group.
- Nothing in a layer with an opacity below 0.0004 counts.
- If clips became one, a drawing inside the inner one uses only that one clip and those around it, and not the outer one by itself. So the outer one can still become one with a later clip. But if a group is open between a clip and the drawing, all clips around that group are used.

A clip stays used until it is popped.

## Scaling images

Every backend scales images in this way. It is what Chromium does, as far as its output shows. All values are premultiplied bytes, and all four channels are treated alike.

`f32(...)` means rounded to the nearest `f32`. Everything else is computed in `f64`, without fused operations. The product `a b c d e f` of all open transforms is `f64` too: `X = a x + c y + e` and `Y = b x + d y + f`.

1. **The cut.** Round `from` outwards to whole pixels, and keep it inside the image. It begins at `left`, `top` and has the sides `w` and `h`. Nothing outside it is read, so a cropped image does not show its neighbours at the edge.
2. **The transform from image pixels to the surface.** First that from `from` to `to`: `sx = f32(to.width / from.width)` and `tx = to.x - from.x * sx`, and the same for `sy` and `ty`. Then its product with the open transforms: `A = a sx`, `B = b sx`, `C = c sy`, `D = d sy`, `E = a tx + c ty + e`, `F = b tx + d ty + f`.
3. **The size on the surface**, in whole pixels, also when the image is turned or skewed: `W = floor(w * sqrt(A² + B²) + 0.5)` and `H = floor(h * sqrt(C² + D²) + 0.5)`. If one of them is 0, nothing is drawn.
4. **The level.** Take the largest whole number `L`, from 0, for which `ceil(w / 2^L) >= W` and `ceil(h / 2^L) >= H`. Do not go beyond the first `L` at which both sides are 1. At exactly 1/2 of an even side `L` is 1, and at 1/4 of a side that 4 divides it is 2.
5. **The smaller copy**, if `L` is above 0. Its sides are `cw = ceil(w / 2^L)` and `ch = ceil(h / 2^L)`. Make it from the cut:
   - Halve both sides `k` times, where `k` is the largest whole number with `w * h >= 4^k * cw * ch`. A side `n` becomes `floor(n / 2)`, but 1 stays 1. A new pixel `i` takes the old pixels `2i` and `2i + 1` with weights 1 and 1 if `n` is even, and `2i`, `2i + 1` and `2i + 2` with weights 1, 2 and 1 if `n` is odd. On a side of 1 it takes the only pixel. Multiply the weights of both directions, add everything up, divide by the sum of the weights once, and round down. Do this after each halving.
   - If the size is then not yet that of the copy, stretch it once. The centre of new pixel `i` lies at `(i + 1/2) * old / new - 1/2`, counted in old pixels. Mix the four old pixels around it with exact weights in both directions, and round once to the nearest whole number, halves up. A place beyond the last pixel takes the last pixel.
6. **The way back.** With `det = A D - B C`, let `p = f32(D / det)`, `q = f32(-B / det)`, `r = f32(-C / det)`, `s = f32(A / det)`, and then `u = f32(-(E p + F r))` and `v = f32(-(E q + F s))`. If `L` is above 0, move and scale this to the copy: with `kx = cw / w` and `ky = ch / h`, `p = f32(p kx)`, `r = f32(r kx)`, `u = f32((u - left) kx)`, `q = f32(q ky)`, `s = f32(s ky)`, `v = f32((v - top) ky)`.
7. **The colour of the pixel** in column `X` and row `Y` of the surface. `(U, V)` is its place, where the centre of the first pixel of the image or of the copy is at 0. Keep `U` in `left..left + w - 1` and `V` in `top..top + h - 1`, or in `0..cw - 1` and `0..ch - 1` in a copy. The colour is a mix of the four pixels around.
   - **Upright images** have `q = 0` and `r = 0`. Mirrored ones and those turned by 180 degrees count too. `X0` is the first column that the image covers in this row, without clips. `U = f32(f32(p (X0 + 1/2)) + u) + p (X - X0) - 1/2` and `V = f32(f32(s (Y + 1/2)) + v) - 1/2`. Round `U` and `V` down to 1/16, which gives the weights `m` and `n` in sixteenths. Add up the four pixels with weights `(16 - m)(16 - n)`, `m(16 - n)`, `(16 - m)n` and `mn`, divide by 256 and round down.
   - **All others**, however small the turn: `U = p (X + 1/2) + r (Y + 1/2) + u - 1/2` and `V = q (X + 1/2) + s (Y + 1/2) + v - 1/2`. Mix with these exact weights, first across and then down, and round once to the nearest whole number, halves up.
8. **The edges** of the image are those of a FillRect of `to`. A pixel with a coverage of 0 keeps its bytes.

**The level jumps.** An image that shrinks slowly is suddenly read from a copy with half its size. One of 101 px does that when it gets below 51.5 px. Its fine detail changes in that frame. Browsers show the same jump, so we keep it.

### Repeated images

A TileImage follows the steps above with `from` as the whole image and one copy as `to`, except for this:

- **The copy to count from.** In a direction that repeats, it is the copy in which `to` begins, not `tile` itself: its start is `t + floor((b + q - t) / n) * n`, where `t` and `n` are the start and size of `tile` and `b` is the start of `to`. A copy that ends there only by rounding does not count: `q` is `0.001 min(1, l, 1 / s)` px, where `l` is the length of `to` and `s` is the length of 1 px on the surface, in this direction. So it can be seen neither in a narrow box nor under a large scale, and the copy always reaches into `to`. If the direction has a seam and the surface can show nothing before some place further inside `to`, count from the copy at that place. To find the place, take the corners of the surface through the inverse of the open transforms. So the offsets are small numbers, and `f32` is exact enough for them.
- **Seams.** A direction has a seam if two copies meet inside `to`, more than `q` from its sides. A direction without a seam is read like a DrawImage: `U` or `V` stays between the first and the last pixel.
- **The size on the surface** in step 3 comes from `tile.width` and `tile.height` and the open transforms, not from `sx` and `sy`.
- **The place in a copy.** In a direction with a seam, `U` or `V` is not kept inside but becomes the remainder of the division by the side of the image, or of the smaller copy. This is the mathematical remainder, `U - floor(U / side) * side`, so it is never negative. `U` and `V` are often below 0, already in the left half of the first pixel. The pixel after the last one is the first one again.
- **Weights of upright images.** With a seam in exactly one direction they are exact, and each channel is rounded once to the nearest whole number, halves up, as for turned images. With seams in both directions, or in none, they are in sixteenths, rounded down, as in step 7. The rounding to 1/16 comes before the remainder, and a place less than 1/10,000 of a sixteenth below one counts as on it.

**Limits.** All numbers are finite, and `tile` has a width and a height above 0. In each direction that repeats, at most 1,048,576 copies fit between the start of `tile` and either side of `to`. The reader refuses a list beyond that as malformed, and also one that breaks the rules for `repeat_x` and `repeat_y`. Within the limit, the rounding of `f64` moves the start of a copy by far less than the `f32` numbers of the list do. The work for a pixel does not depend on the number of copies. A copy that is less than half a pixel wide or high on the surface is not drawn, as in step 3.

A `background-repeat: space` leaves gaps between the copies. This command cannot say that.

## Patterns

A PushPattern is an SVG `<pattern>` that fills a rectangle. What is drawn between it and its PopPattern is one copy, and it may use every command except PushBackdrop, DrawImage and TileImage. Twenty images in a pattern, drawn like images elsewhere, were up to 69 steps of 255 away from Chromium, and the reason is not known.

1. **The picture.** One copy is drawn once, to a clear surface of its own. It is upright there, and is cut off at `tile`. The sides of this surface are those of `tile` times the length of 1 px on the surface around it, `sqrt(a*a + b*b)` across and `sqrt(c*c + d*d)` down for the open transforms, each rounded up to whole pixels. So the copy is stretched a little to fill them. This length is rounded to an `f32` first, and so is its product with the side, before that is rounded up. So 50 px at a scale of 1.1 are 55 pixels.
2. **The copies.** They fill `to`, side by side without gaps, in both directions, and `tile` is the place of one of them. `to` has the edges of a FillRect. Clips around the pattern cut only this result, not the picture.
3. **The colour of a pixel** comes from the four pixels of the picture around the place of its centre, as for a TileImage with a seam in both directions, and the pixel after the last one is the first one again. But the weights are always exact, also if the pattern is upright, and each channel is rounded once to the nearest whole number.

The third step differs from TileImage because Chromium does. Of 160 random patterns that were recorded on Linux x86-64, 159 miss the limit with weights in sixteenths, and 21 with exact ones. [drawing.md](../drawing.md#patterns) has the limit, and where the rules come from.

`tile` has a width and a height above 0, and there are at most as many copies as for a TileImage. A backend refuses a picture with a side of more than 32,768 pixels. It has one limit for the memory of all pictures of a frame, also for patterns in patterns. A pattern colours a pixel at most once, but needs its own layer in a group with an opacity.

Only rectangles can be filled for now. Whether another shape cuts the copies like a clip or like a mask is not measured yet.

## Shadows

Every backend blurs shadows in this way. It is what Chromium does, as far as its output shows. "The surface" is the picture, and `a b c d e f` is the product of all open transforms, as for images. `near(v)` is `floor(v + 1/2)`, and every coverage is a byte. All numbers are `f64`, without fused operations.

1. **The shape.** Move `shape` by `offset`, and move each side out by `spread`, or in if that is negative. `RoundedRect.outside` does this, and fails if a number of the result does not fit an `f32`. If no width or no height is left, there is no shadow. A corner with a radius of 0 stays square. With a spread `s` above 0 a radius `r` becomes `r + s` if `r >= s`, else `r + s (1 - (1 - r/s)³ (1 - c³))`. `c` is the same for both radii of a corner: `min(1, 2 min(rx / width, ry / height))`, with the size of `shape`. So a circle stays a circle. This is the [outset-adjusted border radius](https://drafts.csswg.org/css-borders-4/#outset-adjusted-border-radius) of the draft of CSS Borders 4. CSS Backgrounds 3 has the same without `c`, and Chromium does not do that. With a negative spread a radius becomes `max(r + s, 0)`. Then `RoundedRect.reduced` applies.
2. **The deviation** in surface pixels is `σ = min(128, blur / 2 * sqrt(sqrt(a² + b²) * sqrt(c² + d²)))`. It is the same in all directions, also under a transform that stretches in one direction only.
3. **The method.** `N = ceil(6 σ)` and `H = floor(N / 2)`. The transform is upright if `b` and `c` are exactly 0, or `a` and `d`. In an upright shape the four sides on the surface are first rounded to 1/4096 px, because `f32` cannot hold most of them, and then to whole pixels with `near`. The rounding to 1/4096 px also comes first wherever steps 5 and 7 ask for whole pixels of an upright shape, for its size there, and for which centres lie inside of it. The outlines of fills do not have it. Take each direction on its own: `n` is the size of the box in whole pixels, and `m` is how many of its two sides `near` has moved into the shape: 0, 1 or 2. A side that was on a whole pixel has not moved.
   - **Step 4** applies if `blur` is above 0, the transform is upright, all corners of the shape are square, and in both directions `m <= H` and `n > 2 H + 2 - 2 m`.
   - **Steps 5 and 6** apply in all other cases.

   The two differ by a few steps of 255. So the picture jumps if a box shrinks past the limit, and it also changes a little with `m` while a box moves slowly.
4. **A large square shape.** The coverage is `near(across * down / 255)`. `across` depends on the column only, and `down` on the row in the same way. `Q(t)` is 0 up to -3/2, `(t + 3/2)³ / 6` up to -1/2, `1/2 + 3t/4 - t³/3` up to 1/2, `1 - (3/2 - t)³ / 6` up to 3/2, and then 1. `i` counts pixels from the first one of the box, which has `i = 0`.
   - **If `m` is 0, or `N` is even and `m` is 1:** `E(d)` is 1 for `d >= max(H - 1, 0)`, 0 for `d < H - N`, and else `Q((d + 1/2) / (2 σ))`. The value is `ceil(255 (E(i) + E(n - 1 - i) - 1))`, or 0 if that is below 0.00003 before it is rounded.
   - **Else** the blur is not symmetric. It is that of a small box of `M = 2 H + 3 - 2 m` pixels, in which one pixel is repeated. Take `j = i` for `i < H + 2 - m`, `j = i - n + M` for the last `H - m` pixels and those after the box, and `j = H + 2 - m` in between. With `v = j + H + 1/2 - 3 σ` the value is `floor(255 (Q(v / (2 σ)) - Q((v - M + N - 2 H) / (2 σ))))`.
   - **The middle** of a direction begins `H + 2 - m` pixels after the start of the box and ends `H - m` pixels before its end. Where the middles of both directions meet, the coverage is 255.
5. **The coverage of any other shape** is that of a fill, with these exceptions:
   - The sides of an upright shape with a round corner are moved outwards to whole pixels, and the radii stay as they are, if `σ >= 1/3` and there is room for the blur. There is room if, in each direction, the size of the shape before that, rounded up, is at least `2 R + 2` plus the radii at both ends. Of two corners at one end the larger radius counts, rounded up. All of this is measured on the surface. `R` is how far the blur reaches, from step 6.
   - An upright square shape with `σ > 0` is rounded like a turned one: its upper and lower ends go to 1/4 px and not to 1/256 px. This does not hold if it is small. It is small if it touches at most 32 columns, and at most 1024 pixels once that number of columns is rounded up to a multiple of 4.
6. **The blur.** What is outside of the picture is blurred too, and its shadow can reach into the picture. Each of the two passes ends with one rounding to a byte, halves up.
   - **`σ < 1/3`:** no blur, `R = 0`.
   - **`σ < 2`:** first down, then across. The weights are `W(k) = I(|k|, t) / S` with `t = σ²`, the modified Bessel function `I(n, t) = sum over m of (t/2)^(2m+n) / (m! (m+n)!)`, and `S` its sum over all whole `k`. `R` is 1, or larger as long as `W(R) >= 0.01`. Divide the weights from `-R` to `R` by their sum.
   - **Else:** first across, then down. Each pass is three averages in a row. With `d = floor(σ * 3 sqrt(2 π) / 4 + 1/2)` they are `d` pixels wide, all three if `d` is odd. If `d` is even, the last one has `d + 1`, and the first two are half a pixel off in opposite directions, so that the blur stays symmetric. `R` is half of the three widths together less 3. Add up without rounding between the averages. The byte is `(sum * w + 2^31) >> 32`, where `w` is `2^32` divided by the product of the three widths, rounded to the nearest whole number.
7. **The cut along the box.** The shadow ends at the edge of `shape`. If `opaque_box` is true, it goes on under that edge and ends at a smaller box: each side of `shape` is 1 px further inside, in the box's own space and before all transforms, and each radius is `max(r - 1, 0)`. `RoundedRect.reduced` then makes the radii fit the smaller box. This matters for a quarter circle: a box of 10 by 10 px with one corner of 10 px gives 8 by 8 px with a corner of 8 and not 9. If `shape` is at most 2 px wide or high, nothing is cut. If all corners of `shape` itself are square, the coverage is 0 in every pixel whose centre lies inside the box where it ends, without a smooth edge. The corners of an upright box are taken as in step 3. Those of a turned or skewed one are rounded down to 1/64 px, and the place 1/128 px to the right of the centre decides. Else it is `near(k (255 - h) / 255)`, where `h` is the coverage of a fill of the box where it ends, also if no round corner is left there.
8. **The colour** is blended with this coverage like that of a fill, after the clips.

With `blur: 0`, `offset` 0 and `spread` 0 there is nothing to see, and nothing is drawn.

**`opaque_box`** says a fact about the page: the box is filled with one opaque colour right after its shadows. It is true exactly if the `background-color` of the element has an alpha of 255 after rounding to a byte. So 0.999 is opaque and 0.998 is not.

- These do not change it: `background-clip`, borders, padding, round corners, an image or a gradient over the colour, `opacity` of the element or around it, `overflow` and inset shadows.
- An image, a gradient or an opaque border without such a colour is not enough.
- All outer shadows of an element have the same value.

It matters where the box covers a pixel only partly. With the shadow under it, that pixel is a mix of the box and its shadow. Without, the ground shines through as a light line.

## Not decided

- The pixel difference allowed between backends. The first two backends need to settle this.
- Variable font axes. The text work needs to add them before it uses a variable font.

The golden file is `display.bin`, a title card that uses every command. Its hash is pinned in the tests.

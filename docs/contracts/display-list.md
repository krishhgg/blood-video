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

Colour channels are sRGB-encoded and already multiplied by alpha, so each is between 0 and `a`. All blending is source-over on these encoded values, as browsers do it. The surface starts fully transparent.

## Commands

A command is a `u16` number, then its fields. Later commands draw over earlier ones.

| Number | Name | Fields |
|---|---|---|
| 1 | PushTransform | `matrix: Transform` |
| 2 | PopTransform | |
| 3 | PushClip | `shape: RoundedRect` |
| 4 | PopClip | |
| 5 | PushLayer | `opacity: f32` |
| 6 | PopLayer | |
| 32 | FillRect | `rect: Rect`, `color: Color` |
| 33 | FillRoundedRect | `shape: RoundedRect`, `color: Color` |
| 34 | FillLinearGradient | `shape: RoundedRect`, `start: Point`, `end: Point`, `stops: Stop[]` |
| 35 | BoxShadow | `shape: RoundedRect`, `offset: Point`, `blur: f32`, `spread: f32`, `color: Color` |
| 36 | FillRing | `outer: RoundedRect`, `inner: RoundedRect`, `color: Color` |
| 64 | DrawImage | `image: u32`, `from: Rect`, `to: Rect` |
| 96 | DrawGlyphs | `font: u32`, `size: f32`, `color: Color`, `glyphs: Glyph[]` |

Reserved numbers: 1–31 stacks, 32–63 shapes, 64–95 images and video, 96–127 text, 128–159 filters and effects. The rest are unassigned.

- **Stacks.** Transforms, clips and layers share one stack. Each pop must match the last push still open, all pushes are closed at the end, and at most 1024 are open at once.
- **PushTransform** applies to a point before the transforms already on the stack. All shapes, clips included, use the current transform.
- **PushClip** intersects with the clips already open. Its edges are anti-aliased. [drawing.md](../drawing.md#drawing-like-chromium) says how the edges of a clip that is a box are rounded.
- **PushLayer** draws its contents to a clear surface, then composites that once with `opacity`, from 0 to 1. The transforms and clips that are open around it hold as for any other command. With an opacity of 1 it changes nothing, not even the rounding. If a layer holds only one FillRect, FillRoundedRect, FillLinearGradient, FillRing or DrawImage, a backend may give the opacity directly to it. Each of them colours a pixel at most once, so this can only round to another step of 255. DrawGlyphs always needs the layer, because letters can overlap. [drawing.md](../drawing.md#opacity) has the rules of Chromium, which `pkg/draw` follows.
- **FillLinearGradient.** A `Stop` is `offset: f32` and `color: Color`. `start` has offset 0 and `end` has offset 1. There are at least two stops, and offsets never decrease. They may be outside 0 to 1. Colours are interpolated premultiplied, and the first and last colours continue outside the stops. If `start` equals `end`, the last colour fills the shape.
- **BoxShadow** is a CSS outer shadow. The Gaussian's standard deviation is half of `blur`. Nothing is drawn inside `shape` itself.
- **FillRing** fills what is inside `outer` and outside `inner`, such as a rounded border of one colour. The coverage of a pixel is that of `outer` minus that of `inner`, and never below 0. Subtract first and then blend once, so that no seam shows. No edge of the rectangle of `inner` may lie outside that of `outer`: `inner.x >= outer.x` and `(inner.x - outer.x) + inner.width <= outer.width`, computed as `f64`, and the same for `y` and `height`. Equal edges are allowed, for a side without a border. `inner` may have no width or no height, and then the ring is all of `outer`. Use `RoundedRect.inside` to make `inner` from `outer` and the widths of the border. It is the only place that does this, and the reader accepts every result, also where `f32` cannot hold the exact edge. A width that is negative or not finite is an error. Report the border as unsupported if `RoundedRect.has_ring` says no. That is where a curve runs into the border on the side opposite, for example in a quarter circle. Browsers then paint a shape that no `RoundedRect` has. The curves are not checked: next to a side without a border the inner curve can reach outside the outer one, and the coverage is 0 there.
- **DrawImage** scales the part `from`, in image pixels, to `to`. The drawing backend decodes the image to premultiplied sRGB. `from` must lie inside the image. A backend refuses a part that reaches more than 1/64 px outside, and takes less than that as rounding. [Scaling images](#scaling-images) says which colour each pixel gets.
- **DrawGlyphs.** A `Glyph` is `id: u32`, then the baseline origin `x: f32`, `y: f32`. `size` is pixels per em. Anti-aliasing is greyscale, never subpixel.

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

## Not decided

- The pixel difference allowed between backends. The first two backends need to settle this.
- Variable font axes. The text work needs to add them before it uses a variable font.

The golden file is `display.bin`, a title card that uses every command. Its hash is pinned in the tests.

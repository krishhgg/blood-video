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
- **PushClip** intersects with the clips already open. Its edges are anti-aliased.
- **PushLayer** draws its contents to a clear surface, then composites that once with `opacity`, from 0 to 1.
- **FillLinearGradient.** A `Stop` is `offset: f32` and `color: Color`. `start` has offset 0 and `end` has offset 1. There are at least two stops, and offsets never decrease. They may be outside 0 to 1. Colours are interpolated premultiplied, and the first and last colours continue outside the stops. If `start` equals `end`, the last colour fills the shape.
- **BoxShadow** is a CSS outer shadow. The Gaussian's standard deviation is half of `blur`. Nothing is drawn inside `shape` itself.
- **FillRing** fills what is inside `outer` and outside `inner`, such as a rounded border of one colour. The coverage of a pixel is that of `outer` minus that of `inner`, and never below 0. Subtract first and then blend once, so that no seam shows. No edge of the rectangle of `inner` may lie outside that of `outer`: `inner.x >= outer.x` and `(inner.x - outer.x) + inner.width <= outer.width`, computed as `f64`, and the same for `y` and `height`. Equal edges are allowed, for a side without a border. `inner` may have no width or no height, and then the ring is all of `outer`. Use `RoundedRect.inside` to make `inner` from `outer` and the widths of the border. It is the only place that does this, and the reader accepts every result, also where `f32` cannot hold the exact edge. A width that is negative or not finite is an error. Report the border as unsupported if `RoundedRect.has_ring` says no. That is where a curve runs into the border on the side opposite, for example in a quarter circle. Browsers then paint a shape that no `RoundedRect` has. The curves are not checked: next to a side without a border the inner curve can reach outside the outer one, and the coverage is 0 there.
- **DrawImage** scales the part `from`, in image pixels, to `to`. The drawing backend decodes the image to premultiplied sRGB.
- **DrawGlyphs.** A `Glyph` is `id: u32`, then the baseline origin `x: f32`, `y: f32`. `size` is pixels per em. Anti-aliasing is greyscale, never subpixel.

## Not decided

- The image scaling filter, and the pixel difference allowed between backends. The first two backends need to settle these.
- Variable font axes. The text work needs to add them before it uses a variable font.

The golden file is `display.bin`, a title card that uses every command. Its hash is pinned in the tests.

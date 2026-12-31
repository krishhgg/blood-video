# Reading SVG shapes

`pkg/svg` turns path data, lists of points and the basic shapes into segments. It does not draw. `pkg/scene` uses it for the shapes of an [inline `<svg>`](css.md#inline-svg).

```blood
let path = bvideo.svg.parse_path("M4 12a8 8 0 0116 0z")?     // segments, and where the first mistake is
let box = bvideo.svg.rect(2.0, 2.0, 20.0, 12.0, .Some(3.0), .None)
```

Also `circle`, `ellipse`, `line`, `polyline` and `polygon`. The segments are `Move`, `Line`, `Quad`, `Cubic`, `Conic` and `Close`, with `f32` points that are always finite. Relative commands, `H`, `V`, `S` and `T` are resolved. A `Move` that draws nothing is left out, but a line of no length stays, because it has a cap. A path has at most 65,536 segments, and the data at most 4 MiB. More than that fails with `TooLong` and is never cut off. Both are checked before memory is taken for it.

## Mistakes

A path with a mistake is drawn up to the segment before it, as SVG 2 says, and `problem` gives the byte where it is. The caller has to report it. A list of `points` with something that is not a number draws nothing, as in Chromium. If only the last `y` is missing, the rest is drawn. Both have a `problem` too.

We follow Chrome Headless Shell 161 where it differs from the grammar:

- A comma may stand before a command: `M0 0,L10 0`.
- An exponent above 38 is a mistake, also in `0e39`, and so is a number that does not fit an `f32`.
- `5e` at the end of the data, `5em` and `5ex` are the number 5 and then a mistake.

`pkg/svg/testdata/capture_lengths.mjs` records Chromium's length of 1,500 random paths, half of them damaged. All of ours have the same length, to 0.005 units and 0.05%. The file is from Linux arm64. On Linux x86-64 1,498 of the 1,500 lengths are the same, and two differ by 0.001.

## Arcs

An arc becomes conics, which are exact ellipses: as few equal parts of at most 120 degrees as possible, because Chromium cuts it there. Only `parts_of` in `arc.blood` knows this rule. `weight` is the cosine of half of the angle of a part, at least 0.5 and below 1. If an arc is so flat that the nearest `f32` is 1, it becomes a `Quad`.

All machines get the same bits. The numbers come from `+ - * /`, square roots, and `std.f64.sin_cos` and `std.f64.atan2`, which use nothing else. A test holds the bits. On arm64, a release build of these two has no fused multiply-add.

## Known differences from Chromium

- **Numbers.** We take the nearest `f32`. Chromium often does not: of 4,000 random numbers with three decimals, 552 are another `f32`, by at most 2 steps. With six to eight decimals it is at most 3 steps. This only shows where the last digit decides.
- **Points on arcs** can differ in the last digit too. Chromium itself differs there between arm64 and x86-64.

## `mix-blend-mode` in an `<svg>`

In the `style` of a shape, a `<g>`, a `<text>`, an `<image>` or an inner `<svg>`, with the modes that [boxes](css.md) have too. The element mixes with what is painted before it, also with what lies behind the whole `<svg>`. An opacity, a `clip-path` or a mode on an element around it ends that, and a `transform` does not. [The display list](contracts/display-list.md#blend-modes) has the rules and where they come from. `pkg/scene/testdata/svg-blends-expected.md` has what we expected of a whole page, and the result.

These are errors: other modes (BV2002); a mode on a `<tspan>` or on a shape in a `<clipPath>`, and `isolation: isolate` (BV2001); a mode in a `<pattern>`, or in an element with `blur()`, `drop-shadow()` or `backdrop-filter` (BV5010).

## HTML in an `<svg>`: `<foreignObject>`

From SVG 2, 12.4. The HTML is laid out in a box of the `width` and `height` of the element, and drawn in its place among the shapes.

- **Place:** `x` and `y` count like `left` and `top` of a box in HTML, and not like a transform. All transforms around the element, and the `viewBox`, are around that box.
- **Size:** if `width` or `height` is missing, 0 or negative, nothing is drawn. In an `<svg>` with a `viewBox`, percentages refer to that.
- **Edge:** what goes over it is cut off, unless the element has `overflow: visible`.
- Absolute boxes in it refer to the element. A `z-index` in it does not go over a shape that comes later.
- HTML in an `<svg>` that is not in a `<foreignObject>` is an error (BV3020). Chromium does not draw it.

**Where this comes from:** recordings on Linux x86-64. In 184 drawings the element has the same bytes as a `<div>` with the same place and transform beside it. `pkg/scene/testdata/foreign-expected.md` has what we expected before, what was wrong in it, and the first recording, which missed its line because of the `<div>` beside it. How a `width` between two steps of 1/64 px is rounded could not be seen in any cell. We cut it off.

These are errors (BV3020), because they are not recorded:

- a turn, a skew, a mirror, or a stretch in one direction, on the element or on anything around it;
- an opacity, a `mix-blend-mode`, a filter or a `clip-path` on the element itself, and an opacity or a `mix-blend-mode` on a `<g>` around it. A `clip-path` on a `<g>` around it works;
- `mix-blend-mode` and `backdrop-filter` in the HTML inside;
- a `<foreignObject>` in a `<pattern>` or a `<clipPath>`;
- a place or a size in percent in an `<svg>` without a `viewBox`.

The levels inside and outside count together for the limit of nested levels.

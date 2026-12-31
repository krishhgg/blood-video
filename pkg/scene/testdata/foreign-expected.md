# `<foreignObject>` in an inline `<svg>`: expectation and pass line, before the recording on x86-64

Written on 30 Dec 2026, and changed once: 16 drawings on Linux arm64 (`SEED=1`), which were only there to try the script, showed that our first expectation for A was wrong. We had expected `moved`. No drawing of the recording below had been made then. Judge: Chromium on Linux x86-64, one run, judged once. If a line is missed, we stop and say so.
Sources: SVG 2, 12.4 (embedded foreign object), 8.2 and 8.9 (units and percentages), 7.10 (`width` and `height`), and CSS 2.2. Where they leave a choice, the text says "not certain".

## A: random drawings

`SEED=9127 N=160 node pkg/scene/testdata/capture_foreign.mjs`. Every drawing has a shape before the element and one behind it, HTML that stays inside, a place at whole or broken pixels, and a scale of 0.5, 0.66, 0.6633, 1, 1.3 or 2. A third of them have a clip path around it.

**Expected:** the element is drawn like a `<div>` of `width` by `height` at `left: x; top: y` under `matrix(k, 0, 0, k, ox, oy)`. This is `placed` in the output.
**Pass line:** no channel of a pixel differs by more than 2 of 255, in all 160.
`moved` in the output is the same `<div>` at 0, 0 under `matrix(k, 0, 0, k, ox + k x, oy + k y)`: our first expectation. In the trial it was wrong in 11 of 16. A rule that is changed after a miss needs a new seed.

### A, first recording: missed

`foreign-first.txt`, `SEED=9127 N=160` with the script as it was then: 158 of 160 were within 2, and 151 equal. Number 7 differs by 30 in 55 pixels, and number 53 by 4 in 808. All 9 drawings that are not equal are among the 10 whose `<div>` had a scale alone in its transform. Chromium puts such an element together first, see "Pure scales" in docs/contracts/display-list.md. So the comparison was wrong there. Checked with the same two drawings on Linux arm64: with a move beside the scale both are equal to the `<foreignObject>` in every byte, and without it they are off by 30 and 4 there too.

### A, second recording: written before it, and the last one

`SEED=6203 N=160 ALONE=24`. The `<div>` never has a scale alone now: it stands 3 px further to the left, and its transform moves it back.
**Pass line:** the same as before, all 160 within 2.
**`alone`:** 24 more drawings, all with a scale and no offset. Expected: all 24 are within 2 of the `<div>` that also moves, and at most 12 are equal to the `<div>` with the scale alone. If more are equal to that one, or one is further than 2 from the other, our explanation is wrong.
If the line is missed again, the kind of drawing that misses becomes an error by name.

**Result:** `foreign.txt`. All 160 are equal in every byte. In `alone`, all 24 are equal to the `<div>` that also moves, and 5 to the one with the scale alone.

## B: single rules

Each is one drawing beside another that says the same in another way. **Pass line:** at most 2 of 255. "Not certain" ones are recorded for both possibilities, and one of the two must hold.

1. Content over the edge is cut off at the edge. Not certain: it may also stay visible.
2. `overflow: visible` on the element shows it.
3. `width="0"`, `height="0"`, one of them missing, or negative: nothing is drawn.
4. `x`, `y`, `width` and `height` in % refer to the `viewBox`, or to the size of the `<svg>` without one.
   Not certain: without a `viewBox`, whether that size is the one as laid out or the one in whole pixels. Recorded for both.
5. Percentages in the HTML refer to `width` and `height` of the element. Not certain: how a `width` that is no multiple of 1/64 px is rounded. Recorded for three ways.
6. An absolute box in it refers to the element, not to something outside of the `<svg>`. The same for `position: fixed`: not certain.
7. A large `z-index` in it does not go over a shape that comes later.
8. Margins of its first child stay inside.
9. `color` and `font-size` are inherited from a `<g>` around it.
10. HTML in the `<svg>` beside it, not in it, is not drawn.
11. An `<svg>` in the HTML in it is an ordinary one.
12. Two of them are drawn in document order.
13. `display: none` on it or on a `<g>` around it: nothing is drawn.
14. Text in it breaks at the width of the element.

**Result:** all hold, in both recordings. Of the ones that were not certain: content is cut off at the edge, `position: fixed` refers to the element, and without a `viewBox` percentages refer to the size as laid out and not to the one in whole pixels. The three ways to round a `width` give the same picture, so that question is open.

## C: our pictures

`fixtures/layout/svg-foreign.html` and `svg-foreign-more.html`: 15 cells each, 120 by 100 px, from `make_foreign.mjs`.
**Pass line, for every cell:** SSIM at least 0.985, flat areas at most 2 of 255. The boxes of the HTML inside are those of Chromium within 1/64 px before the scale.
Cells whose HTML is over the edge count as soon as rule 1 is recorded. The boxes in the JSON file are recorded after all transforms.

The film `android` is judged by the same line at frames 0, 20 and 45.

**Result:** all 30 cells hold the line, on Linux x86-64, and so do the texts in them (SSIM at least 0.95 for each line). 87 boxes in the drawings are those of Chromium within the line. The recording of the boxes leaves out the transforms of CSS and of a `<g>`, so those are judged by the pictures alone. The cells whose HTML is over the edge count, because rule 1 is recorded.
Before this result the test of the pictures failed once: a clip around the `<svg>` was taken for one that the HTML leaves. The code was changed, and neither the cells nor the line.
Later two cells of `svg-foreign-more` changed places, because the text of one ran past the edge of the page, and that page was recorded again. The cells themselves and the line are the same.

`android`: SSIM 0.9995 and no difference in flat areas at frames 0, 20 and 45, against Chrome on Linux arm64. The film is a still picture, so these are three times the same comparison.

## Errors by name, each with a test

A turn, a skew or a mirror on it or around it; an opacity, a filter, a `clip-path` or a blend mode on the element itself; in a `<pattern>`, a `<clipPath>` or an SVG file; `position: fixed` inside; percentages on the element itself in an `<svg>` without a `viewBox`, until rule 4 is recorded; HTML in an `<svg>` that is not in a `<foreignObject>`. The levels inside and outside count together for the limit of nested levels.

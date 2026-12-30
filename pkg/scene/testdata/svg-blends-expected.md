# `mix-blend-mode` in an inline `<svg>`: written before the recording

The rules for what ends a group in an `<svg>` were recorded before, one by one: "Blend modes" in `docs/contracts/display-list.md`.
`fixtures/layout/svg-blends.html` has them on a whole page: 15 cells of 120 by 100 px, from `make_svg_blends.mjs`.

1. Cells 1 to 5: each of the five modes on a shape that lies half over another one and half over the page. The colour of the page is in the group too.
2. Cell 6: grey lines with `luminosity` on a `<g>`, over a grey box.
3. Cell 7: a `transform` on a `<g>` around the shape ends no group.
4. Cell 8: an opacity on a `<g>` ends it. The shape mixes with nothing and keeps its colour.
5. Cell 9: a `<g>` with a mode and an opacity is one group. A mode in it mixes only with what is in it.
6. Cell 10: a `clip-path` on a `<g>` ends it.
7. Cell 11: a shape mixes with the background of the `<div>` around the `<svg>`. Cell 12: not if the `<svg>` has a `z-index`.
8. Cells 13 to 15: a `<text>`, a line under a `viewBox` and a scale, and an `<svg>` in the `<svg>`.

**Pass line, for every cell:** SSIM at least 0.985, flat areas at most 2 of 255. One recording on Linux x86-64, judged once.

**Result:** all 15 cells hold the line, on Linux x86-64, and so does the page as a whole. A test in `paint_tests.blood` compares every cell.
The page was recorded twice. In the first version cell 15 had an inner `<svg>` without `overflow: visible`, which we refuse. With it the browser drew the same picture, byte for byte. The cells and the line are the same.
Before this result the tests found one fault: an empty `<g>` with a mode still opened a group around itself. The code was changed.

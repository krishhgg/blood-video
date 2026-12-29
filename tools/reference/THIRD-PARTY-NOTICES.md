# Third-party notices of the reference tools

Paths are from the top of the repository.

## Reference tools

`tools/reference/` and the scripts in `pkg/font/testdata/` use these, from npm and PyPI. They are not copied into this repository and are not part of the renderer.

- `playwright` and `playwright-core` 1.66.1, Apache-2.0.
- Chrome Headless Shell 161.0.8219.4, which Playwright downloads. It is built from [Chromium](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), BSD-3-Clause, with other open source parts under their own licences. It draws the pictures in `fixtures/layout/reference/` and measures `pkg/picture/testdata/files.tsv`. In `pkg/draw/testdata/` it draws `shapes.png`, `turned.png`, `rings.png` and `images.png`, which `shapes.tsv`, `turned.tsv`, `rings.tsv` and `images.tsv` list, and measures `outlines.tsv`, `blend.tsv` and `image-edges.tsv`. In `pkg/font/testdata/` it draws `glyphs.bin`, `look.bin`, `overlap.bin` and `curves.bin` and measures `lines.tsv`, `widths.tsv` and `colours.txt`. It also gave the table in `pkg/font/src/language.blood`. In `pkg/scene/testdata/` it records `css.tsv`, `blocks.txt`, `flex.txt`, `words.txt`, `reduced.txt` and `breaks.tsv`.
- `pngjs` 7.0.0, MIT.

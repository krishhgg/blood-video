# Third-party notices of the font package

Paths are from the top of the repository.

Chrome Headless Shell draws and measures the reference data in `pkg/font/testdata/`. It also gave the table in `pkg/font/src/language.blood`. See [tools/reference/THIRD-PARTY-NOTICES.md](../../tools/reference/THIRD-PARTY-NOTICES.md).

`pkg/font/testdata/overlap_letters.ttf` is a changed font under the SIL Open Font License 1.1: 17 letters of Gentium Plus Regular, from `ofl/gentiumplus` in [google/fonts](https://github.com/google/fonts) at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`, with other line metrics. Copyright 2003-2022 SIL International. It is renamed to Overlap Letters, because the licence reserves the names Gentium and SIL. Licence: `pkg/font/testdata/overlap_letters_OFL.txt`.

The scripts in `pkg/font/testdata/` use these, from PyPI. They are not copied into this repository and are not part of the renderer.

- [fontTools](https://github.com/fonttools/fonttools), MIT. Version 4.63.0 builds `look.ttf`, `overlap.ttf`, `curves.ttf`, `kerning.ttf`, `variable.ttf`, `variable_map.ttf`, `moves.ttf`, `moves_free.ttf`, `cuts_usual.ttf`, `cuts_latin.ttf`, `cuts_mong.ttf`, `cuts_copt.ttf`, `cuts_lisu.ttf`, `cuts_brackets.ttf`, `box.ttf`, `box_empty.ttf`, `box_class.ttf`, `emoji_flat.ttf`, `emoji_bits.ttf` and `overlap_letters.ttf` in `pkg/font/testdata/` and the fonts for the language measurement. Version 4.69.1 builds the fonts for the feature measurement.
- [uharfbuzz](https://github.com/trufont/uharfbuzz) 0.57.0, Apache-2.0. It contains [HarfBuzz](https://github.com/harfbuzz/harfbuzz) 15.0.0, under the Old MIT licence. The feature measurement compares Chromium with it.
- [NumPy](https://github.com/numpy/numpy) 2.6.0, BSD-3-Clause, and [Pillow](https://github.com/python-pillow/Pillow) 13.0.0, MIT-CMU. `pictures_rule.py` and `rows_rule.py` compare pictures with them.
- The list of [OpenType language system tags](https://learn.microsoft.com/en-us/typography/opentype/spec/languagetags), copyright Microsoft. The language measurement reads the tags from it. The page is not copied here.

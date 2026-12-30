# Third-party notices of the font package

Paths are from the top of the repository.

Chrome Headless Shell draws and measures the reference data in `pkg/font/testdata/`. It also gave the table in `pkg/font/src/language.blood`. See [tools/reference/THIRD-PARTY-NOTICES.md](../../tools/reference/THIRD-PARTY-NOTICES.md).

`pkg/font/testdata/overlap_letters.ttf` is a changed font under the SIL Open Font License 1.1: 17 letters of Gentium Plus Regular, from `ofl/gentiumplus` in [google/fonts](https://github.com/google/fonts) at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`, with other line metrics. Copyright 2003-2022 SIL International. It is renamed to Overlap Letters, because the licence reserves the names Gentium and SIL. Licence: `pkg/font/testdata/overlap_letters_OFL.txt`.

The scripts in `pkg/font/testdata/` use these, from PyPI. They are not copied into this repository and are not part of the renderer.

- [fontTools](https://github.com/fonttools/fonttools), MIT. Version 4.63.0 builds `look.ttf`, `overlap.ttf`, `curves.ttf`, `kerning.ttf`, `variable.ttf`, `variable_map.ttf`, `moves.ttf`, `moves_free.ttf`, `cuts_usual.ttf`, `cuts_latin.ttf`, `cuts_mong.ttf`, `cuts_copt.ttf`, `cuts_lisu.ttf`, `cuts_brackets.ttf`, `overlap_letters.ttf`, `lines_flag.ttf`, `lines_hhea.ttf`, `lines_typo.ttf`, `lines_win.ttf`, `pairs.ttf`, `pairs_fine.ttf`, `swap_axis.ttf`, `swap_both.ttf`, `swap_empty.ttf`, `swap_first.ttf`, `swap_format.ttf`, `swap_inverted.ttf`, `swap_null.ttf`, `swap_other.ttf`, `swap_own.ttf`, `swap_range.ttf`, `swap_removed.ttf`, `swap_required.ttf`, `swap_table.ttf`, `swap_version.ttf`, `lines_missing.ttf`, `pairs_full.ttf`, `pairs_ranges.ttf`, `accents_all.ttf`, `accents_armn.ttf`, `accents_cher.ttf`, `accents_copt.ttf`, `accents_latin.ttf`, `accents_usual.ttf`, `anchors.ttf`, `anchors_weight.ttf`, `ranges.ttf`, `marks_all.ttf`, `marks_class.ttf`, `marks_empty.ttf`, `marks_few.ttf`, `marks_mixed.ttf`, `marks_none.ttf`, `marks_odd.ttf`, `marks_old.ttf`, `marks_plain.ttf`, `marks_set.ttf`, `marks_silent.ttf`, `marks_skip.ttf`, `marks_some.ttf`, `marks_weight.ttf`, `compose_context_again.ttf`, `compose_context_ahead.ttf`, `compose_context_behind.ttf`, `compose_context_first.ttf`, `compose_context_joins.ttf`, `compose_context_keeps.ttf`, `compose_context_long.ttf`, `compose_context_misses.ttf`, `compose_context_reaches.ttf`, `compose_context_rests.ttf`, `compose_context_second.ttf`, `compose_double_high.ttf`, `compose_double_ligature.ttf`, `compose_double_low.ttf`, `compose_double_weight.ttf`, `compose_format_51.ttf`, `compose_format_52.ttf`, `compose_format_53.ttf`, `compose_format_61.ttf`, `compose_format_62.ttf`, `compose_format_63.ttf`, `compose_marks_base.ttf`, `compose_marks_filter.ttf`, `compose_marks_ligature.ttf`, `compose_marks_mark.ttf`, `compose_marks_none.ttf`, `compose_marks_weight.ttf`, `compose_order_both.ttf`, `compose_order_calt_high.ttf`, `compose_order_calt_low.ttf`, `compose_order_clig_high.ttf`, `compose_order_clig_low.ttf`, `compose_order_liga_high.ttf`, `compose_order_liga_low.ttf`, `compose_order_locl_high.ttf`, `compose_order_locl_low.ttf`, `compose_order_rclt_high.ttf`, `compose_order_rclt_low.ttf`, `compose_order_rlig_high.ttf`, `compose_order_rlig_low.ttf`, `compose_order_shared.ttf`, `compose_split_again.ttf`, `compose_split_before.ttf`, `compose_split_called.ttf`, `compose_split_dotted.ttf`, `compose_split_gone.ttf`, `compose_split_hidden_letters.ttf`, `compose_split_hidden_some.ttf`, `compose_split_join_high.ttf`, `compose_split_join_low.ttf`, `compose_split_plain.ttf`, `compose_split_rule_high.ttf`, `compose_split_rule_low.ttf`, `compose_split_undo.ttf` and `compose_split_weight.ttf` in `pkg/font/testdata/` and the fonts for the language measurement. Version 4.69.1 builds the fonts for the feature and ligature measurements.
- [uharfbuzz](https://github.com/trufont/uharfbuzz) 0.57.0, Apache-2.0. It contains [HarfBuzz](https://github.com/harfbuzz/harfbuzz) 15.0.0, under the Old MIT licence. The feature and ligature measurements compare Chromium with it.
- The list of [OpenType language system tags](https://learn.microsoft.com/en-us/typography/opentype/spec/languagetags), copyright Microsoft. The language measurement reads the tags from it. The page is not copied here.

## Unicode Character Database

- **Data:** the tables in `pkg/font/src/compose.blood`: decompositions and combining classes of some characters, from `UnicodeData.txt` 15.0.0, read with Python's `unicodedata`
- **Also:** which scripts six marks go with, in `pkg/font/src/script.blood`, from https://www.unicode.org/Public/17.0.0/ucd/ScriptExtensions.txt
- **Source:** https://www.unicode.org/Public/15.0.0/ucd/UnicodeData.txt
- **Licence:** Unicode License V3

```text
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 1991-2026 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.
```

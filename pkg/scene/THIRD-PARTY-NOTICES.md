# Third-party notices of the scene package

Paths are from the top of the repository.

Blood standard packages: see [pkg/THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

Chrome Headless Shell records the reference data in `pkg/scene/testdata/`. See [tools/reference/THIRD-PARTY-NOTICES.md](../../tools/reference/THIRD-PARTY-NOTICES.md).

`pkg/scene/testdata/ranges/` has three font files under the SIL Open Font License 1.1:

- `BebasNeue-Regular.ttf`, unmodified, from `ofl/bebasneue` of [google/fonts](https://github.com/google/fonts) at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`. Copyright 2010 by Dharma Type, and 2019 The Bebas Neue Project Authors. Licence: `pkg/scene/testdata/ranges/bebasneue_OFL.txt`.
- `marks_cut.ttf`, named "Marks Cut", is a modified version of that file. It has only the space, A to Z, a to z, U+00C0 to U+00DE and five combining marks. The hints and most layout features are gone. Same copyright and licence.
- `cyrillic_cut.ttf`, named "Cyrillic Cut", is a modified version of `fixtures/fonts/ptserif/PT_Serif-Web-Regular.ttf`. It has only U+0020, U+00A0, U+0301 and U+0400 to U+045F. The hints and most layout features are gone. Copyright 2010 ParaType Ltd. Licence: `pkg/scene/testdata/ranges/ptserif_OFL.txt`.

[fontTools](https://github.com/fonttools/fonttools) 4.63.0, MIT, from PyPI, cuts them with `pkg/scene/testdata/cut_fonts.py`, and builds the fonts in `pkg/scene/testdata/singles/` with `singles_font.py` and `weights.ttf` with `weights_font.py`. The shapes of `weights.ttf` were drawn for this project. fontTools is not copied into this repository and is not part of the renderer.

The tables in `pkg/scene/src/marks.blood` come from [UnicodeData.txt](https://www.unicode.org/Public/15.0.0/ucd/UnicodeData.txt) 15.0:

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

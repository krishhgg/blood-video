# Third-party notices

## Blood React

- **File:** `scripts/install-blood-ci.sh`, unmodified
- **Source:** https://github.com/krishhgg/blood-react at commit `d8c8260d2ee5184ad5bd1e71bf6e55a85bcfba41`
- **Licence:** MIT

```text
MIT License

Copyright (c) 2026 Blood React Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Blood standard packages

- **Packages:** `timeline`, and `image` and `verify` for tests, fetched at build time and pinned in `package.lock`
- **Packages:** `timeline` and `image`, and `verify` for tests, fetched at build time and pinned in `package.lock`
- **Source:** https://github.com/anomalyco/blood at tag `v0.0.23`
- **Licence:** MIT

```text
MIT License

Copyright (c) 2026 Anomaly

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## React

- **Packages:** `react` 19.3.1, `react-reconciler` 0.34.0 and `scheduler` 0.28.0, from npm. The bundler puts them into the script of every bundled project.
- **Source:** https://github.com/facebook/react
- **Licence:** MIT

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
Part of `image` follows [image-rs](https://github.com/image-rs/image) 0.24.8, copyright PistonDevelopers and image-rs contributors, MIT or Apache-2.0: the loop filters, colour coefficients and chroma upsampling for lossy WebP. We use it under the MIT licence, with the text above.
## OpenH264 from Cisco

- **Files:** none of them is in this repository or in a release. `pkg/openh264` can download Cisco's library, only after the user agrees. The numbers and field positions in `pkg/openh264/src/encoder.blood` come from its public headers.
- **Source:** https://github.com/cisco/openh264 at tag `v2.7.0`
- **Licence:** the text below. [docs/openh264.md](docs/openh264.md) says what it means for a user.

```text
-------------------------------------------------------
About The Cisco-Provided Binary of OpenH264 Video Codec
-------------------------------------------------------

Cisco provides this program under the terms of the BSD license.

Additionally, this binary is licensed under Cisco’s AVC/H.264 Patent Portfolio License from MPEG LA, at no cost to you, provided that the requirements and conditions shown below in the AVC/H.264 Patent Portfolio sections are met.

As with all AVC/H.264 codecs, you may also obtain your own patent license from MPEG LA or from the individual patent owners, or proceed at your own risk.  Your rights from Cisco under the BSD license are not affected by this choice.

For more information on the OpenH264 binary licensing, please see the OpenH264 FAQ found at http://www.openh264.org/faq.html#binary

A corresponding source code to this binary program is available under the same BSD terms, which can be found at http://www.openh264.org

-----------
BSD License
-----------

Copyright © 2014 Cisco Systems, Inc.

All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted provided that the following conditions are met:

1. Redistributions of source code must retain the above copyright notice, this list of conditions and the following disclaimer.

2. Redistributions in binary form must reproduce the above copyright notice, this list of conditions and the following disclaimer in the documentation and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS “AS IS” AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED.  IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.

-----------------------------------------
AVC/H.264 Patent Portfolio License Notice
-----------------------------------------

The binary form of this Software is distributed by Cisco under the AVC/H.264 Patent Portfolio License from MPEG LA, and is subject to the following requirements, which may or may not be applicable to your use of this software:

THIS PRODUCT IS LICENSED UNDER THE AVC PATENT PORTFOLIO LICENSE FOR THE PERSONAL USE OF A CONSUMER OR OTHER USES IN WHICH IT DOES NOT RECEIVE REMUNERATION TO (i) ENCODE VIDEO IN COMPLIANCE WITH THE AVC STANDARD (“AVC VIDEO”) AND/OR (ii) DECODE AVC VIDEO THAT WAS ENCODED BY A CONSUMER ENGAGED IN A PERSONAL ACTIVITY AND/OR WAS OBTAINED FROM A VIDEO PROVIDER LICENSED TO PROVIDE AVC VIDEO.  NO LICENSE IS GRANTED OR SHALL BE IMPLIED FOR ANY OTHER USE.  ADDITIONAL INFORMATION MAY BE OBTAINED FROM MPEG LA, L.L.C. SEE HTTP://WWW.MPEGLA.COM

Accordingly, please be advised that content providers and broadcasters using AVC/H.264 in their service may be required to obtain a separate use license from MPEG LA, referred to as "(b) sublicenses" in the SUMMARY OF AVC/H.264 LICENSE TERMS from MPEG LA found at http://www.openh264.org/mpegla

---------------------------------------------
AVC/H.264 Patent Portfolio License Conditions
---------------------------------------------

In addition, the Cisco-provided binary of this Software is licensed under Cisco's license from MPEG LA only if the following conditions are met:

1. The Cisco-provided binary is separately downloaded to an end user’s device, and not integrated into or combined with third party software prior to being downloaded to the end user’s device;

2. The end user must have the ability to control (e.g., to enable, disable, or re-enable) the use of the Cisco-provided binary;

3. Third party software, in the location where end users can control the use of the Cisco-provided binary, must display the following text:

       "OpenH264 Video Codec provided by Cisco Systems, Inc."

4.  Any third-party software that makes use of the Cisco-provided binary must reproduce all of the above text, as well as this last condition, in the EULA and/or in another location where licensing information is to be presented to the end user.



                          v1.0
```
Part of `image` follows [image-rs](https://github.com/image-rs/image) 0.24.8, copyright PistonDevelopers and image-rs contributors, MIT or Apache-2.0: the loop filters, colour coefficients and chroma upsampling for lossy WebP. We use it under the MIT licence, with the text above.

## npm packages, development only

These npm packages build, check and test the TypeScript code. They are not part of any shipped output. Exact versions and hashes are in `package-lock.json`.

| Package | Version | Licence | Source |
| --- | --- | --- | --- |
| `typescript` | 7.1.2 | Apache-2.0 | https://github.com/microsoft/TypeScript |
| `@types/node` | 22.20.8 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `undici-types` | 6.21.0 | MIT | https://github.com/nodejs/undici |
| `esbuild` | 0.28.2 | MIT | https://github.com/evanw/esbuild |
| `react-dom` | 19.3.1 | MIT | https://github.com/facebook/react |
| `@types/react`, `@types/react-dom`, `@types/react-reconciler` | 19.3.4, 19.3.0, 0.34.1 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `csstype` | 3.2.4 | MIT | https://github.com/frenic/csstype |
| `quickjs-emscripten-core`, `@jitl/quickjs-wasmfile-release-sync`, `@jitl/quickjs-ffi-types` | 0.32.0 | MIT | https://github.com/justjake/quickjs-emscripten |

## Fonts

Unmodified files from [google/fonts](https://github.com/google/fonts) at commit `d50d12f162efc7bde4ce60f64b03949c56c9f317`, SIL Open Font License 1.1. They are in `fixtures/fonts/`, and the title card has the same files in `fixtures/title-card/public/fonts/`. `fixtures/fonts/SHA256SUMS` lists the hashes.

- Poppins Regular and Bold, from `ofl/poppins`. Copyright 2020 The Poppins Project Authors. Licence: `fixtures/fonts/poppins/OFL.txt`.
- PT Serif Regular and Bold, from `ofl/ptserif`. Copyright 2010 ParaType Ltd. Licence: `fixtures/fonts/ptserif/OFL.txt`.

`pkg/font/testdata/overlap_letters.ttf` is a changed font under the same licence: 17 letters of Gentium Plus Regular, from `ofl/gentiumplus` at the same commit, with other line metrics. Copyright 2003-2022 SIL International. It is renamed to Overlap Letters, because the licence reserves the names Gentium and SIL. Licence: `pkg/font/testdata/overlap_letters_OFL.txt`.

## Test projects

The projects under `fixtures/` and `packages/api/test/fixtures/observe/` install these from npm. They are not copied into this repository and are not part of the renderer.

- `remotion`, `@remotion/cli`, `@remotion/bundler` and `@remotion/renderer` 4.0.550, [Remotion License](https://www.remotion.dev/docs/license.md). Free for individuals and companies of up to three people. Larger companies need a paid licence to run these fixtures. `packages/api/test/observed-*.json` holds only values that they returned.
- `react` and `react-dom` 19.3.1, MIT.
- `@types/react` 19.3.4, MIT.
- `typescript` 5.9.3, Apache-2.0.

## Reference tools

`tools/reference/` and the scripts in `pkg/font/testdata/` use these, from npm and PyPI. They are not copied into this repository and are not part of the renderer.

- `playwright` and `playwright-core` 1.66.1, Apache-2.0.
- Chrome Headless Shell 161.0.8219.4, which Playwright downloads. It is built from [Chromium](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), BSD-3-Clause, with other open source parts under their own licences. It draws the pictures in `fixtures/layout/reference/`. In `pkg/font/testdata/` it draws `glyphs.bin`, `look.bin` and `overlap.bin` and measures `lines.tsv` and `colours.txt`. It also gave the table in `pkg/font/src/language.blood`.
- Chrome Headless Shell 161.0.8219.4, which Playwright downloads. It is built from [Chromium](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), BSD-3-Clause, with other open source parts under their own licences. It draws the pictures in `fixtures/layout/reference/` and records `css.tsv` in `pkg/scene/testdata/`.
- Chrome Headless Shell 161.0.8219.4, which Playwright downloads. It is built from [Chromium](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), BSD-3-Clause, with other open source parts under their own licences. It draws the pictures in `fixtures/layout/reference/`. In `pkg/draw/testdata/` it draws `shapes.png`, `turned.png` and `rings.png`, which `shapes.tsv`, `turned.tsv` and `rings.tsv` list, and measures `outlines.tsv` and `blend.tsv`. In `pkg/font/testdata/` it draws `glyphs.bin`, `look.bin` and `overlap.bin` and measures `lines.tsv` and `colours.txt`. It also gave the table in `pkg/font/src/language.blood`.
- Chrome Headless Shell 161.0.8219.4, which Playwright downloads. It is built from [Chromium](https://chromium.googlesource.com/chromium/src/+/main/LICENSE), BSD-3-Clause, with other open source parts under their own licences. It draws the pictures in `fixtures/layout/reference/` and measures `pkg/picture/testdata/files.tsv`. In `pkg/font/testdata/` it draws `glyphs.bin`, `look.bin` and `overlap.bin` and measures `lines.tsv` and `colours.txt`. It also gave the table in `pkg/font/src/language.blood`.
- `pngjs` 7.0.0, MIT.
- [fontTools](https://github.com/fonttools/fonttools), MIT. Version 4.63.0 builds `look.ttf`, `overlap.ttf` and `overlap_letters.ttf` in `pkg/font/testdata/` and the fonts for the language measurement. Version 4.69.1 builds the fonts for the feature measurement.
- [uharfbuzz](https://github.com/trufont/uharfbuzz) 0.57.0, Apache-2.0. It contains [HarfBuzz](https://github.com/harfbuzz/harfbuzz) 15.0.0, under the Old MIT licence. The feature measurement compares Chromium with it.
- The list of [OpenType language system tags](https://learn.microsoft.com/en-us/typography/opentype/spec/languagetags), copyright Microsoft. The language measurement reads the tags from it. The page is not copied here.

## QuickJS-ng

- **Files:** `pkg/js/vendor/quickjs-ng/`, unmodified
- **Source:** https://github.com/quickjs-ng/quickjs at tag `v0.19.0`
- **Licence:** MIT, except `libunicode-table.h`, whose data has the Unicode License V3

```text
The MIT License (MIT)
 
Copyright (c) 2017-2026 Fabrice Bellard
Copyright (c) 2017-2024 Charlie Gordon
Copyright (c) 2023-2026 Ben Noordhuis
Copyright (c) 2023-2026 Saúl Ibarra Corretgé

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```

`quickjs-c-atomics.h` has the same licence and its own copyright: Copyright (c) 2023 Marcin Kolny.

`libunicode-table.h`:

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

## FDLIBM, as maintained in FreeBSD

- **Files:** `pkg/js/vendor/fdlibm/*.c` and `k_log.h`, unmodified except three. `k_exp.c` leaves out the unused complex function `__ldexp_cexp`. `e_pow.c` and `e_rem_pio2.c` each do one left shift as unsigned. `math_private.h` there is ours.
- **Source:** https://github.com/freebsd/freebsd-src at tag `release/14.2.0`, commit `c8918d6c7412fce87922e9bd7e4f5c7d7ca96eb7`, folder `lib/msun/src`
- **Licence:** FDLIBM notice for every file except `k_exp.c`, which is BSD-2-Clause, and `s_scalbn.c`, which is MIT and comes from musl

```text
Copyright (C) 1993 by Sun Microsystems, Inc. All rights reserved.
Copyright (C) 2004 by Sun Microsystems, Inc. All rights reserved.

Permission to use, copy, modify, and distribute this
software is freely granted, provided that this notice
is preserved.
```

`k_exp.c`:

```text
Copyright (c) 2011 David Schultz <das@FreeBSD.ORG>
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions
are met:
1. Redistributions of source code must retain the above copyright
   notice, this list of conditions and the following disclaimer.
2. Redistributions in binary form must reproduce the above copyright
   notice, this list of conditions and the following disclaimer in the
   documentation and/or other materials provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE AUTHOR AND CONTRIBUTORS ``AS IS'' AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
ARE DISCLAIMED.  IN NO EVENT SHALL THE AUTHOR OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS
OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION)
HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT
LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY
OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF
SUCH DAMAGE.
```

`s_scalbn.c`:

```text
Copyright © 2005-2020 Rich Felker, et al.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## React, React Reconciler and Scheduler

- **Files:** inside the built benchmark scripts `benchmarks/js/bundles/scene500.js` and `benchmarks/js/bundles/order-check.js`. esbuild 0.28.2 (MIT, https://github.com/evanw/esbuild) built both.
- **Source:** npm packages `react` 19.3.1, `react-reconciler` 0.34.0 and `scheduler` 0.28.0, pinned in `benchmarks/js/scene/package-lock.json`
- **Licence:** MIT

```text
MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL
THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.
```
`pkg/picture/testdata/make_files.py` uses these to write its test pictures. The programs are not copied into this repository and are not part of the renderer.

- [Pillow](https://github.com/python-pillow/Pillow) 13.0.0, MIT-CMU. It contains [Little CMS](https://github.com/mm2/Little-CMS), MIT, Copyright (c) 1998-2020 Marti Maria Saguer. The sRGB profile that Little CMS makes is inside the test pictures in `pkg/picture/testdata/files/` whose names contain `icc`, some of them with two colours swapped.
- [NumPy](https://github.com/numpy/numpy) 2.6.0, BSD-3-Clause.
- [simplejpeg](https://github.com/jfolz/simplejpeg) 1.10.1, MIT. It contains [libjpeg-turbo](https://github.com/libjpeg-turbo/libjpeg-turbo), under the IJG, BSD-3-Clause and zlib licences. It writes the 4:1:1 and 4:4:0 pictures.

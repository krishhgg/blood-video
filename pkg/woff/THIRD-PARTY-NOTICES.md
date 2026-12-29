# Third-party notices of the WOFF package

Paths are from the top of the repository.

The package uses `brotli`, a Blood standard package. Its own notice is in [pkg/THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md). `brotli` contains the static dictionary of RFC 7932 from [Brotli](https://github.com/google/brotli), copyright (c) the Brotli Authors, MIT. The text of that licence is in the same file.

`pkg/woff/testdata/` has two unmodified files from Google Fonts, `cardo.woff2` and `jetbrains_mono.woff2`, and beside each the TrueType file that fontTools unpacks from it: `cardo.ttf` and `jetbrains_mono.ttf`. SIL Open Font License 1.1.

- Cardo Regular, the Gothic letters, from [fonts.gstatic.com](https://fonts.gstatic.com/s/cardo/v21/wlp_gwjKBV1pqhvP3IEp2A.woff2). Copyright 2002-2011 David J. Perry. Licence: `pkg/woff/testdata/cardo_OFL.txt`.
- JetBrains Mono, the extended Cyrillic letters, from [fonts.gstatic.com](https://fonts.gstatic.com/s/jetbrainsmono/v24/tDbV2o-flEEny0FZhsfKu5WU4xD2OwG_TA.woff2). Copyright 2020 The JetBrains Mono Project Authors. Licence: `pkg/woff/testdata/jetbrains_mono_OFL.txt`.

[fontTools](https://github.com/fonttools/fonttools) 4.69.1, MIT, from PyPI, unpacks the TrueType files. It is not copied into this repository and is not part of the renderer.

Chrome Headless Shell showed which damaged files the package has to accept. See [tools/reference/THIRD-PARTY-NOTICES.md](../../tools/reference/THIRD-PARTY-NOTICES.md).

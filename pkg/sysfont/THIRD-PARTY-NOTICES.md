# Third-party notices of the package for fonts of the computer

Paths are from the top of the repository.

Blood standard packages: see [pkg/THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

Chrome Headless Shell makes the recordings in `pkg/sysfont/testdata/`. See [tools/reference/THIRD-PARTY-NOTICES.md](../../tools/reference/THIRD-PARTY-NOTICES.md).

The recordings name fonts of Linux distributions, with versions, sums and what [fontconfig](https://www.freedesktop.org/wiki/Software/fontconfig/) says about them. No font file is in this package.

No part of fontconfig is in this repository or in a build. On Linux the program loads the computer's own `libfontconfig.so.1` while it runs, if it is there. `pkg/sysfont/c/fonts.c` declares the functions that it calls itself, from the public [Fontconfig Developers Reference](https://www.freedesktop.org/software/fontconfig/fontconfig-devel/).

# Third-party notices of the picture package

Paths are from the top of the repository.

Blood standard packages: see [pkg/THIRD-PARTY-NOTICES.md](../THIRD-PARTY-NOTICES.md).

Chrome Headless Shell measures the pictures in `pkg/picture/testdata/`. See [tools/reference/THIRD-PARTY-NOTICES.md](../../tools/reference/THIRD-PARTY-NOTICES.md).

`pkg/picture/testdata/make_files.py` uses these to write its test pictures. The programs are not copied into this repository and are not part of the renderer.

- [Pillow](https://github.com/python-pillow/Pillow) 13.0.0, MIT-CMU. It contains [Little CMS](https://github.com/mm2/Little-CMS), MIT, Copyright (c) 1998-2020 Marti Maria Saguer. The sRGB profile that Little CMS makes is inside the test pictures in `pkg/picture/testdata/files/` whose names contain `icc`, some of them with two colours swapped.
- [NumPy](https://github.com/numpy/numpy) 2.6.0, BSD-3-Clause.
- [simplejpeg](https://github.com/jfolz/simplejpeg) 1.10.1, MIT. It contains [libjpeg-turbo](https://github.com/libjpeg-turbo/libjpeg-turbo), under the IJG, BSD-3-Clause and zlib licences. It writes the 4:1:1 and 4:4:0 pictures.

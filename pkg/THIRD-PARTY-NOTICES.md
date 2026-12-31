# Third-party notices shared by the Blood packages

Paths are from the top of the repository. A package with foreign parts of its own has its own file.

## Blood standard packages

- **Packages:** `timeline`, `image` and `brotli`, and `verify` for tests, fetched at build time and pinned in `package.lock`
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

Part of `image` follows [image-rs](https://github.com/image-rs/image) 0.24.8, copyright PistonDevelopers and image-rs contributors, MIT or Apache-2.0: the loop filters, colour coefficients and chroma upsampling for lossy WebP. We use it under the MIT licence, with the text above.

## libcurl

No part of [libcurl](https://curl.se/libcurl/) is in this repository or in a build. The program loads the computer's own libcurl while it runs, when a film asks for an address. `pkg/net/c/net.c` declares the functions that it calls itself, from the public [manual](https://curl.se/libcurl/c/).

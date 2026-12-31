# Third-party notices of the TypeScript packages

Paths are from the top of the repository. For the projects in `packages/api/test/fixtures/observe/` see [fixtures/THIRD-PARTY-NOTICES.md](../fixtures/THIRD-PARTY-NOTICES.md).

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

## Tailwind CSS

- **Package:** `tailwindcss` 4.3.5, from npm, unchanged. The bundler runs it for each project that has stylesheets for Tailwind 4, unless `--project-tailwind` asks for the copy that the project has installed. The compiled stylesheet has its base styles and names it.
- **Source:** https://github.com/tailwindlabs/tailwindcss
- **Licence:** MIT

```text
MIT License

Copyright (c) Tailwind Labs, Inc.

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

Its makers build it with four more packages, and parts of them may be in its files. Its own licence file does not say which.

| Package | Licence | Copyright | Source |
| --- | --- | --- | --- |
| `@jridgewell/remapping` | MIT, as above | Copyright 2024 Justin Ridgewell <justin@ridgewell.name> | https://github.com/jridgewell/sourcemaps |
| `magic-string` | MIT, as above | Copyright 2018 Rich Harris | https://github.com/Rich-Harris/magic-string |
| `dedent` | MIT, as above | none named | https://github.com/dmnd/dedent |
| `source-map-js` | BSD-3-Clause, below | Copyright (c) 2009-2011, Mozilla Foundation and contributors | https://github.com/7rulnik/source-map-js |

```text
Copyright (c) 2009-2011, Mozilla Foundation and contributors
All rights reserved.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the names of the Mozilla Foundation nor the names of project
  contributors may be used to endorse or promote products derived from this
  software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND
ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED
WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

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
| `motion`, `framer-motion`, `motion-dom` and `motion-utils` | 15.0.3, `motion-utils` 15.0.0 | MIT | https://github.com/motiondivision/motion |
| `lodash` | 4.18.1 | MIT | https://github.com/lodash/lodash |
| `dayjs` | 1.11.23 | MIT | https://github.com/iamkun/dayjs |
| `roughjs` | 4.6.6 | MIT | https://github.com/pshihn/rough |
| `hachure-fill`, `path-data-parser`, `points-on-curve`, `points-on-path` | 0.5.2, 0.1.0, 0.2.0, 0.2.1 | MIT | https://github.com/pshihn |

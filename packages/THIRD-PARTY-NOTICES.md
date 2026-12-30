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

## simplex-noise

- **Package:** `simplex-noise` 4.0.3, from npm. The bundler puts it into the script of every project that imports `@remotion/noise`.
- **Source:** https://github.com/jwagner/simplex-noise.js
- **Licence:** MIT

```text
MIT License

Copyright (c) 2018 Jonas Wagner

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

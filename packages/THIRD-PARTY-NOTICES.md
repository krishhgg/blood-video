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
| `@babel/code-frame`, `@babel/generator`, `@babel/helper-globals`, `@babel/helper-module-imports`, `@babel/helper-string-parser`, `@babel/helper-validator-identifier`, `@babel/parser`, `@babel/runtime`, `@babel/template`, `@babel/traverse`, `@babel/types` | 7.29.20, 7.29.21, 7.29.17, 7.29.17, 7.29.20, 7.29.20, 7.29.21, 7.29.20, 7.29.17, 7.29.20, 7.29.20 | MIT | https://github.com/babel/babel |
| `@emotion/babel-plugin`, `@emotion/cache`, `@emotion/hash`, `@emotion/is-prop-valid`, `@emotion/memoize`, `@emotion/react`, `@emotion/serialize`, `@emotion/sheet`, `@emotion/styled`, `@emotion/unitless`, `@emotion/use-insertion-effect-with-fallbacks`, `@emotion/utils`, `@emotion/weak-memoize` | 11.13.5, 11.14.0, 0.9.2, 1.4.0, 0.9.0, 11.14.0, 1.3.3, 1.4.0, 11.14.1, 0.10.0, 1.2.0, 1.4.2, 0.4.0 | MIT | https://github.com/emotion-js/emotion |
| `@jridgewell/gen-mapping`, `@jridgewell/sourcemap-codec`, `@jridgewell/trace-mapping` | 0.3.13, 1.6.0, 0.3.31 | MIT | https://github.com/jridgewell/sourcemaps |
| `@jridgewell/resolve-uri` | 3.1.3 | MIT | https://github.com/jridgewell/resolve-uri |
| `@types/parse-json`, `@types/stylis` | 4.0.2, 4.2.7 | MIT | https://github.com/DefinitelyTyped/DefinitelyTyped |
| `babel-plugin-macros` | 3.1.0 | MIT | https://github.com/kentcdodds/babel-plugin-macros |
| `callsites` | 3.1.0 | MIT | https://github.com/sindresorhus/callsites |
| `camelize` | 1.0.1 | MIT | https://github.com/ljharb/camelize |
| `convert-source-map` | 1.9.0 | MIT | https://github.com/thlorenz/convert-source-map |
| `cosmiconfig` | 7.1.0 | MIT | https://github.com/davidtheclark/cosmiconfig |
| `css-color-keywords` | 1.0.0 | ISC | https://github.com/sonicdoe/css-color-keywords |
| `css-to-react-native` | 3.2.0 | MIT | https://github.com/styled-components/css-to-react-native |
| `debug` | 4.4.3 | MIT | https://github.com/debug-js/debug |
| `error-ex` | 1.3.4 | MIT | https://github.com/qix-/node-error-ex |
| `es-errors` | 1.3.0 | MIT | https://github.com/ljharb/es-errors |
| `escape-string-regexp` | 4.0.0 | MIT | https://github.com/sindresorhus/escape-string-regexp |
| `find-root` | 1.1.0 | MIT | https://github.com/js-n/find-root |
| `function-bind` | 1.1.2 | MIT | https://github.com/Raynos/function-bind |
| `hasown` | 2.0.4 | MIT | https://github.com/inspect-js/hasOwn |
| `hoist-non-react-statics` | 3.3.2 | BSD-3-Clause | https://github.com/mridgway/hoist-non-react-statics |
| `import-fresh` | 3.3.1 | MIT | https://github.com/sindresorhus/import-fresh |
| `is-arrayish` | 0.2.1 | MIT | https://github.com/qix-/node-is-arrayish |
| `is-core-module` | 2.19.0 | MIT | https://github.com/inspect-js/is-core-module |
| `js-tokens` | 4.0.0 | MIT | https://github.com/lydell/js-tokens |
| `jsesc` | 3.1.0 | MIT | https://github.com/mathiasbynens/jsesc |
| `json-parse-even-better-errors` | 2.3.1 | MIT | https://github.com/npm/json-parse-even-better-errors |
| `lines-and-columns` | 1.2.4 | MIT | https://github.com/eventualbuddha/lines-and-columns |
| `ms` | 2.1.3 | MIT | https://github.com/vercel/ms |
| `parent-module` | 1.0.1 | MIT | https://github.com/sindresorhus/parent-module |
| `parse-json` | 5.2.0 | MIT | https://github.com/sindresorhus/parse-json |
| `path-parse` | 1.0.7 | MIT | https://github.com/jbgutierrez/path-parse |
| `path-type` | 4.0.0 | MIT | https://github.com/sindresorhus/path-type |
| `picocolors` | 1.1.1 | ISC | https://github.com/alexeyraspopov/picocolors |
| `postcss-value-parser` | 4.2.0 | MIT | https://github.com/TrySound/postcss-value-parser |
| `react-is` | 16.13.1 | MIT | https://github.com/facebook/react |
| `resolve` | 1.22.14 | MIT | https://github.com/browserify/resolve |
| `resolve-from` | 4.0.0 | MIT | https://github.com/sindresorhus/resolve-from |
| `source-map` | 0.5.7 | BSD-3-Clause | https://github.com/mozilla/source-map |
| `styled-components` | 6.7.0 | MIT | https://github.com/styled-components/styled-components |
| `csstype` | 3.2.3 | MIT | https://github.com/frenic/csstype |
| `stylis` | 4.3.6, 4.2.0 | MIT | https://github.com/thysultan/stylis.js |
| `supports-preserve-symlinks-flag` | 1.0.0 | MIT | https://github.com/inspect-js/node-supports-preserve-symlinks-flag |
| `yaml` | 1.10.3 | ISC | https://github.com/eemeli/yaml |

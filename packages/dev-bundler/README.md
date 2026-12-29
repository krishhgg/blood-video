# Development bundler

**Temporary and for development only.** This bundler uses esbuild. A bundler written in Blood replaces it before release, and nothing here ships to users.

It turns a video project into one script that runs in a plain JavaScript engine, without a DOM and without Node.

```sh
node packages/dev-bundler/src/cli.ts path/to/project/src/index.ts --out path/to/bundle
```

`--json` prints one JSON object with the result, esbuild's list of source files and the [diagnostics report](../../docs/contracts/diagnostics.md). `--help` lists the other options. The exit code is 0 for a bundle, 1 for errors in the project and 2 for wrong arguments. From TypeScript, use `bundle()` and `writeBundle()`.

## Output

| File | Contents |
| --- | --- |
| `bundle.json` | List of the files, as in the [Bundle contract](../../docs/contracts/bundle.md) |
| `bundle.js` | One script with React, react-reconciler, our writing API and the project |
| `bundle.js.map` | Source map. Paths are relative to the project root and the sources are included. |
| `styles.css` | Every imported stylesheet, in import order. Empty if there are none. |
| `assets/` | A copy of every imported asset and every file in `public/`, named by its SHA-256 |
| `assets.json` | The same assets with their path in the project and their media type, which `bundle.json` does not have |

The project root is the nearest folder above the entry file that has a `package.json`. The same project gives the same bytes in any folder. Files from this repository appear as `blood-video:api/…` and `blood-video:npm/…`.

### assets.json

```json
{
  "version": 0,
  "assets": [
    {
      "path": "public/logo.png",
      "url": "/public/logo.png",
      "origin": "public",
      "size": 5120,
      "sha256": "…",
      "mediaType": "image/png"
    }
  ]
}
```

- `path` is relative to the project root. `bundle.json` says where the copy is.
- `url` is what running code sees. Look it up as an exact string.
- A file in `public/` has the URL `/public/` and its path, with each part encoded by `encodeURIComponent` and `( ) ' ! *` also percent-encoded. `staticFile()` must return the same text.
- Any other imported file has the URL `/imported/<first 16 digits of its SHA-256>/<name>`.
- Assets are sorted by `path`. Equal files with the same name share one URL, and `bundle.json` lists that URL once.

## What the writing API must provide

The API package, `packages/api` by default, describes itself in its `package.json`:

```json
{
  "bloodVideo": {
    "setup": "./src/setup.ts",
    "jsxRuntime": "./src/jsx-dev-runtime.ts",
    "provides": { "remotion": "./src/index.ts" }
  }
}
```

- `setup` runs before React and before project code. It must define `setTimeout` if the engine has none, because React's scheduler looks for it once, while it loads. It must also define `process.env`.
- `jsxRuntime` exports `Fragment` and `jsxDEV(type, props, key, isStatic, source, self)`. `source` is `{ fileName, lineNumber, columnNumber }`, counted from 1.
- `provides` maps each exact import name to a file. Any other `remotion` or `@remotion/*` import is an error. It never falls through to the npm package.

`react` always comes from the API package, for all code, because react-reconciler only works with the React version it was released with. The command prints the version that the project has installed.

The code is compiled for ES2023 and React runs in production mode.

## Supported imports

- TypeScript, JavaScript and JSX, as ES modules or CommonJS. `compilerOptions.paths` from `tsconfig.json` works.
- `.json`, `.txt`, `.css` and `.module.css`
- Images: `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.svg`
- Video and audio: `.webm`, `.mov`, `.mp4`, `.mp3`, `.wav`, `.aac`, `.m4a`
- Fonts: `.woff`, `.woff2`, `.otf`, `.ttf`, `.eot`

## Diagnostics

| Code | Meaning |
| --- | --- |
| BV1001 | `remotion` or `@remotion/*` import that we do not provide |
| BV1002 | Name that our API does not export |
| BV1003 | File of the npm package reached through an alias or a file path |
| BV1004 | Import not found |
| BV1005 | Node built-in module |
| BV1006 | `react-dom`, which needs a browser |
| BV1007 | File type that cannot be imported |
| BV1008 | Import suffix, such as `?raw` |
| BV1009 | `import()` or `require()` with a computed path. A warning in a dependency, where it may never run. |
| BV1010 | `import.meta` |
| BV1011 | Top-level `await` |
| BV1012 | JSX runtime other than React's |
| BV1013 | Tailwind source that is not compiled |
| BV1014 | `url(/…)` in CSS |
| BV1015 | React major version that we do not support |
| BV1016 | PostCSS settings or a bundler override in `remotion.config.ts`. They are not applied. `--ignore-bundler-settings` accepts that. |
| BV1017 | Code that does not parse |
| BV1018 | Wrong bundler option |
| BV1019 | Any other esbuild warning |

## Limits

- Elements that a dependency creates without JSX have no source position.
- Use of `document` or `window` is not detected. It fails when the code runs.
- A remote `@import` in CSS stays in `styles.css`. The renderer has to load or refuse it.
- `.env` files are not read. `process.env` holds what the API's setup puts there.
- Sass and Less are not supported.
- Bundling into a folder that already holds a bundle leaves its old files in `assets/`. `bundle.json` lists the current ones.

## Tests

`npm test` in the repository root. `test/api-double/` stands in for the writing API and is only for these tests. The npm packages named `remotion` in the tests are decoys that the tests write themselves.

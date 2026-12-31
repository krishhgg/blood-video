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
| `bundle.js.map` | Source map. Paths are relative to the project root and the sources are included, without the source maps in them. An imported `data:` URL with a source map in it ends before that map there. A source map in an input file is ignored, so positions point to the installed or generated file. |
| `styles.css` | Every imported stylesheet, in import order. Empty if there are none. |
| `styles.css.map` | Its source map, without the texts of the files. Paths are as in `bundle.js.map`, and source maps in the files are ignored too. |
| `assets/` | A copy of every imported asset and every file in `public/`, named by its SHA-256. If a font from the [font lock file](../../docs/contracts/font-lock.md) is among them, so is its licence text. |

The output folder must be missing, empty, or hold exactly the files that its `bundle.json` lists, without links. The bundler writes the new bundle to a temporary folder beside it and then swaps the two by renaming. If it is stopped between the two renames, the output folder is missing, and both bundles are beside it with `.old-` and `.new-` in their names. A bundle made before stylesheets had source maps lists its files in another way. It is not recognised, so delete it once.

The same project gives the same bytes in any folder. Files from this repository appear as `blood-video:api/…` and `blood-video:npm/…`.

No file of the bundle names a private folder outside the project. A file of a package that is linked from there has the path that leads to it through `node_modules`. If the project has no such path, as for a package that only the linked one can import, the script and the stylesheet call it `(outside 1)/node_modules/…`, and its source in the maps is `null`. Two kinds of paths may still start with `../`: `../node_modules/…` in a workspace, and files in a folder that is given with `--also-read`. That is on purpose and no leak: the first is part of the workspace, and the user has named the second.

### Assets

`bundle.json` lists each asset by URL. It has no media type: a loader identifies a file by its content.

- `url` is what running code sees. Look it up as an exact string.
- A file in `public/` has the URL `/public/` and its path, with each part encoded by `encodeURIComponent` and `( ) ' ! *` also percent-encoded. `staticFile()` must return the same text.
- Any other imported file has the URL `/imported/<first 16 digits of its SHA-256>/<name>`.
- Equal files with the same name share one URL, and `bundle.json` lists it once.
- The licence of any other font, such as one from an npm package or a file of the project's own, is the project's task: put its text into `public/`. The bundler does not know which text belongs to it.

### Which package a line comes from

After all modules, `bundle.js` defines `globalThis.__bloodVideoLines` as `[[first, last, name], …]`. The property can be deleted and is not enumerable. If it cannot be defined, for example because the project has frozen `globalThis`, loading fails. The table says which lines of `bundle.js`, counted from 1, come from an installed package, with the name in its `package.json`. The ranges are sorted and do not overlap. The writing API uses it to tell a package's use of a clock or of random numbers from the project's own.

- **A line that is not listed is the project's own.** So a gap can only be too strict. A few lines that esbuild adds around a file are not listed.
- The name is `null` for our API, `react`, `react-reconciler` and `scheduler`, wherever they are installed, and for esbuild's helpers. They run functions of others.
- For a caller in `eval` or `new Function`, some engines give no line of `bundle.js`. QuickJS is one. Such a caller counts as the project's own, and so does a stack in which every line has the name `null`.
- The real place of the file decides. A workspace package that is only linked into `node_modules` is the project's own. A file in `node_modules` belongs to its package, also through an alias.

If a module throws, the table is still set. Then `bundle.js` calls `globalThis.__bloodVideoLoadFailed(error)`, if the writing API has defined it, and throws the same error again. So loading still fails. The API may write a better message into the error.

## Packages without side effects

A file that is also loaded with `import()` or `require()` runs only when it is asked for. If a package has `"sideEffects": false`, esbuild 0.28.2 can forget to ask, and a value of the package is undefined. `motionValue` of Motion 15 is an example. So if a project loads an ES module that way, everything is bundled a second time, and the files that lead to such a module are kept. The bundle gets a little larger, and files run that esbuild would otherwise drop. In that bundle, and in the two for loose and strict files, an import of a CommonJS file by a package with `"type": "module"` goes through a small module of ours, because esbuild would otherwise forget that such a package gets all of `module.exports` as the default import, as in Node. Its files then also share one object for `import * as`, except a file that the CommonJS file leads back to: that one gets its own.

## Project root

Without an entry file, the bundler takes the one that `setEntryPoint` names in `remotion.config.ts`, relative to the project root, or else [the first that exists](https://www.remotion.dev/docs/terminology/entry-point) of `src/index`, `remotion/index` and `src/remotion/index`. The root is then the nearest folder above the current one that has a `package.json`.

The entry file always runs, whatever `sideEffects` in the `package.json` of the project says.

The root is the nearest folder above the entry file that has a `package.json`, or the folder given with `--root`. Every file in the bundle must be inside it, also when a link leads to the file. The exception is an installed package that code imports by name, such as a workspace package. A file path to such a package is an error. For anything else, pass a larger folder with `--root`.

Or allow only the folder that is needed, with `--also-read <folder>`, as often as needed. The path is absolute, or relative to the project root as BV1020 names it. `--also-read /` allows every file that the process can read. Nothing else changes: `public/`, `tsconfig.json` and all other settings are still those of the project root, and the npm packages of `remotion` and `react-dom` are refused there too.

## What the writing API must provide

The API package, `packages/api` by default, describes itself in its `package.json`:

```json
{
  "bloodVideo": {
    "setup": "./src/setup.ts",
    "jsxRuntime": "./src/jsx-dev-runtime.ts",
    "reactDom": "./src/react-dom.ts",
    "reactDomClient": "./src/react-dom-client.ts",
    "needsPage": { "react-dom": ["createPortal"], "react-dom/client": ["createRoot"] },
    "googleFont": "./src/google-fonts.ts",
    "window": { "file": "./src/window.ts", "names": ["addEventListener", "removeEventListener"] },
    "provides": { "remotion": "./src/index.ts" }
  }
}
```

- `setup` runs before React and before project code. It must define `setTimeout` if the engine has none, because React's scheduler looks for it once, while it loads. It must also put the user's variables in `process.env`, without replacing what the host has set there.
- `jsxRuntime` exports `Fragment` and `jsxDEV(type, props, key, isStatic, source, self)`. `source` is `{ fileName, lineNumber, columnNumber }`, counted from 1. Elements with a `key` after a spread, which React's own transform sends to `createElement`, come here too, so their children are already in `props`.
- `reactDom` and `reactDomClient` are what code gets that imports `react-dom` and `react-dom/client`. Their default export has the same parts, as in the npm packages.
- `needsPage` names the exports of the two that need a page and whose absence could change a picture. The bundler warns if one of them is still in the bundle.
- `googleFont` exports `googleFont(name, family, files)`. For `@remotion/google-fonts/Inter` the bundler makes a module that calls it with the Latin files that the [font lock file](../../docs/contracts/font-lock.md) of the project lists for Inter. This entry is optional. Without it, such an import is an error.
- `window.file` exports `pageWindow`. For each X in `window.names`, the bundler turns `window.X`, `globalThis.X`, `self.X` and `globalThis.window.X` into `pageWindow.X`, in the project and in packages. It also does so with writing to them, so `pageWindow` has to refuse that. Everything else stays as it is without a window: `typeof window`, `window` alone, `X` alone, `"X" in window`, `const { X } = window`, and a `window` that the code declares itself.
- `provides` maps each exact import name to a file. Any other `remotion` or `@remotion/*` import is an error. It never falls through to the npm package.

`react` always comes from the API package, for all code, because react-reconciler only works with the React version it was released with. The command prints the version that the project has installed. A project can force one React on every installed package, with `overrides` in npm and pnpm. Then the API package would get that one too, so another version than the one in its `package.json` is an error (BV1015).

The API connects to the host, through `bloodVideo.connect`, when the project calls `registerRoot()`. The bundler adds no code for that.

A package can have several builds, listed under `exports` in its `package.json`. The bundler accepts the ones for `browser`, `module`, `import` or `require`, and `default`, and takes the first in the package's own order. It does not take the one for `worker`, although a worker has no `document`, as here: in a package that makes styles, this is often the build for servers, which gives each rule only once, so that later frames could lose it without an error. A build for browsers that calls a part of the page that is missing stops with an error instead. One package is an exception by name: `decode-named-character-reference`, which `react-markdown` needs, gets its `default` build, because the one for browsers reads `&amp;` and the like through an element of the page.

`react-dom` and `react-dom/client` also come from the API package. They can be imported in every way, because many packages import more than they use, and a part that needs a page is BV1006 only when it is called, or for `createPortal` when its result is in the tree. At bundle time these are BV1006, in dependencies too: a name that this version of React does not have, such as `findDOMNode`, any other entry point, such as `react-dom/server`, and the npm package behind an alias or a file path.

If a package in the bundle can still reach a part that needs a page, there is a warning, also BV1006. Such a package often asks whether there is a `window`, and then leaves its dialog or tooltip out without a call that could be reported. Each such part is a small module of its own, and esbuild drops the ones that nobody uses. So other names, passing on and `data:` URLs make no difference, and a project that takes only a button from the same package has no warning. Of `require("react-dom")`, `import("react-dom")`, the default export and a computed name, esbuild keeps all parts, so there the warning also comes for a package that only needs `flushSync()`. If several files import `react-dom` and a part is left, or if everything of it is left and a package imports it, the project is bundled once more, with a copy of `react-dom` for each file. That bundle is not run. It tells which package uses the part, and whether anyone does. If that bundle cannot be made, one warning names all packages that it could be.

The code is compiled for ES2023. `process.env.NODE_ENV` is replaced by `"production"`, so the bundle has the production build of React.

## Strict mode

Each file runs in the mode that its kind asks for. [fixtures/modes](../../fixtures/modes/README.md) has the rules, one small project for each case, and the known differences from Remotion.

If every file is strict, the whole bundle is in one strict function. Otherwise the bundler builds twice more: once with only the loose files, and once with all others. Both results are in `bundle.js`, and only the second is in a strict function. Where a file needs one from the other side, its bundle has a small stand-in that asks for it when the code runs. So each file is there once, and the files run in the same order as in one bundle.

## Supported imports

- TypeScript, JavaScript and JSX, as ES modules or CommonJS. `compilerOptions.paths` from `tsconfig.json` works.
- `.json`, `.txt`, `.css` and `.module.css`
- Images: `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.bmp`, `.svg`
- Video and audio: `.webm`, `.mov`, `.mp4`, `.mp3`, `.wav`, `.aac`, `.m4a`
- Fonts: `.woff`, `.woff2`, `.otf`, `.ttf`, `.eot`

## Tailwind

A stylesheet for Tailwind 4 is compiled, so a project needs no step before. It is one if it, or a sheet that it imports, has `@import "tailwindcss"` or a directive such as `@theme` or `@apply`. All sheets that it imports become one, as with Tailwind's own command.

- **Which version:** always ours, 4.3.5. No code of the project runs, so `@plugin` and `@config` are an error, BV1013. The command prints our version and the one that the project has.
- **If the project has another version,** some rules can differ. For 4.3.3 and 4.3.4 none do. For any other version there is a warning, BV1025, also for version 3 if the sheet imports version 4. This is what differs between the released versions and 4.3.5:

  | The project has | Differs from 4.3.5 |
  | --- | --- |
  | up to 4.3.2 | The default list of fonts, for text that has no font of its own: it starts with `ui-sans-serif, system-ui` instead of `-apple-system`. The grays of `neutral` and `zinc-50` have a hue of 0 instead of none, which shows only where colours are mixed in `oklch` |
  | up to 4.2.4 | Also no rule for `zoom-*`, `scrollbar-*` and `tab-*` |
  | up to 4.1.18 | Also no rule for `inset-s-*`, `pbs-*`, `block-*`, `inline-*` and others of their kind, and for the colours mauve, olive, mist and taupe |
  | up to 4.1.12 | `sr-only` hides with `clip: rect(0, 0, 0, 0)` instead of `clip-path: inset(50%)` |
  | 4.1.5 to 4.1.12 | `transition` covers `visibility` too |
  | up to 4.1.4 | `transition` leaves out `display`, `content-visibility`, `overlay` and `pointer-events`. No rule for `h-lh`, `min-h-lh` and `max-h-lh` |
  | up to 4.1.3 | `transform` alone makes an element the frame for `absolute` children |
  | 4.0 | Also no rule for `mask-*`, `text-shadow-*`, `wrap-break-word` and `bg-size-[…]` |

  Compared were the computed values in Chrome: for the classes of 80 components, one by one and as they stand together, and for all classes without a variant or a value in brackets that 4.0.0 or 4.3.5 lists, most colours left out. The colours were compared as text. In which release a rule appears or changes comes from compiling all those classes with each of the 48 releases.

- **`--project-tailwind`** uses the copy that the project has installed, if it is a finished version 4. Then its code runs in the bundler, **with all rights of the process**, so use it only for a project that you trust.
- **Only that one package is used.** Tailwind finds classes with a native program, and this bundler with its own code. It may find words that are no classes, and then a rule is in `styles.css` that nothing uses. It has found every word that Tailwind 4.3.5 finds, in 609 source files and 160,000 random texts.
- **Rules that nothing can read are left out.** For a word such as `[state=open]:flex` Tailwind writes a rule whose selector is no CSS. A browser ignores it, so it is no error here. Such a mistake in a stylesheet of the project is still BV1017.
- **Errors name the line of the project's own stylesheet.** Tailwind 4.0 does not say where a rule comes from, so there it is the line that imports Tailwind.

These files are searched for classes, as Tailwind does:

| Files | Why |
| --- | --- |
| All files below the project root | Tailwind starts in the folder where its command runs. With `source("../src")` it is that folder, and with `source(none)` none |
| Those that `@source` names, also in `node_modules` | A folder outside the project needs `--also-read` |

These are left out, unless a line of `@source` says otherwise: `node_modules` and `.git`, what `@source not` names, and what the `.gitignore` of the project names by a plain name, a path or an ending such as `*.log`. Other lines of `.gitignore`, and such files in folders below, are not followed. So more files can be searched than by Tailwind, but not fewer. Stylesheets, lock files, `.env` files, pictures, fonts, sound and video are not searched.

**A file of the bundle is not searched because it is in the bundle.** A package in `node_modules` has no rules in Tailwind either unless `@source` names it, and with them the picture would be another one. A class that is put together while the video runs, such as `` `p-[${size}px]` ``, has no rule either, as in Tailwind. It stays on the element.

A remote `@import` moves to the start of the sheet, because it counts only there. Stylesheets for Tailwind 3 are BV1013.

## Diagnostics

The bundler reports BV1001 to BV1025, BV4009 and BV4010 for the font lock file, and BV9003 for a fault of its own, listed in the [Diagnostics contract](../../docs/contracts/diagnostics.md#codes). `--ignore-bundler-settings` accepts BV1016 and bundles without those settings, and the output may then differ.

Settings of `remotion.config.ts` for the video are not applied. Each one that changes the video is BV1016, once, with its name and never with its value:

- **An error if another film or another kind of file would come out:** `setCodec` other than `h264` and `vp9`, `setScale`, `setFrameRange`, `setEveryNthFrame`, `overrideWidth`, `overrideHeight`, `overrideFps`, `overrideDuration`, `setImageSequence`, `setVideoImageFormat("none")`, a pixel format with transparency, and `overrideFfmpegCommand`.
- **A warning if it is the same film:** for the quality (such as `setCrf`, `setX264Preset` and `setVideoBitrate`), the sound, the colour space, other pixel formats, metadata, dark mode and flags of Chrome. `setCodec("vp9")` too, because the name of the output file decides. And a name that is not known here, because the video may depend on it.
- **Nothing** if the value is what happens anyway, such as `setCodec("h264")` or `setScale(1)`, and nothing for settings of the Studio, the browser, the speed and AWS.
- **If it cannot be told** whether the line runs, or what a computed value is, it is a warning. With several calls of a setting that all run, the last one counts.

`setEntryPoint` is used if no entry file is given. If the config reaches `Config` in a way that is not followed, it could set any entry file, so one has to be given: BV1018. `setOutputLocation` and `setOverwriteOutput` are for the render command: the answer of `--json` has them as `command.output` and `command.overwrite`, or `null`. `setStillImageFormat` is only for stills.

`Config` is found by `import`, by `const { Config } = require("@remotion/cli/config")` and by `const cli = require(…)` with `cli.Config`, each as a statement at the start of a line. Any other way to reach it, such as `import()`, the default import or `require(…).Config`, is a warning that names `Config`: any setting may be missing in the report then. If a file has `module.exports` or ends with `.cjs`, it cannot be told whether its lines run, so its settings are only warnings.

Settings files of PostCSS are not reported: Remotion's own bundler does not read them either, unless an override asks for it. The bundler also looks for the override in the files of the project that `remotion.config.ts` imports, without running them. If the config takes in a package, or something that cannot be followed, and there is such a settings file, that is a warning. Code that the config makes while it runs, such as with `eval` or from a file that it reads itself, is not seen.

The public folder is `public/`, or the one that the config sets with `setPublicDir`. Wherever this page says `public/`, it means that folder. A relative path starts at the project's folder, wherever the config file is, and an empty text means `public/`: both recorded from the output of Remotion 4.0.550. The bundler does not run the config, so it uses a folder only if there is one call, with a plain text, and nothing can skip it: not in a condition, a function or a block. Any other folder is BV1016, and with `--ignore-bundler-settings` a warning. If it cannot be told which folder the config sets, because the path is computed or `Config` is passed on, that is a warning too, and `public/` is used. Then make `public/` a link to the folder. A folder outside the project needs `--also-read`, one that does not exist is a warning, and one that has the whole project in it is an error. Nothing is said about a folder that is set by an installed package, by code in a text for `eval`, on the result of another call of `Config`, or by a call that can never run. In a config that does not parse, only the word `setPublicDir` is looked for.

### When a stylesheet is imported

All stylesheets are joined in `styles.css`, so the script cannot see when each would get its place in a page. Therefore `bundle.js` calls `globalThis.bloodVideoCssImported?.()` when a module that imports a stylesheet runs, at the place of the import. It has no arguments, and nothing happens if nobody has set it.

- **Once for each file that a script imports,** at its first import, also for `require()` and `import()` at the moment when they run. A file that comes in only by an `@import` belongs to the file that has the `@import`.
- **Only if the file adds rules to `styles.css`,** itself or by an `@import`.
- A file that comes in both ways is in `styles.css` once, at the later place. The calls do not tell that.
- A stylesheet that is found through a computed path, such as `require("./themes/" + name + ".css")`, has no call.

## Limits

- Elements that a dependency creates without JSX have no source position.
- `import * as` differs from Node in two ways, as in every bundle that esbuild 0.28.2 makes. The object has what every object inherits, so `"toString" in all` is true. And two files that import the same CommonJS file this way mostly get two objects with the same values, so they are not `===`.
- A file of the npm package is recognised by its folder, its manifests and links. A dependency that has copied the code into its own files, with neither, is not recognised.
- The npm package `react-dom` is recognised by the name in its `package.json`. A copy of its code without that file is not recognised.
- A multi-line string of the project loses the name of an outside folder too, if one of its lines is exactly the comment that esbuild writes for a file from there: `// ` and the path.
- If a package is turned off for browsers by one importer and used by another, a source map in it is still followed. Its lines then can have the name of another package, or count as the project's own. What the map names is not in `bundle.js.map` unless it is a file of the bundle with its real text: such a source is `null`, and errors in its code have no place. That is about scripts. A source map in a stylesheet is never followed.
- If the project's own files ask for something that only a browser has, there is a warning, one for each file and name, because the code behind it is left out in silence. It finds `typeof navigator`, `"fetch" in globalThis` and `globalThis.matchMedia`, for the names in `packages/api/src/browser-names.ts` that are not here, unless one of the project's own files gives the name a value on `globalThis`. That counts for all files, also if the value comes later than the question or only under a condition. It does not find a name that is in a variable, `const { fetch } = globalThis`, `Object.assign(globalThis, …)` or `try { localStorage } catch {}`, and it does not know what a package puts on `globalThis`. Dependencies are not checked. Any other use of such a name fails when the code runs.
- An import for its effect alone, such as `import "./setup"`, follows `sideEffects` in the `package.json` that the file belongs to, as in other bundlers. esbuild can drop it.
- A remote `@import` in CSS stays in `styles.css`. The renderer has to load or refuse it.
- Remotion's command gives a video the variables of `.env` or `.env.local`, or of the file that `setDotEnvLocation` names, and every `REMOTION_…` of the shell. They do not reach the video here, and `process.env` holds what the API's setup puts there. The bundler reads only their names. If the code in the bundle reads one of them, that is BV1024, once for each name. If a file of the project takes all of `process.env`, for example to pass it on, that is one BV1024 without a name. Other ways to it are not detected, such as `const p = process; p.env.NAME`. No value is shown or written anywhere.
- Sass and Less are not supported.
- A CommonJS file in loose mode cannot load an `.mjs` file, or a file of a package with `"type": "module"`, through a computed path such as `require("./parts/" + name)`. That is BV1009. Other files work.
- Two `import()` calls of the same ES module in a loose file give two objects with the same contents.
- A file that starts with `("use strict")`, or with the directive written with an escape such as `"use\x20strict"`, `"use\u0020strict"` or a line continuation, is strict here. In the language none of these is the directive.
- A `data:` module is always strict.
- If the tsconfig is strict, an octal number such as `010` in a CommonJS file of the project is accepted.
- The npm package is not recognised behind a `compilerOptions.paths` alias that leads through a link in a `node_modules` folder which is not in or above the root or the importing file's folder, such as `src/sub/node_modules/remotion -> ../../../vendor/rem`. esbuild only reports the real path of the file, `vendor/rem/index.js`.
- A file or folder with a backslash in its name cannot be imported.

## As an npm package

`node scripts/compile.ts <new folder>` makes one package from this one and `packages/api`, because Node runs no TypeScript below `node_modules`. Its name is a placeholder, and nothing is published. To run the tests against the compiled files:

```sh
node scripts/compile.ts dist
NODE_OPTIONS="--import=$PWD/scripts/use-compiled.mjs" node --test packages/*/test/*.test.ts
```

## Tests

`npm test` in the repository root. `test/api-double/` stands in for the writing API and is only for these tests. The npm packages named `remotion` in the tests are decoys that the tests write themselves.

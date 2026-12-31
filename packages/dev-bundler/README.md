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

The entry file always runs, whatever `sideEffects` in the `package.json` of the project says.

The root is the nearest folder above the entry file that has a `package.json`, or the folder given with `--root`. Every file in the bundle must be inside it, also when a link leads to the file. The exception is an installed package that code imports by name, such as a workspace package. A file path to such a package is an error. For anything else, pass a larger folder with `--root`.

Or allow only the folder that is needed, with `--also-read <folder>`, as often as needed. The path is absolute, or relative to the project root as BV1020 names it. `--also-read /` allows every file that the process can read. Nothing else changes: `public/`, `tsconfig.json` and all other settings are still those of the project root, and the npm packages of `remotion` and `react-dom` are refused there too.

A few files are read also through a link that leads out of the project, because projects that share a repository need it: `package.json`, `tsconfig.json`, `.gitignore`, `pnpm-workspace.yaml` and `remotion.config.ts`. They are only read. Nothing in them runs, and their text does not get into the bundle.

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

`react` always comes from the API package, for all code, because react-reconciler only works with the React version it was released with. The command prints the version that the project has installed.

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

- **`--project-tailwind`** uses the copy that the project has installed, if it is a finished version 4, or version 3 for a sheet that needs it. Then its code runs in the bundler, **with all rights of the process**, so use it only for a project that you trust.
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

An override in `remotion.config.ts` that is only `enableTailwind` from `@remotion/tailwind-v4` is no error, because the bundler does the same: `Config.overrideWebpackConfig(enableTailwind)`, or in a function that only returns `enableTailwind(config)`. The documentation of that package shows the second one. With anything else in it, the override is still BV1016, and also if it is not certain that the call runs, such as in a function or behind a condition. As in Remotion 4.0.550, the project's settings for PostCSS are not read with it.

A remote `@import` moves to the start of the sheet, because it counts only there.

### Tailwind 3

We have no copy of version 3, because two of its packages are under Apache 2.0. So a stylesheet for it is BV1013, and the message names `--project-tailwind`. With that option the `tailwindcss` 3 that the project has installed makes the rules.

- **Which sheet is for version 3:** one with `@tailwind base`, `components`, `screens` or `variants`, or with an import such as `tailwindcss/base`. One with only `@tailwind utilities` or `@apply` is, if the project has version 3 installed.
- **The settings are read and never run.** They are in the file that `@config` names, or else in `tailwind.config.js`, `.cjs`, `.mjs` or `.ts` in the project's folder. Only plain data can be read: texts, numbers, lists and objects, also through a `const` of the same file. A function, `...`, a value from an import, a plugin or a preset that is code is an error with its place.
- **Only the settings that we know get to version 3:** `content`, `theme`, `darkMode`, `prefix`, `important`, `separator`, `corePlugins`, `safelist`, `blocklist`, `presets`, `future` and `experimental`, each in its usual form, and an empty `plugins`. Any other name is an error. With `config`, for example, version 3 would run the file that it names.
- **The real path of a file counts.** Settings behind a link that leads out of the project need `--also-read`. For a stylesheet from another folder the `tailwindcss` of the project is used, never one beside that sheet.
- **The files in `content`** are found by the search below, so a folder outside of the project needs `--also-read`. Version 3 gets only their text. A pattern with a group such as `+(a|b)` is an error.
- **An `@import` moves before all rules,** as `css-loader` does it. Another sheet is compiled by itself.
- **Not done:** `autoprefixer` and `postcss-preset-env`, which `@remotion/tailwind` also runs. They rewrite CSS for old browsers. In 176 pictures of common classes they changed nothing in Chrome.
- **The override in `remotion.config.ts`** that is only `enableTailwind` from `@remotion/tailwind` needs no option of its own, in the same forms as the one for version 4. It can have `configLocation` as a plain text, which starts at the project's folder. `@config` in a sheet comes before it. `path.join(__dirname, …)` is still BV1016: in Remotion 4.0.550, `__dirname` is not the project's folder there, and the bundle stops.
- **An override that somebody wrote by hand** is not recognised, so it is BV1016. If the project has version 3 installed, the message names `--project-tailwind --ignore-bundler-settings`. Then Tailwind 3 compiles the sheets, and the rest of the override is left out, whatever it does.
- **Remotion uses the project's settings for PostCSS with this override,** and this bundler does not. So with it, such settings are BV1016, except if they have only `tailwindcss` and `autoprefixer` without options.
  - It looks from the folder of each stylesheet upwards, also above the project, and takes the first folder that has any: `postcss.config.*`, `.postcssrc*`, `.config/postcssrc*`, or `postcss` in `package.json`. Recorded with `remotion bundle` 4.0.550 for `.js`, `.cjs`, `.mjs` and `.ts`, `.postcssrc`, `.postcssrc.json`, `.postcssrc.js`, `.config/postcssrc.json` and `package.json`, and for one folder above the project. Other endings count here too.
  - Here every one in that folder has to be usual, so nobody has to know which comes first. A file outside of the project is not read, only named, unless `--also-read` allows it. In a `package.json` above the project, only `postcss` is looked at.

Tested with 3.4.19: `npm --prefix packages/dev-bundler/test/tailwind-3 ci --ignore-scripts` installs it for the tests.

## Diagnostics

The bundler reports BV1001 to BV1023, BV1025, BV4009 and BV4010 for the font lock file, and BV9003 for a fault of its own, listed in the [Diagnostics contract](../../docs/contracts/diagnostics.md#codes). `--ignore-bundler-settings` accepts BV1016 and bundles without those settings, and the output may then differ.

Settings files of PostCSS are not reported: Remotion's own bundler does not read them either, unless an override asks for it. The bundler also looks for the override in the files of the project that `remotion.config.ts` imports, without running them. If the config takes in a package, or something that cannot be followed, and there is such a settings file, that is a warning. Code that the config makes while it runs, such as with `eval` or from a file that it reads itself, is not seen.

The public folder is `public/`, or the one that the config sets with `setPublicDir`. Wherever this page says `public/`, it means that folder. A relative path starts at the project's folder, wherever the config file is, and an empty text means `public/`: both recorded from the output of Remotion 4.0.550. The bundler does not run the config, so it uses a folder only if there is one call, with a plain text, and nothing can skip it: not in a condition, a function or a block. Any other folder is BV1016, and with `--ignore-bundler-settings` a warning. If it cannot be told which folder the config sets, because the path is computed or `Config` is passed on, that is a warning too, and `public/` is used. Then make `public/` a link to the folder. A folder outside the project needs `--also-read`, one that does not exist is a warning, and one that has the whole project in it is an error. Nothing is said about a folder that is set by an installed package, by code in a text for `eval`, through `Config` from `createRequire`, on the result of another call of `Config`, or by a call that can never run. In a config that does not parse, only the word `setPublicDir` is looked for.

## Limits

- Elements that a dependency creates without JSX have no source position.
- `import * as` differs from Node in two ways, as in every bundle that esbuild 0.28.2 makes. The object has what every object inherits, so `"toString" in all` is true. And two files that import the same CommonJS file this way mostly get two objects with the same values, so they are not `===`.
- A file of the npm package is recognised by its folder, its manifests and links. A dependency that has copied the code into its own files, with neither, is not recognised.
- The npm package `react-dom` is recognised by the name in its `package.json`. A copy of its code without that file is not recognised.
- If a package is turned off for browsers by one importer and used by another, a source map in it is still followed. Its lines then can have the name of another package, or count as the project's own. What the map names is not in `bundle.js.map` unless it is a file of the bundle with its real text: such a source is `null`, and errors in its code have no place. That is about scripts. A source map in a stylesheet is never followed.
- If the project's own files ask for something that only a browser has, there is a warning, one for each file and name, because the code behind it is left out in silence. It finds `typeof navigator`, `"fetch" in globalThis` and `globalThis.matchMedia`, for the names in `packages/api/src/browser-names.ts` that are not here, unless one of the project's own files gives the name a value on `globalThis`. That counts for all files, also if the value comes later than the question or only under a condition. It does not find a name that is in a variable, `const { fetch } = globalThis`, `Object.assign(globalThis, …)` or `try { localStorage } catch {}`, and it does not know what a package puts on `globalThis`. Dependencies are not checked. Any other use of such a name fails when the code runs.
- An import for its effect alone, such as `import "./setup"`, follows `sideEffects` in the `package.json` that the file belongs to, as in other bundlers. esbuild can drop it.
- A remote `@import` in CSS stays in `styles.css`. The renderer has to load or refuse it.
- `.env` files are not read. `process.env` holds what the API's setup puts there.
- Sass and Less are not supported.
- A CommonJS file in loose mode cannot load an `.mjs` file, or a file of a package with `"type": "module"`, through a computed path such as `require("./parts/" + name)`. That is BV1009. Other files work.
- Two `import()` calls of the same ES module in a loose file give two objects with the same contents.
- A file that starts with `("use strict")`, or with the directive written with an escape such as `"use\x20strict"`, `"use\u0020strict"` or a line continuation, is strict here. In the language none of these is the directive.
- A `data:` module is always strict.
- If the tsconfig is strict, an octal number such as `010` in a CommonJS file of the project is accepted.
- The npm package is not recognised behind a `compilerOptions.paths` alias that leads through a link in a `node_modules` folder which is not in or above the root or the importing file's folder, such as `src/sub/node_modules/remotion -> ../../../vendor/rem`. esbuild only reports the real path of the file, `vendor/rem/index.js`.
- A file or folder with a backslash in its name cannot be imported.

## Tests

`npm test` in the repository root. `test/api-double/` stands in for the writing API and is only for these tests. The npm packages named `remotion` in the tests are decoys that the tests write themselves.

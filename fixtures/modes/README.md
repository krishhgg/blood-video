# Strict and loose mode

Each file of a project must run in the mode that its kind asks for. `cases.json` has one small project per case. Any bundler can be tested with it.

- `files` are the files of the project. `src/index.js` is the entry. It needs neither React nor our API.
- `strictTsconfig` says whether the tsconfig is strict. If `files` has no `tsconfig.json`, the project needs one with `"strict": true`.
- `CHECKS` in a file stands for the text of `checks.js`, which is a function. Its results go into the global object `results`, which must exist before the bundle runs. Some files run after a promise.
- `modes` gives the mode for each entry in `results`, and `expected.json` the results for each mode.
- `differs` names the files for which Node 22.24 or Remotion 4.0.550 gives something else, and which of the two.

The rules:

- An ES module is always strict. That includes every `.mts` file, every `.js` and `.ts` file under `"type": "module"`, and a `.ts` file that only imports types.
- A CommonJS file, or a script without imports and exports, is loose, unless it starts with `"use strict"`.
- If the tsconfig is strict, also through a file that it extends, the project's own `.js`, `.jsx`, `.ts` and `.tsx` files are strict too. Its `.cjs` and `.cts` files and all packages in `node_modules` are not.

Without a strict tsconfig, Node gives the same as `expected.json`, apart from one file in `differs`. Node reads no tsconfig, so the other cases are not compared with it.

Remotion was run by hand. It differs in four points, where we follow the language instead:

- It does not see `strict` in a file that the tsconfig extends.
- A `.mts` file without imports and exports is loose.
- A `.ts` file that only imports types is loose, unless the tsconfig is strict.
- A `.ts` file without imports and exports under `"type": "module"` is loose, unless the tsconfig is strict.

There is one more difference. If the tsconfig is strict, Remotion lets the project's own files see a function outside the block that declares it. In an ES module we do not copy that, because strict mode has no such thing. For the mode `strict through the tsconfig`, `expected.json` leaves this check out, and both results are fine.

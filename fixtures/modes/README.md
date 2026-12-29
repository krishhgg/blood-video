# Strict and loose mode

Each file of a project must run in the mode that its kind asks for. `cases.json` has one small project per case. Any bundler can be tested with it.

- `files` are the files of the project. `src/index.js` is the entry. It needs neither React nor our API.
- `strictTsconfig` says whether the project also has a `tsconfig.json` with `"strict": true`.
- `CHECKS` in a file stands for the text of `checks.js`, which is a function. Its results go into the global object `results`, which must exist before the bundle runs. Some files run after a promise.
- `modes` gives the mode for each entry in `results`, and `expected.json` the results for each mode.

The rules:

- An ES module is always strict.
- A CommonJS file, or a script without imports and exports, is loose, unless it starts with `"use strict"`.
- If the tsconfig is strict, the project's own `.js`, `.jsx`, `.ts` and `.tsx` files are strict too. Its `.cjs` files and all packages in `node_modules` are not.

Node 22.24 gives the same results for every case without a strict tsconfig, and Remotion 4.0.550 for every case, with one exception. If the tsconfig is strict, Remotion lets the project's own files see a function outside the block that declares it. In an ES module we do not copy that, because strict mode has no such thing. For the mode `strict through the tsconfig`, `expected.json` leaves this check out, and both results are fine.

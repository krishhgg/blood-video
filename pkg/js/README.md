# bvideo.js

Runs a project's JavaScript in QuickJS-ng. `src/runtime.blood` has the interface. [The decision](../../docs/decisions/js-engine.md) says why this engine and what we measured.

## Memory

`memory_limit_bytes` covers what the engine holds while JavaScript runs. It does not cover the parser, because QuickJS-ng's parser can read past a buffer after a failed allocation. The parser also works for `eval` and `new Function`. So three rules limit it:

- **Code over `max_source_bytes` is refused before it is parsed.** The error names its size and the limit. The default is 8 MiB. Our largest bundle, with React and not minified, has 0.6 MB.
- **Regular expressions stay under the memory limit**, also while a bundle is parsed. Their compiler checks its allocations. Without this, the 8 bytes of `/\p{L}/u` take 20 KiB, and other classes more.
- **After parsing, the memory limit counts again.** If the code is over it, the call fails with `OutOfMemory` and so does every later one. The project cannot catch this error.

**The worst case:** for a moment, the parser can take 2.2 GB on top of the limit with the default of 8 MiB. That is 263 bytes for each byte of source, the most among about 75 kinds of code we tried:

| Source | Parser memory for each byte |
| --- | ---: |
| Our bundles | 8 |
| `[1,1,1,…]` | 22 |
| Many small functions, `[x=>x,x=>x,…]` | 149 |
| Functions in functions, `_=>_=>…` | 245 |
| Empty templates in a row, <code>f\`\`\`\`\`\`…</code> | 263 |

There may be worse code that we did not find. To run projects from strangers, choose a smaller `max_source_bytes` and also limit the memory of the process from outside.

The parser cannot be interrupted either. Its time grows with the square of the number of variables in one scope: 1 MiB of `var v0;var v1;…` takes 4 seconds, and 2 MiB takes 16.

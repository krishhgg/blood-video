# bvideo.js

Runs a JavaScript bundle and turns frame numbers into bytes. It embeds [QuickJS-ng 0.19.0](vendor/quickjs-ng/UPSTREAM.md). [The decision](../../docs/decisions/js-engine.md) says why.

```blood
let rt = bvideo.js.Runtime.open(bvideo.js.Config { random_seed: 7 })?
defer bvideo.js.Runtime.close(move rt)
rt.load_source("bundle.js", source)?
let list = rt.compositions(props_json)?                          // JSON
let out = rt.evaluate("Title", props_json, frame, time_ms)?      // out.made, out.ops, out.diagnostics, out.fonts, out.stack
```

Provide `bvideo.js.Engine`, and set `allow_ffi: true` on the dependency.

**Load only one project bundle into each `Runtime`.** With the writing API, a second one stops with a `TypeError`. After an error, open a new `Runtime` too.

A bundled project connects once, while it loads:

```js
bloodVideo.connect({
  // The list that Runtime.compositions returns as JSON, or a promise of it. The host does not look inside it.
  // `composition` and `overrides` are only there if the caller gives them.
  compositions({ props, composition, overrides }) {},
  // { made: true, ops: Uint8Array, diagnostics: [], fonts: [], stack: null }, or a promise of it while still waiting
  evaluate({ composition, frame, props, compares }) {},
  // Labels of what is pending, for the error if a frame never becomes ready
  waitingFor() {},
});
```

`ops` is one SceneOps message. The host does not look inside it. `diagnostics` holds plain objects and comes out as a JSON array. A `toJSON` counts as in `JSON.stringify`, but not if it comes from `Array.prototype` or `Object.prototype`, so a project cannot remove reports or fonts with it. `stack` is the text of the stack if the project threw. `props` is an object that the host makes from JSON text. `compares` is the last argument of `Runtime.evaluate`, `true` if it is left out. `false` tells the writing API that a check has made this frame before, so it need not look again whether [a listener for `resize`](../../packages/api/README.md#resize) does the same each time. Frames can come in any order, so the tree after a frame must depend only on that frame. A `WeakRef` always keeps its target, and a `FinalizationRegistry` never calls back, because both would otherwise show what earlier frames did to memory. What a `WeakRef` holds counts toward the memory limit until the `WeakRef` itself is gone, at the latest until the runtime closes.

**A module can read the props of the render while it loads**, if the caller gives them before the load:

```blood
rt.set_input_props(props_json)?   // the JSON text of an object
rt.load(cache)?
```

The bundle finds this text in `bloodVideo.inputProps`. Without the call, the property does not exist. After a load has begun, the call fails with `BadInput`, because nobody would read the text. If the call fails, do not load: the bundle would get the props from before, or none. The host does not look at the text. The writing API checks it if it [reads the input props](../../packages/api/README.md), and then it also refuses a later request with other props. A bundle that does not read them ignores the text without a word, even if it is not JSON. A module may keep what it has read, so other props need another runtime. The compiled bundle does not contain them, so all runtimes can still share one cache.

`rt.set_metadata(text)` puts a text into `bloodVideo.metadata` by the same rules. It is for the values that a project calculates once for the whole render: `rt.compositions(props, .Some("Title"))` names one composition in the request, and a third argument can add `overrides`, such as `{ "width": 1080 }`. The bundle can answer with such a text, and every runtime that makes frames gets the same one.

**`Config.time` says what the writing API does when the project asks for the time or a random number.** `.Stops`, the default, makes both errors. `.FollowsVideo` lets [the time follow the video](../../packages/api/README.md#time-that-follows-the-video): then evaluate every frame from 0 on, in order, and open another runtime to go back or after an error. `.Asks` is like `.Stops`, and `rt.uses_time()` says afterwards whether the project has asked, also in a call that failed. The bundle finds the choice in `bloodVideo.time` (nothing, `"asks"` or `"video"`) and answers with `bloodVideo.usesTime()`. The host's own clocks and timers do not change, so a bundle without the writing API behaves the same with all three.

**With the writing API, a project cannot reach `bloodVideo`.** The API takes `connect` and `SceneWriter` and then removes the global, before the first module of the project runs. Otherwise a component could connect another project, and the pictures would change without a report. A bundle that does not use the writing API keeps the global.

There is also a smaller interface for benchmarks and tests. `bloodVideo.onFrame((frame, timeMs) => bytes)` registers a function, and `Runtime.render` calls it.

**`made` says whether there is a picture.** It is `false` if a component threw, if the frame never got ready, or if there is no such composition or frame. Then `diagnostics` has an error, and the caller must not lay out its tree as this frame. It can be `true` with an error in `diagnostics`: then there is a picture, but a wrong one. The object must have it as its own property. If it is missing or `null`, the bundle is from another version of the writing API, and `evaluate` fails with `OtherVersion`. Anything else that is not a boolean is a `BadFrameResult`.

**A failed frame gives an `ops` too.** From the writing API this is a message of 24 bytes with the frame number, no operations and no audio. By the contract it is right: `ops` is always one whole SceneOps message, and this one changes nothing. So the tree is still the one of the last good message, and the next message builds on it. It is not the tree of the failed frame. **If `diagnostics` has an error, do not draw the frame.** A host that calls the API's `start()` and `poll()` itself gets no message for a failed frame, and must keep its tree. That leads to the same tree. An empty `ops` of 0 bytes is not a SceneOps message.

`fonts` lists the font files that the text may use. JavaScript has been told that they are loaded, because it cannot wait for files yet. A later frame can list more than an earlier one. **Whoever draws a frame must check the list of that frame, load every new file first, and stop with an error if one fails.** Otherwise text comes out in another font without a word.

`bloodVideo.SceneWriter` writes a SceneOps message in C, because writing bytes one by one is slow in an interpreter:

```js
const writer = new bloodVideo.SceneWriter(frame);
writer.create(1, "div", { file: "src/Title.tsx", line: 8, column: 5 }); // or null without a source
writer.setStyle(1, "opacity", "0.5");
writer.insert(1, 0, 0); // id, parent, before
const ops = writer.finish(); // a new Uint8Array
```

The other methods are `createText`, `remove`, `setText`, `setClass`, `removeStyle`, `setAttribute`, `removeAttribute` and `setSource`. Each writes the operation of that name in [SceneOps](../../docs/contracts/scene-ops.md). There is no method for audio yet, so the audio list is empty.

- A wrong argument throws a `TypeError` and writes nothing: numbers that are not whole or out of range, NaN included, values that are not strings, empty names, and file names that are not relative with `/`. The writer does not know the tree, so it cannot tell whether a node exists.
- `finish()` returns `null` if the message is larger than the contract allows. The calls before it do not throw for that. After `finish()`, every call throws.
- Half of a surrogate pair becomes U+FFFD.
- The class and its methods cannot be changed, because a changed writer would give a wrong picture without an error. This holds for every bundle.

The interface is not frozen before the end of phase 1. One question is open: how a frame gets files. Either JavaScript calls the host, or a frame returns "waiting for this file" and Blood calls again. JavaScript cannot load files today.

## After an error

After any error from a call that ran the bundle, its state is unknown. A React update may have stopped in the middle, for example. The runtime then refuses every later call with `Failed`. Close it and open another.

**One question is allowed after a load that failed.** The project may have thrown at the top of a module, and then only the bundle knows the diagnostics. `rt.load_problems()` asks once and returns JSON:

```js
bloodVideo.onFailedLoad((error) => ({ diagnostics: [], explained: false })); // set before the project's modules run
```

`explained` says whether `error` is one of the diagnostics. The writing API then puts it last, so the stack of the failed load belongs to that one. If not, report the error of the load too. The host does not look inside the answer. It runs no promise jobs and no timers for it, and the runtime still refuses every other call.

The answer is nothing if the load ran out of memory, passed `run_limit_ms` or ran timers without end, if the script does not parse or sets no such function, and if the function throws. Then the error of the load is all there is. After too deep recursion the question is allowed, because the stack is free again.

`BadInput`, `BadCache`, `NoFrameHandler` and `NotConnected` come before anything runs, so the runtime stays usable.

## Memory

`memory_limit_bytes` covers what the engine holds while JavaScript runs. The JSON of a result counts too. It does not cover the parser. The parser also works for `eval` and `new Function`. So three rules limit it:

- **Code over `max_source_bytes` is refused before it is parsed.** The error names its size and the limit. The default is 8 MiB.
- **Regular expressions stay under the memory limit**, also while a bundle is parsed. Their compiler checks its allocations. Without this, the 8 bytes of `/\p{L}/u` take 20 KiB, and other classes more.
- **After parsing, the memory limit counts again.** If the code is over it, the call fails with `OutOfMemory`, the project cannot catch that, and every later call fails with `Failed`.

**How large real code is:** we bundled 94 small projects with React, not minified. The middle one has 0.8 MB and the second largest 1.6 MB. The largest has 12.0 MB, because it contains every language and theme of shiki. For such a bundle, raise `max_source_bytes` in the runtime that compiles.

**Give runtimes that load a cache a small `max_source_bytes`.** `rt.load(cache)` parses nothing, so the size of the bundle does not matter there. The limit then only counts for `eval` and `new Function`. We suggest 256 KiB (`262144`). We ran the 94 projects and 84 bundles with one npm package each, four frames of every composition. Only four of them parsed any code while they ran, and the longest text had 1,934 bytes. Not every bundle got through all its frames, and other options of a package can make longer texts. With this limit, eight runtimes that parsed the worst code below at the same time took 0.51 GB together, measured on arm64 Linux. With 8 MiB each it would be about 18 GB, calculated.

**One block can go over the limit, by its rounding.** The limit is compared with the size that the engine asks for. What counts as in use is the size that the system gives, which is rounded up. So the last block before the limit can end a little beyond it, and then nothing more fits until something is freed. How much that is depends on the system:

- Blocks of up to 504 bytes come from the engine's own pages, and go over by at most 39 bytes.
- On Linux with glibc, larger blocks go over by up to 39 bytes, and large ones that get pages of their own by almost a page.
- [macOS](https://github.com/apple-oss-distributions/libmalloc/blob/main/src/thresholds.h) rounds blocks of up to 32 KiB to at most 512 bytes. Larger ones get whole pages, of 16 KiB on Apple silicon, or a multiple of 32 KiB on a computer with 32 GiB of memory or more.

**The worst case of the parser:** `memory_limit_bytes` does not stop the parser. For a moment, it can take 2.2 GB on top of the limit with the default of 8 MiB, and 4.4 GB with 16 MiB. That is 263 bytes for each byte of source, the most among about 75 kinds of code we tried:

| Source | Parser memory for each byte |
| --- | ---: |
| Our bundles | 8 |
| `[1,1,1,…]` | 22 |
| Many small functions, `[x=>x,x=>x,…]` | 149 |
| Functions in functions, `_=>_=>…` | 245 |
| Empty templates in a row, <code>f\`\`\`\`\`\`…</code> | 263 |

Compiling eleven real bundles of 1.2 to 12 MB, with writing the cache, took 9 to 12 bytes for each byte of source. There may be worse code that we did not find. For [projects from strangers](#projects-from-strangers), choose a smaller `max_source_bytes` and also limit the memory of the process from outside.

**`run_limit_ms` cannot interrupt the parser.** Its time counts, but the limit is only checked while JavaScript runs. So a call can take much longer than the limit, and it may fail only after the parser is done. The parser's time grows with the square of the number of variables in one scope: 1 MiB of `var v0;var v1;…` takes 4 seconds, and 2 MiB takes 16.

**A call during which any allocation failed is an error**, also if JavaScript or QuickJS-ng ignored it. Otherwise a frame could come out with parts missing. A call that would have recovered and given the right bytes can fail too.

## Projects from strangers

**The engine is not a security border.** Run a project that you do not trust in its own process. That process should have no access to files, network or secrets that the project must not see, and limits on time and memory from outside. Neither `memory_limit_bytes` nor `run_limit_ms` can stop [the parser](#memory). The limits of this package stop mistakes, not attacks.

QuickJS-ng has open reports of memory faults that JavaScript can cause:

- [#1902](https://github.com/quickjs-ng/quickjs/issues/1902) and [#1917](https://github.com/quickjs-ng/quickjs/issues/1917) list many. Both come from reading the code, and #1917 says that nothing in it was reproduced on QuickJS-ng. **We have not checked either list.**
- [#2000](https://github.com/quickjs-ng/quickjs/issues/2000) describes faults in the compiler after a failed allocation. **We have reproduced these** in 0.19.0. [#2007](https://github.com/quickjs-ng/quickjs/pull/2007) is an open fix, which we have not tried. The host avoids them by lifting the memory limit while the parser runs. That does not help if the system itself has no memory left.

The project takes security reports only as public issues.

## Threads

A `Runtime` starts no threads, and takes no locks unless it has a [desk](#questions-about-sizes). Any thread may use it, one at a time. For parallel rendering, open one per thread and give each a contiguous range of frames.

The JavaScript stack never takes more than the calling thread has left, so endless recursion throws a `RangeError`. A thread with 512 KiB, as on macOS, leaves JavaScript about 380 KiB. Give a rendering thread 2 MiB or more, so that deep component trees fit.

## Same input, same bytes

A bundle cannot read anything about the machine or the moment it runs on:

| JavaScript | What it gets |
| --- | --- |
| `**` and the 22 Math functions that platforms round differently, such as `Math.sin` | FDLIBM, with the same bits on every platform |
| `Math.random()` | Starts again at every frame from `random_seed` and the frame number |
| `Date.now()`, `new Date()` | `epoch_ms` plus the frame's time, always in UTC |
| `performance.now()` | Exactly the frame's time when the frame starts |
| `setTimeout`, `setInterval` | Virtual time. A 5-second timer that a frame waits for costs no real time. The numbers they return depend only on the frame |

One case still depends on which frames a runtime rendered: a random number that a component keeps, for example in `useState`. A runtime that starts at frame 100 creates it at frame 100, not at 0. `stats().used_random()` tells you when a bundle calls `Math.random()`, so that a check can warn.

NaN is the other exception. The Math functions return one fixed NaN, but plain arithmetic such as `0 / 0` sets a different sign bit on x86-64 and arm64. Code that writes raw floats should write one fixed NaN.

## Changed built-in objects

If a component runs `Array.prototype.flat = …`, every later frame of that runtime has the change, and the frames of other runtimes do not. The video would depend on the number of runtimes. So after every `evaluate`, the host compares the built-in objects with their state after loading. Each object that differs gives an error `BV3015` in `diagnostics`, for at most eight objects. It names the object and one property. The report comes again with every later frame, because the change is still there.

**Changes at the top of a module are fine**, so polyfills work. They run in every runtime before the first frame. The same holds for timers that the project sets there.

A bundle may go on loading in its first call. The writing API does, because it runs the project's first timers itself. Such a bundle calls `bloodVideo.loaded()` once when nothing of its loading is left and no frame has begun. The built-in objects as they are then count as right.

The check covers everything that can be reached from the global names of the engine: functions, prototypes, accessors and what replaced them while loading, such as the `Date` of the writing API. It also covers `FontFace` and its prototype, `Error.prepareStackTrace` and `Error.stackTraceLimit`, `performance`, `queueMicrotask`, and the prototype of `globalThis`. It does not find:

- a change that is undone before the frame ends
- new global names, and variables of modules
- properties of a built-in method, such as `Array.prototype.push.x = 1`
- objects inside of what the project added to a built-in object while loading, such as `Math.mine.x` after `Math.mine = { x: 1 }`
- other values in the elements of `Array.prototype`, if it already had elements after loading. Only their number is compared.
- `Array.fromAsync`, `Iterator.zip` or `Iterator.zipKeyed` in the place of another one of these three
- `console`, `process`, timers and what the writing API adds, such as `document`, except `FontFace`
- changes in `Runtime.render`, which has no diagnostics

**The check is for changes by accident, by a library or by a polyfill.** A project that hides its own changes on purpose, for example with a `Proxy` as the prototype of `Array.prototype`, can always deceive itself. We do not try to prevent that. The host keeps a number of 32 bits for each property and not the property itself. That finds mistakes, but someone could look for another value with the same number.

It also reports changes that would do no harm, such as a polyfill that a component installs when it is first used. Install it at the top of a module instead.

A change while the compositions are listed is reported by the next frame of the same runtime.

## Names that nobody defined

`try { localStorage.getItem("a") } catch {}` goes one way in a browser and another way here, and the project hides the error. So the host notes each name for which JavaScript throws "x is not defined", whether or not the error is caught.

`bloodVideo.takeUndefinedNames()` returns these names as an array of strings, each once, in the order of their first use, and forgets them. The names from loading stay until the first call. After that, every frame begins with an empty list, so the list of a frame does not depend on the frames before it.

**The list holds at most 256 names.** If there were more, the array has `names.more === true`, otherwise `false`. This stays set until the list is taken, also into later frames, so it is never lost. Report then that the list is not complete.

- **A project may ask only once**, for example if it keeps the answer in a variable. Then the name is in the first frame that each runtime makes, and that depends on the number of runtimes. So report a name without its frame, and once per video.
- **What is the same in every run:** if every frame takes the list after all its code has run, and none has `more`, all lists together have the same names, whatever the number of runtimes and the order of the frames. This assumes that the code of the project asks for the same names in every order, apart from asking only once.
- **What is not:** once a list has `more`, a name can be missing from the whole video, and another order of the frames can list it. Whether a list has `more` can depend on the order too.
- **It is also in the list if a name is misspelled.** Only the caller knows which names a browser has.
- **Not in the list:** `typeof x`, `"x" in globalThis` and `globalThis.x`, which throw nothing, and variables that are used before their `let`.

## Waiting

While a frame's promise is pending, the host runs promise jobs, then the next timer, and repeats. It fails the frame when:

- no job or timer is left, so the promise can never settle (`Stalled`)
- the next timer is due after `wait_limit_ms` of virtual time (`WaitLimit`)
- 10,000 timers ran in a row while virtual time stood still (`WaitLimit`)
- the call has run for `run_limit_ms` of real time (`RunLimit`)
- a promise was rejected and nobody handled it (`Exception`)

`Stalled` and `WaitLimit` include the labels from `waitingFor()`.

**`run_limit_ms` cannot stop every endless call.** QuickJS-ng checks it between steps of JavaScript, in regular expressions and in some built-in functions. These never check it:

- `concat`, `copyWithin`, `flat`, `join`, `reverse`, `shift`, `slice`, `sort`, `splice` and `unshift` of `Array.prototype`. They visit every index of a huge length, even if nothing is there and no memory is used. `Array.prototype.join.call({ length: 2 ** 53 - 1 }, '')` would run for years, and `new Array(2 ** 32 - 1).join('')` for about a minute.
- `indexOf` of strings that are both long: `('a'.repeat(2e6) + 'c').indexOf('a'.repeat(1e6) + 'b')` compares a million characters at each of a million places.
- Large BigInts: `(2n ** 1048500n).toString()` takes about 4 seconds.
- The parser, also for `eval` and `new Function`. [Memory](#memory) says how long it can take.

There may be others. **[Projects from strangers](#projects-from-strangers) need a time limit on the whole process, from outside.**

Timers that are left when a frame is done are dropped, so that they cannot change a later frame. `stats().left_timers()` says that it happened. Timers set while the bundle loads run before `load` returns, also in virtual time. Intervals that are left then are dropped in the same way.

At most 10,000 timers can wait at once. They count towards `memory_limit_bytes`.

## Questions about sizes

A project can read the size of an element in the middle of a frame, and only the layout knows it. So the script waits while another thread answers. The thread that has the tree and the fonts opens a `Desk` and answers there. The runtime runs on a second thread and is opened with the key of the desk:

```blood
let desk = bvideo.js.Desk.open()?
defer bvideo.js.Desk.close(move desk)
// A second thread calls Runtime.open_at(config, desk.key()) and evaluates frames there.
match desk.next() {
    .Asked(q) => desk.answer([12.5, 40.0]), // or desk.refuse("why it cannot be said")
    .CallEnded => (),                       // evaluate or compositions has ended: its result is ready
    .Left => (),                            // the runtime is closed
}
```

A question has the operations since the last question (`q.ops`, a whole SceneOps message, or none if nothing has changed), the element (`q.node`) and every font that text may use now (`q.fonts`). Those operations will not come again in the frame's own `ops`. In the bundle it is `bloodVideo.sizes(ops or null, node, fonts as JSON)`, which returns the numbers. `bloodVideo.visiblePart` takes the same and asks for what the elements around it leave of its border box; `q.about` says which one it is. `bloodVideo.computed(ops or null, node, fonts as JSON, name)` asks for a value of the computed style, such as `background-color`: the name is in `q.name`, and the answer is a text, given with `desk.answer_text(…)`. All of them share one row of operations, so each operation comes once. `bloodVideo.soundLength(asset)` asks how long a sound file is, for a sound that repeats. It is not about an element: the asset is in `q.name`, and `q.ops`, `q.node` and `q.fonts` are empty. `bloodVideo.soundRange(asset, channel)` asks for the lowest and the highest sample of a channel, which is in `q.node`. `bloodVideo.soundSamples(asset, channel, start, count)` asks for a piece of it, with `q.start` and `q.count`; the answer goes back with `desk.answer_bytes(…)`, and the script gets an `ArrayBuffer`. Operations that wait at that moment come with the next question about an element or with the frame.

`bloodVideo.fetch(text)` asks for files from the web or of the project. The text is in `q.name`, the answer is a text, and `pkg/js` looks at neither: the writing API and the renderer agree on them. `bloodVideo.body(number, asText)` then gets the bytes of one answer, given with `desk.answer_bytes(…)`, as an `ArrayBuffer` or as the text that a browser makes of them: UTF-8, without a BOM, and with U+FFFD for each wrong part. The number is in `q.node`. A script can ask both also while it loads. The bytes count toward `memory_limit_bytes` once they are in the script; the copy on the way does not.

`bloodVideo.rule(text)` asks whether a browser takes a CSS rule, for `insertRule()`. The rule is in `q.name`, and the answer is a text. A script can ask this also while it loads.

Without a desk none of these functions exists. The host does not look inside the operations, the numbers, the texts or the bytes.

- **Nobody waits for a thread that is gone.** If the desk is closed, the call fails, also if the script catches the error. If the runtime closes, cannot be opened or its call ends, `next()` says so. A thread that ends before it opens a runtime must call `leave()` on the key.
- `run_limit_ms` also ends the waiting for an answer. It does not stop the thread that answers. Only the time of `bloodVideo.fetch` does not count, so whoever answers it needs a limit.
- After `refuse`, the script gets an `Error` with the text. The script can catch it, so the bundle has to report it itself.
- A question without an answer is refused at the next `next()`, and so is one whose list of fonts cannot be read.

## What JavaScript has

ES2023 and later, `queueMicrotask`, `performance`, timers, `console` and `process.env.NODE_ENV`, set to `production`. Read console output with `take_log()`. It keeps up to 1 MiB between two calls, then adds a line that says the rest is dropped.

**A regular expression can have at most 254 groups.** With more, it is a `SyntaxError: too many captures`. The specification allows more, and browsers accept them.

**To colour code with shiki, use `shiki/core` with the JavaScript engine and import single languages.** A bundle with the whole `shiki` package has 11.6 MB, more than the default of `max_source_bytes`, and its other engine needs WebAssembly, which is not here. In shiki 4.8.3, 13 languages have an expression with more than 254 groups and stop with the error above: `angular-ts`, `astro`, `hack`, `html`, `javascript`, `jsx`, `mdc`, `objective-c`, `objective-cpp`, `tsrx`, `tsx`, `typescript` and `vue-vine`, and languages that contain them, such as `vue` and `svelte`.

It has no `Intl`, `fetch`, `URL`, `TextEncoder`, `structuredClone`, `MessageChannel` or DOM. Without `Intl`, `toLocaleString()` does not format for a language.

**A known fault in QuickJS-ng 0.19.0:** on a `Proxy`, which `process.env` is in the writing API, `Object.defineProperty(process.env, "K", { value: "k", writable: true })` stops with `TypeError: proxy: inconsistent defineProperty`. Write `process.env.K = "k"` or add `configurable: true` instead.

## Cache

```blood
let cache = compiler.compile("bundle.js", source)?
defer Cache.close(move cache)
rt.load(cache)?
```

A cache is the compiled bundle, and loads about 8 times faster than the source. `load_source` runs a bundle without one.

**A renderer must compile once and load the cache in all its runtimes.** The memory limit of the project is met only this way. With `load_source`, every runtime parses the bundle and has a copy of its text. [The decision](../../docs/decisions/js-engine.md) has the numbers.

1. Open a runtime only for compiling, call `compile`, and close it. On Linux with glibc, closing it gives the parser's memory back to the system.
2. Then open the runtimes that render, on any threads, and `load` the cache in each. This may be at any time before `Cache.close`, also in several runtimes at once.
   A thread from `std.sys.Thread.spawn` cannot borrow the cache. Give it `cache.key()`, and call `load_key`.
3. Call `Cache.close` when no more runtimes will load it. Those that did go on.

The process has the source and the compiled code once, however many runtimes load them. They do not count towards `memory_limit_bytes`, but what a runtime makes from them does. The limits of a runtime also hold for a cache that another runtime compiled. The memory is freed after `Cache.close`, when the last of these runtimes closes. `fn.toString()` returns the same text with and without a cache.

QuickJS-ng trusts compiled code completely, and forged code can take over the process. So a cache exists only in the process that compiled it: there is no way to save one to a file or to make one from bytes.

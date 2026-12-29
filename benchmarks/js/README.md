# JavaScript engine benchmark

Our own React scene in QuickJS-ng, V8 and JavaScriptCore. It has 500 nodes and 150 frames, and every card moves in every frame. [The decision](../../docs/decisions/js-engine.md) has the results.

The scene writes changed properties to a private test buffer (`scene/change-buffer.js`). Only that file knows the format.

## Run it

From the repository root, with Node 22 or newer:

```sh
mkdir -p benchmarks/js/out
blood build bvideo.bench.js.main --release -o benchmarks/js/out/bench
cd benchmarks/js
node measure.mjs run out/results.jsonl 10     # about a minute; waits while the machine is busy
node measure.mjs summarize out/results.jsonl
```

`node measure.mjs run FILE 10 any-load` does not wait for a quiet machine. For cost by clip length and scene size, first build the scene as below, then run `node measure.mjs length out/length.jsonl 3`.

JavaScriptCore, on a Mac with the Xcode command line tools:

```sh
./run-jsc.sh 10 out/jsc.jsonl
node measure.mjs summarize out/jsc.jsonl      # only this line needs Node
```

`blood test` also runs `bundles/order-check.js`. It renders frames in forward, shuffled and reverse order and checks that each frame's tree is the same every time.

Math results against the V8 inside your Node:

```sh
out/bench frames ../../pkg/js/fixtures/math-sweep.js 37 out/math.bin
node compare-math.mjs
```

To change the scene, edit `scene/`, then run `npm ci && npm run build` there. That also writes `out/animation.js` and `out/react.js`, which leave out parts of the work to show where the time goes.

## Where the time of a frame goes

`profile/profile.sh` runs a bundle of the writing API in the native engine and splits the time of a frame into parts. It needs Clang and Python 3. It has code for macOS, but has only run on arm64 Linux so far. From the repository root:

```sh
mkdir -p benchmarks/js/out
node benchmarks/js/profile/bundle.mjs packages/api/test/fixtures/moving/src/index.tsx benchmarks/js/out/moving.js
benchmarks/js/profile/profile.sh benchmarks/js/out/moving.js Moving 300
```

It prints a hash of all messages. A change that only makes a frame faster must not change it.

- The frame times are processor time from a run without the sampler. The sampler interrupts a second run about 1,000 times a second and notes the C and JavaScript stacks. The parts are shares of those samples.
- A built-in function, such as `Map.set`, counts for the JavaScript function that called it.
- Freeing an object when its last reference goes away counts for the code that dropped it. "Cycle collector" is only the search for objects that refer to each other.
- The program is compiled with the flags of `pkg/js` and frame pointers.

The scene has 500 elements, each a component with a new transform, opacity and colour in every frame. This is the bundle of the writing API at cbcf4f1, which is not on `main` yet. On a shared 16-core arm64 Linux machine, one runtime, 300 frames in order, message hash `c08412eab347fb23`:

| Part | Time per frame | Share |
| --- | ---: | ---: |
| Writing the message (`wire.ts`) | 8.5 ms | 34% |
| React | 5.5 ms | 22% |
| Reading styles and attributes (`style.ts`, `sources.ts`) | 4.3 ms | 17% |
| Comparing with the last frame (`tree.ts`) | 2.5 ms | 10% |
| API functions that the project calls | 2.1 ms | 9% |
| Project code | 1.4 ms | 6% |
| Other API code | 0.3 ms | 1% |
| Host, crossing in and out | 0.04 ms | 0.2% |
| Cycle collector | 0.01 ms | 0.0% |
| **Whole frame** | **24.7 ms** | |

The 95th percentile is 25.8 ms. Of the whole frame, 0.8 ms go to freeing objects and 16.2 ms to running bytecode.

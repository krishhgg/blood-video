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

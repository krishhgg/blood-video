// What a project does while it loads. It holds for every frame.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";

const { frame, Replayer } = await import("./engine-host.ts");
const { Composition, registerRoot } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");

const uuid = crypto.randomUUID();
const bytes = crypto.getRandomValues(new Uint16Array(3));
const more = crypto.getRandomValues(new Uint16Array(3));
try {
  void document.title;
} catch {
  // A project may look for a browser and go on without one.
}
setTimeout(() => { throw new RangeError("too far"); }, 5);
setTimeout(() => void Math.random(), 10);
// Each of these is reported once, not once for each time.
let turn = 0;
setInterval(() => { throw new SyntaxError(`turn ${++turn}`); }, 1);
setInterval(() => {
  try {
    void document.body;
  } catch {
    // And again.
  }
}, 1);
registerRoot(() => h(Composition, { id: "A", component: () => h("p", null, uuid), width: 6, height: 4, fps: 30, durationInFrames: 2 }));

test("random values are a fixed series while the project loads", () => {
  // Written down from the first run. They must never change from run to run.
  assert.equal(uuid, "3c5e81b4-0c5e-468e-84a3-406c97d63cfb");
  assert.deepEqual([[...bytes], [...more]], [[21468, 34990, 6711], [20754, 46369, 24981]]);
});

test("mistakes while loading are reported with every frame", async () => {
  do await runJobs();
  while (engine.fireLoadTimer());
  assert.equal(turn, 1, "a timer that failed is not run again");
  const replayer = new Replayer();
  for (const at of [0, 1, 0]) {
    const { bytes, diagnostics } = await frame({ engine, runJobs }, "A", at);
    replayer.apply(bytes);
    assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]).sort(), [
      ["BV3001", "error", "a timer of the project"],
      ["BV3001", "error", "a timer of the project"],
      ["BV3007", "error", "document.body"],
      ["BV3007", "error", "document.title"],
      ["BV3008", "warning", "Math.random()"],
      ["BV3008", "warning", "crypto.getRandomValues()"],
      ["BV3008", "warning", "crypto.randomUUID()"],
      ["BV3014", "warning", "setInterval()"],
    ]);
  }
});

// An error that a project catches while it loads, with a host that never asks for the timers of that time.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h } from "react";

const { frame, Replayer } = await import("./engine-host.ts");
const { Composition, registerRoot } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");

try {
  void document.title;
} catch {
  // The project goes on without it.
}
registerRoot(() => h(Composition, { id: "A", component: () => h("p"), width: 6, height: 4, fps: 30, durationInFrames: 2 }));

test("it is reported with every frame", async () => {
  const replayer = new Replayer();
  for (const at of [0, 1, 0]) {
    const { bytes, diagnostics } = await frame({ engine, runJobs }, "A", at);
    replayer.apply(bytes);
    assert.deepEqual(diagnostics.map(({ code, feature }) => [code, feature]), [["BV3007", "document.title"]]);
  }
});

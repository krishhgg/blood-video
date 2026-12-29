// A host as described in pkg/js/README.md: it offers bloodVideo.connect(), runs promise jobs, and fires timers when no job is left.
// This is a stand-in written from that page. It does not replace a test with the real engine.
import { runJobs } from "./strip-globals.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Project } from "../src/connect.ts";
import { Replayer } from "./engine-host.ts";

const timers: (() => void)[] = [];
let project!: Project;
/** How often the API made a writer of the host. */
let made = 0;
Object.assign(globalThis, {
  setTimeout: (run: () => void) => timers.push(run),
  bloodVideo: {
    connect: (given: Project) => void (project = given),
    SceneWriter: function (frame: number) {
      made++;
      return new ScriptWriter(frame);
    },
  },
});
await import("../src/setup.ts");
/** What a module of the project sees, also one that runs before "remotion". */
const reachable = "bloodVideo" in globalThis;
const { ScriptWriter } = await import("../src/wire.ts");
const { createElement: h, useEffect, useState } = await import("react");
const { AbsoluteFill, Audio, Composition, continueRender, delayRender, registerRoot, useCurrentFrame } = await import("../src/index.ts");

/** How often the host ran a timer for the last call. pkg/js allows 10,000 at one moment. */
let turns = 0;
async function settle<T>(promise: Promise<T>): Promise<T> {
  let done = false;
  promise.then(() => (done = true), () => (done = true));
  for (turns = 0; ; turns++) {
    await runJobs();
    if (done) return promise;
    const timer = timers.shift();
    if (!timer) throw new Error(`Stalled: ${project.waitingFor().join()}`);
    timer();
  }
}

const Font = () => {
  const [handle] = useState(() => delayRender("font"));
  useEffect(() => {
    const face = new FontFace("A", "url(/public/a.ttf)");
    void face.load().then(() => (document.fonts.add(face), continueRender(handle)));
  }, [handle]);
  return h(AbsoluteFill, null, useCurrentFrame());
};
const Broken = () => {
  throw new Error("no");
};
const Busy = () => {
  const [n, setN] = useState(0);
  useState(() => delayRender("busy"));
  useEffect(() => void setInterval(() => setN((old) => old + 1), 0), []);
  return n;
};
const size = { width: 6, height: 4, fps: 30, durationInFrames: 9 };
const Forgets = () => (useState(() => delayRender("forgotten")), null);
const loaded: string[] = [];
setTimeout(() => void Promise.resolve().then(() => setTimeout(() => loaded.push("second"), 20)), 1000);
setInterval(() => loaded.push("tick"), 20_000);
// Later than the script itself, as a project may do it.
setTimeout(() => registerRoot(() => Object.entries({ Font, Broken, Audio, Forgets, Busy }).map(([id, component]) => h(Composition, { key: id, id, component, ...size }))), 5);

test("a project cannot reach what the host offers", () => {
  assert.equal(reachable, false);
  assert.equal("bloodVideo" in globalThis, false);
  assert.ok(project, "it is connected all the same");
});

test("lists and evaluates through bloodVideo.connect()", async () => {
  assert.deepEqual((await settle(project.compositions({ props: {} }))).map(({ id }) => id), ["Font", "Broken", "Audio", "Forgets", "Busy"]);
  assert.deepEqual(loaded, ["second", "tick"]);
  const replayer = new Replayer();
  const evaluate = async (composition: string, frame: number) => {
    const { ops, diagnostics, fonts, stack } = await settle(project.evaluate({ composition, frame, props: {} }));
    return { tree: replayer.apply(ops).tree(), codes: diagnostics.map(({ code }) => code), fonts: fonts.map(({ url }) => url), stack };
  };
  const first = await evaluate("Font", 3);
  assert.deepEqual([first.tree[0]!.children, first.codes, first.fonts, replayer.frame], [[{ text: "3" }], ["BV3014"], ["/public/a.ttf"], 3]);
  assert.ok(made > 0, "the writer of the host wrote it");
  const broken = await evaluate("Broken", 2);
  assert.deepEqual([broken.tree, broken.codes, replayer.ops], [first.tree, ["BV3014", "BV3001"], []]);
  assert.match(broken.stack!, /Error: no/);
  assert.deepEqual((await evaluate("Audio", 0)).codes, ["BV3014", "BV7001"]);
  assert.deepEqual((await evaluate("Forgets", 0)).codes, ["BV3014", "BV3009"]);
  assert.deepEqual((await evaluate("Busy", 0)).codes, ["BV3014", "BV3009"]);
  assert.ok(turns > 2000 && turns < 10_000, `${turns} turns`);
  assert.deepEqual((await evaluate("Font", 4)).tree[0]!.children, [{ text: "4" }]);
  assert.deepEqual(project.waitingFor(), []);
});

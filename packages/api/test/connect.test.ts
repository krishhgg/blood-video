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
/** What had happened each time that the API said that loading is over. */
const told: { loaded: string[]; rendered: number }[] = [];
let rendered = 0;
Object.assign(globalThis, {
  setTimeout: (run: () => void) => timers.push(run),
  bloodVideo: {
    connect: (given: Project) => void (project = given),
    loaded: () => void told.push({ loaded: [...loaded], rendered }),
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
const Styles = ({ tops = [0] }) => [h("p", { key: 1, style: { top: tops[0] } }), h("p", { key: 2, style: { color: "red" } })];
const Catches = () => {
  for (const read of [Math.random, Date.now]) {
    try {
      read();
    } catch {}
  }
  return null;
};
const loaded: string[] = [];
setTimeout(() => void Promise.resolve().then(() => setTimeout(() => loaded.push("second"), 20)), 1000);
setInterval(() => loaded.push("tick"), 20_000);
// Later than the script itself, as a project may do it.
setTimeout(() => registerRoot(() => (rendered++, Object.entries({ Font, Broken, Audio, Forgets, Busy, Styles, Catches }).map(([id, component]) => h(Composition, { key: id, id, component, ...size })))), 5);

/** Has every message so far, as each one builds on the ones before. */
const replayer = new Replayer();
async function evaluated(composition: string, frame: number, props = {}) {
  const result = await settle(project.evaluate({ composition, frame, props }));
  replayer.apply(result.ops);
  return result;
}

test("a project cannot reach what the host offers", () => {
  assert.equal(reachable, false);
  assert.equal("bloodVideo" in globalThis, false);
  assert.ok(project, "it is connected all the same");
});

test("lists and evaluates through bloodVideo.connect()", async () => {
  assert.deepEqual((await settle(project.compositions({ props: {} }))).map((entry) => ("id" in entry ? entry.id : entry.diagnostics)), ["Font", "Broken", "Audio", "Forgets", "Busy", "Styles", "Catches"]);
  assert.deepEqual(loaded, ["second", "tick"]);
  const once = [{ loaded: ["second", "tick"], rendered: 0 }];
  assert.deepEqual(told, once, "after the timers of the project, before its first component");
  const evaluate = async (composition: string, frame: number) => {
    const { diagnostics, fonts, stack } = await evaluated(composition, frame);
    return { tree: replayer.tree(), codes: diagnostics.map(({ code }) => code), fonts: fonts.map(({ url }) => url), stack };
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
  assert.deepEqual(told, once, "only once");
  assert.ok(rendered > 1);
});

test("a project cannot take the result out of a promise", async () => {
  const seen: unknown[] = [];
  const reach = (from: object, name: string) => Object.defineProperty(from, name, { configurable: true, get(this: unknown) { return void seen.push(this); }, set() {} });
  await evaluated("Font", 1);
  let result, failed, list;
  reach(Object.prototype, "then");
  try {
    result = await evaluated("Font", 2);
    failed = await evaluated("Broken", 2);
    list = await settle(project.compositions({ props: {} }));
  } finally {
    Reflect.deleteProperty(Object.prototype, "then");
  }
  const reached = seen.filter((one) => one !== null && typeof one === "object" && ("ops" in one || "diagnostics" in one || Array.isArray(one)));
  assert.deepEqual(reached, []);
  assert.equal(result.diagnostics.length, 1);
  assert.equal(list.length, 7);
  assert.equal(failed.diagnostics.length, 2);
});

test("toJSON on a prototype does not mix up compositions or problems", async () => {
  const codes = async (prototype: object) => {
    const seen: string[][] = [];
    for (const composition of ["Font", "Audio", "Broken", "Catches"]) {
      Object.defineProperty(prototype, "toJSON", { configurable: true, value: () => [] });
      const { diagnostics } = await evaluated(composition, 3).finally(() => Reflect.deleteProperty(prototype, "toJSON"));
      seen.push(diagnostics.map(({ code }) => code));
    }
    return seen;
  };
  // Lists of style names and fonts have keys, too.
  Object.defineProperty(Array.prototype, "toJSON", { configurable: true, value: () => [] });
  try {
    await evaluated("Styles", 0, { tops: [1] });
    assert.deepEqual(replayer.tree().map(({ style }) => style), [[["top", "1px"]], [["color", "red"]]]);
  } finally {
    Reflect.deleteProperty(Array.prototype, "toJSON");
  }
  await codes({}); // So that the frames before are the same for all three.
  const expected = await codes({});
  assert.ok(expected[1]!.includes("BV7001") && expected[2]!.includes("BV3001"));
  assert.equal(expected[3]!.filter((code) => code === "BV3008").length, 2);
  assert.deepEqual(await codes(Array.prototype), expected);
  assert.deepEqual(await codes(Object.prototype), expected);
});

// Folder, Still, Freeze, Series, Loop and Track: what they report, and what stays the same from frame to frame. Their timing is compared
// with recorded pages in timing.test.ts.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { type ComponentType, createElement as h, type ReactNode, useEffect, useState } from "react";
import type { Diagnostic } from "../src/problem.ts";

const { ask, Replayer } = await import("./engine-host.ts");
const { Composition, Folder, Freeze, getRemotionEnvironment, Loop, registerRoot, Series, Still, Track, useCurrentFrame, useDelayRender, useRemotionEnvironment, useVideoConfig } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { jsxDEV } = await import("../src/jsx-dev-runtime.ts");

const at = (type: unknown, props: object, line: number) => jsxDEV(type as never, props, undefined, false, { fileName: "src/Root.tsx", lineNumber: line, columnNumber: 5 });
const scene = (props: object, line = 1) => at(Series.Sequence, { durationInFrames: 5, children: "x", ...props }, line);

const cases: Record<string, { show: ComponentType; text?: string; error?: RegExp; expected?: [code: string, feature: string, line: number][] }> = {
  LoopFrom: { show: () => at(Loop, { durationInFrames: 5, from: 2, children: "x" }, 3), expected: [["BV3004", "<Loop from>", 3]] },
  LoopSpeed: { show: () => at(Loop, { durationInFrames: 5, playbackRate: 2, children: "x" }, 4), text: "x", expected: [["BV3004", "<Loop playbackRate>", 4]] },
  LoopStyle: { show: () => at(Loop, { durationInFrames: 5, style: { color: "red !important" }, children: "x" }, 5), text: "x", expected: [["BV3011", "color: red !important", 5]] },
  LoopNoLength: { show: () => h(Loop, { children: "x" } as never), error: /A <Loop> needs a finite "durationInFrames" above 0, but got undefined/ },
  LoopTimes: { show: () => h(Loop, { durationInFrames: 5, times: 1.5 }), error: /"times" of a <Loop> must be a whole number, but got 1.5/ },
  SceneSpeed: { show: () => h(Series, null, scene({ playbackRate: 2 }, 6)), text: "x", expected: [["BV3004", "<Series.Sequence playbackRate>", 6]] },
  SeriesSpeed: { show: () => at(Series, { playbackRate: 2, children: scene({}) }, 7), text: "x", expected: [["BV3004", "<Series playbackRate>", 7]] },
  SceneStyle: { show: () => h(Series, null, scene({ style: { width: NaN } }, 8)), text: "x", expected: [["BV3011", "width: NaN", 8]] },
  SceneLoop: { show: () => h(Series, null, scene({}), scene({ loop: true })), error: /number 2 cannot loop. Put a <Sequence loop> inside it/ },
  SceneAfterEnd: { show: () => h(Series, null, scene({ durationInFrames: Infinity }), scene({})), error: /number 1 has no end/ },
  SceneOffset: { show: () => h(Series, null, scene({ offset: 0.5 })), error: /number 1 needs a whole number as its "offset", but got 0.5/ },
  SceneOther: { show: () => h(Series, null, h(function Title() { return null; })), error: /may only contain <Series.Sequence>, but has <Title>/ },
  SceneText: { show: () => h(Series, null, "words"), error: /but has text/ },
  SceneAlone: { show: () => scene({}), error: /must be directly inside a <Series>/ },
  FreezeNoFrame: { show: () => h(Freeze, { children: "x" } as never), error: /<Freeze> needs a finite number as its "frame", but got undefined/ },
  TrackNothing: { show: () => h(Track, { style: undefined, className: undefined, children: "x" } as never), text: "x" },
  TrackStyle: { show: () => h(Track, { style: {} } as never), error: /A <Track> has no element of its own, so it cannot have "style"/ },
};

/** Waits with the functions of the hook, and shows in how many frames the hooks gave something new. */
let changed = 0;
const Hooks = () => {
  const frame = useCurrentFrame();
  const [hooks, here] = [useDelayRender(), useRemotionEnvironment()];
  const { delayRender, continueRender } = hooks;
  const [handle] = useState(() => delayRender("hook"));
  const [text, setText] = useState("waiting");
  useEffect(() => void changed++, [hooks, here]);
  useEffect(() => (setText(JSON.stringify(here)), continueRender(handle)), []);
  return `${frame} ${text}`;
};

/** Two holds from two calls of the hook. The first is continued twice, the second never. */
const Twice = () => {
  const [first, second] = [useDelayRender(), useDelayRender()];
  const [handles] = useState(() => [first.delayRender("first"), second.delayRender("second")] as const);
  useEffect(() => (first.continueRender(handles[0]), first.continueRender(handles[0])), []);
  return "x";
};

/** Shows at which frame it was built, and the frame now. */
const Born = () => {
  const now = useCurrentFrame();
  const [first] = useState(now);
  return `${first}/${now} `;
};
const Scenes = () => {
  const frame = useCurrentFrame();
  return h(Series, null, frame < 2 && h(Series.Sequence, { durationInFrames: 3 }, "gone "), h(Series.Sequence, { durationInFrames: 9, offset: -3 }, h(Born)));
};
const Config = () => JSON.stringify([useCurrentFrame(), useVideoConfig()]);

const size = { width: 64, height: 48 };
const video = { ...size, fps: 30, durationInFrames: 12 };
let folder = "Inner-1";
registerRoot(() => [
  h(Folder, { key: "outer", name: "Outer" }, h(Folder, { name: folder }, h(Still, { id: "Still", component: Config, ...size, defaultProps: { a: 1 } }), at(Still, { id: "Odd", component: Config, ...size, fps: 25, durationInFrames: 50, lazyComponent: () => {} }, 9))),
  ...Object.entries({ ...Object.fromEntries(Object.entries(cases).map(([id, { show }]) => [id, show])), Scenes, Config, Hooks, Twice }).map(([id, component]): ReactNode => h(Composition, { key: id, id, component, ...video })),
]);

const host = { engine, runJobs };
const replayer = new Replayer();
const textOf = (nodes: { text?: string; children?: object[] }[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
const brief = (diagnostics: Diagnostic[]) => diagnostics.map(({ code, feature, source }) => [code, feature, source?.line]);
async function show(composition: string, frame = 0) {
  const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
  return { diagnostics: result.diagnostics, text: result.status === "frame" ? textOf(replayer.apply(result.bytes).tree()) : null };
}

for (const [id, { text = "", error, expected = [] }] of Object.entries(cases)) {
  test(id, async () => {
    const seen = await show(id);
    if (error) {
      assert.equal(seen.text, null);
      assert.equal(seen.diagnostics[0]!.code, "BV3001");
      return assert.match(seen.diagnostics[0]!.message, error);
    }
    assert.equal(seen.text, text);
    assert.deepEqual(brief(seen.diagnostics), expected);
  });
}

test("a still is a composition of one frame at 1 fps, and a folder changes nothing", async () => {
  const result = await ask(host, { kind: "list" });
  assert.ok(result.status === "compositions");
  const [still, odd] = result.compositions;
  assert.deepEqual(still, { id: "Still", ...size, fps: 1, durationInFrames: 1, defaultProps: { a: 1 }, diagnostics: [] });
  assert.deepEqual([odd!.fps, odd!.durationInFrames], [1, 1]);
  assert.deepEqual(brief(odd!.diagnostics), [["BV3004", "<Still lazyComponent>", 9]]);
  const { stills } = JSON.parse(readFileSync(join(import.meta.dirname, "observed-still.json"), "utf8")) as { stills: Record<string, unknown>[] };
  const [frame, config] = JSON.parse((await show("Still")).text!) as [number, Record<string, unknown>];
  assert.deepEqual(Object.fromEntries(Object.keys(stills[0]!).map((name) => [name, name === "frame" ? frame : config[name]])), stills[0]);
  assert.deepEqual([stills[1]!["fps"], stills[1]!["durationInFrames"]], [1, 1], "also if the props say something else");
});

test("a scene keeps its state when one before it is left out", async () => {
  assert.equal((await show("Scenes", 0)).text, "gone 0/0 ");
  assert.equal((await show("Scenes", 1)).text, "gone 0/1 ");
  assert.equal((await show("Scenes", 2)).text, "0/5 ");
});

test("the name of a folder", async () => {
  folder = "a b";
  // The root is built once for a request, so another composition is needed to build it again.
  await show("Scenes", 0);
  const { diagnostics } = await show("Config", 0);
  assert.match(diagnostics[0]!.message, /The name of a <Folder> may only have letters, digits, - and Chinese characters, but is "a b"/);
});

test("useDelayRender() and useRemotionEnvironment()", async () => {
  // Docs, use-remotion-environment and get-remotion-environment: these fields.
  const here = { isStudio: false, isRendering: true, isPlayer: false, isReadOnlyStudio: false, isClientSideRendering: false };
  assert.deepEqual(getRemotionEnvironment(), here);
  folder = "Inner-1";
  await show("Scenes", 0);
  for (const frame of [0, 1, 2]) assert.equal((await show("Hooks", frame)).text, `${frame} ${JSON.stringify(here)}`);
  assert.equal(changed, 1, "the same objects in every frame, for the dependencies of an effect");
});

test("continuing one hold twice does not continue another", async () => {
  assert.deepEqual(brief((await show("Twice")).diagnostics), [["BV3009", "second", undefined]]);
});

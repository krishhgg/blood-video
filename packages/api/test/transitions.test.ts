// @remotion/transitions: what is reported. Its timing is compared with recorded pages in timing.test.ts,
// and its timings with recorded values in values.test.ts.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ComponentType, createElement as h, type ReactNode, useState } from "react";
import type { ReplayedNode } from "./engine-host.ts";
import type { TransitionTiming } from "../src/transitions.ts";

const { ask, Replayer } = await import("./engine-host.ts");
const { Composition, registerRoot, useCurrentFrame } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { jsxDEV } = await import("../src/jsx-dev-runtime.ts");
const { linearTiming, springTiming, TransitionSeries } = await import("../src/transitions.ts");
const { none } = await import("../src/transitions-none.ts");

const at = (type: unknown, props: object, line: number) => jsxDEV(type as never, props, undefined, false, { fileName: "src/Root.tsx", lineNumber: line, columnNumber: 5 });
const scene = (props: object = {}, ...children: ReactNode[]) => h(TransitionSeries.Sequence, { durationInFrames: 10, ...props }, ...(children.length ? children : ["x"]));
const change = (timing: TransitionTiming, more: object = {}) => h(TransitionSeries.Transition, { timing, presentation: none(), ...more });
const overlay = (props: object = {}) => h(TransitionSeries.Overlay, { durationInFrames: 4, ...props });
const linear = linearTiming({ durationInFrames: 5 });
const series = (...children: ReactNode[]) => h(TransitionSeries, null, ...children);

const cases: Record<string, { show: () => ReactNode; feature?: string; message: RegExp; code?: string; line?: number; draws?: boolean }> = {
  SpringUsual: { show: () => series(scene(), change(springTiming()), scene()), code: "BV3003", feature: 'springTiming() without a "damping"', message: /swings past its end.*damping: 200/ },
  SpringWithLength: { show: () => series(scene(), change(springTiming({ config: { stiffness: 50 }, durationInFrames: 5 })), scene()), code: "BV3003", feature: 'springTiming() without a "damping"', message: /damping: 200/ },
  SpringSwings: { show: () => series(scene(), change(springTiming({ config: { damping: 19 }, durationInFrames: 5 })), scene()), code: "BV3003", feature: "springTiming() with a damping of 19", message: /damping: 200/ },
  Blur: { show: () => series(scene(), at(TransitionSeries.Transition, { timing: linear, presentation: none(), motionBlur: {} }, 7), scene()), code: "BV3004", feature: "<TransitionSeries.Transition motionBlur>", message: /motion blur is not supported/, line: 7, draws: true },
  SceneSpeed: { show: () => series(at(TransitionSeries.Sequence, { durationInFrames: 10, playbackRate: 2, children: "x" }, 8)), code: "BV3004", feature: "<TransitionSeries.Sequence playbackRate>", message: /not supported/, line: 8, draws: true },
  TooLong: { show: () => series(scene(), change(linearTiming({ durationInFrames: 11 })), scene({ durationInFrames: 20 })), message: /number 1 has 10 frames, but the transition beside it has 11/ },
  TooLongAfter: { show: () => series(scene({ durationInFrames: 20 }), change(linearTiming({ durationInFrames: 11 })), scene()), message: /number 2 has 10 frames/ },
  TwoTransitions: { show: () => series(scene(), change(linear), change(linear), scene()), message: /not a <TransitionSeries.Transition> and a <TransitionSeries.Transition>/ },
  Both: { show: () => series(scene(), overlay(), change(linear), scene()), message: /not a <TransitionSeries.Overlay> and a <TransitionSeries.Transition>/ },
  NoTiming: { show: () => series(scene(), change(undefined as never), scene()), message: /needs a "timing", such as linearTiming/ },
  NoLength: { show: () => series(scene(), change(linearTiming({ durationInFrames: 0 })), scene()), message: /strictly monotonically increasing/ },
  NoNumber: { show: () => series(scene(), change({ getDurationInFrames: () => NaN, getProgress: () => 0 }), scene()), message: /must have a length in frames, but it is NaN/ },
  Endless: { show: () => series(scene({ durationInFrames: Infinity })), message: /number 1 needs a finite "durationInFrames" above 0, but got Infinity/ },
  Offset: { show: () => series(scene({ offset: 1.5 })), message: /whole number as its "offset", but got 1.5/ },
  SceneLoop: { show: () => series(scene(), scene({ loop: true })), message: /number 2 cannot loop/ },
  OverlayLength: { show: () => series(scene(), overlay({ durationInFrames: 2.5 }), scene()), message: /Overlay> needs a whole "durationInFrames" above 0, but got 2.5/ },
  OverlayOut: { show: () => series(scene(), overlay({ offset: 9 }), scene()), message: /Overlay> of 4 frames does not fit/ },
  Other: { show: () => series(h("div")), message: /may only contain <TransitionSeries.Sequence>, <TransitionSeries.Transition>, <TransitionSeries.Overlay>, but has <div>/ },
  NoPresentation: { show: () => series(scene(), at(TransitionSeries.Transition, { timing: linear }, 6), scene()), code: "BV3004", feature: '<TransitionSeries.Transition> without a "presentation"', message: /slide\(\), which is not supported yet.*none\(\) or fade\(\)/, line: 6, draws: true },
};

/** Shows at which frame it was built, and the frame now. */
const Born = () => {
  const now = useCurrentFrame();
  return `${useState(now)[0]}/${now} `;
};
const shows: Record<string, ComponentType> = {
  ...Object.fromEntries(Object.entries(cases).map(([id, { show }]) => [id, show])),
  Spring: () => series(scene({}, "a"), change(springTiming({ config: { damping: 200 }, durationInFrames: 5 })), scene({}, h(Born))),
};
registerRoot(() => Object.entries(shows).map(([id, component]) => h(Composition, { key: id, id, component, width: 64, height: 48, fps: 30, durationInFrames: 40 })));

const host = { engine, runJobs };
const replayer = new Replayer();
async function show(composition: string, frame = 0) {
  const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
  return { diagnostics: result.diagnostics, tree: result.status === "frame" ? replayer.apply(result.bytes).tree() : null };
}
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");

for (const [id, { code = "BV3001", feature, message, line, draws = false }] of Object.entries(cases)) {
  test(id, async () => {
    const { diagnostics, tree } = await show(id);
    assert.equal(tree !== null, draws);
    const [found] = diagnostics;
    assert.deepEqual([found!.code, found!.severity, found!.source?.line], [code, "error", line]);
    if (feature !== undefined) assert.equal(found!.feature, feature);
    assert.match(`${found!.message}. ${found!.fix}`, message);
  });
}

test("a timing that cannot give a progress is an error in every frame, also after the last scene", async () => {
  // Recorded, order: the frames from 45 on, also when nothing before them was rendered.
  assert.equal((await show("NoLength", 39)).tree, null);
});

test("a scene keeps its state when its transition ends", async () => {
  assert.equal(textOf((await show("Spring", 5)).tree!), "a0/0 ");
  for (const frame of [9, 10, 14]) assert.match(textOf((await show("Spring", frame)).tree!), new RegExp(`0/${frame - 5} $`));
});

// @remotion/transitions: what is reported, and slide(). Its timing is compared with recorded pages in timing.test.ts,
// and its timings with recorded values in values.test.ts.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ComponentType, createElement as h, type ReactNode, useState } from "react";
import type { ReplayedNode } from "./engine-host.ts";
import type { TransitionTiming } from "../src/transitions.ts";
import type { SlideDirection } from "../src/transitions-slide.ts";

const { ask, Replayer } = await import("./engine-host.ts");
const { AbsoluteFill, Composition, registerRoot, Sequence, useCurrentFrame } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { jsxDEV } = await import("../src/jsx-dev-runtime.ts");
const { linearTiming, springTiming, TransitionSeries } = await import("../src/transitions.ts");
const { none } = await import("../src/transitions-none.ts");
const { slide } = await import("../src/transitions-slide.ts");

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
  SlideWay: { show: () => series(scene(), change(linear, { presentation: slide({ direction: "left" as never }) }), scene()), message: /from-left, from-right, from-top, from-bottom, but not "left"/ },
};

const DIRECTIONS: (SlideDirection | undefined)[] = [undefined, "from-left", "from-right", "from-top", "from-bottom"];
/** Shows at which frame it was built, and the frame now. */
const Born = () => {
  const now = useCurrentFrame();
  return `${useState(now)[0]}/${now} `;
};
/** What is in the sliding scene, and whether that gets a warning. */
const contents: Record<string, [warns: boolean, content: ReactNode, styles?: object]> = {
  Text: [true, "text"],
  Space: [false, " "],
  Box: [true, h("div", { style: { width: 10, height: 10 } })],
  HalfFull: [true, h("div", { style: { width: "100%" } }, "x")],
  HalfFullDown: [true, h("div", { style: { height: "100%" } }, "x")],
  Full: [false, h("div", { style: { width: "100%", height: "100%" } }, "x")],
  FullWithMargin: [true, h("div", { style: { width: "100%", height: "100%", margin: 5 } }, "x")],
  TwoFull: [true, [1, 2].map((key) => h("div", { key, style: { width: "100%", height: "100%" } }))],
  Fill: [false, h(AbsoluteFill, null, "x")],
  FillAndFull: [false, [h(AbsoluteFill, { key: 1 }), h("img", { key: 2, src: "a.png", style: { width: "100%", height: "100%" } })]],
  Placed: [false, h("div", { style: { position: "absolute", right: 5, top: 5 } }, "x")],
  PlacedOneWay: [true, h("div", { style: { position: "absolute", left: 5 } }, "x")],
  PlacedOnlyDown: [true, h("div", { style: { position: "absolute", top: 5 } }, "x")],
  Classes: [false, h("div", { className: "absolute inset-0" }, "x")],
  ClassOneWay: [true, h("div", { className: "absolute inset-x-0" }, "x")],
  ClassFull: [false, h("div", { className: "size-full" }, "x")],
  ClassAndSmaller: [true, h("div", { className: "size-full", style: { width: 10, height: 10 } }, "x")],
  ClassAndFull: [false, h("div", { className: "w-10", style: { width: "100%", height: "100%" } }, "x")],
  ClassAndStatic: [true, h("div", { className: "absolute inset-0", style: { position: "static" } }, "x")],
  ClassAndAuto: [true, h("div", { className: "absolute inset-0", style: { top: "auto", bottom: "auto" } }, "x")],
  ClassAuto: [true, h("div", { className: "absolute left-0 top-auto" }, "x")],
  ClassMargin: [true, h("div", { className: "size-full mt-4" }, "x")],
  InsetOneWay: [true, h("div", { style: { position: "absolute", inset: "auto 0" } }, "x")],
  InsetAcross: [true, h("div", { style: { position: "absolute", inset: "0 auto" } }, "x")],
  InsetCorner: [false, h("div", { style: { position: "absolute", inset: "auto 0 calc(1px + (2px * 2)) auto" } }, "x")],
  InsetThenAuto: [true, h("div", { style: { position: "absolute", inset: 0, left: "auto", right: "auto" } }, "x")],
  InsetBlock: [false, h("div", { style: { position: "absolute", insetBlock: "0 auto", insetInline: 5 } }, "x")],
  FullAndAbsolute: [true, h("div", { style: { position: "absolute", width: "100%", height: "100%" } }, "x")],
  Away: [false, h("div", { style: { display: "none" } }, "x")],
  Later: [false, h(Sequence, { from: 5 }, "x")],
  Centered: [false, "text", { enterStyle: { justifyContent: "center", alignItems: "center" } }],
  CenteredWrongSide: [true, "text", { exitStyle: { justifyContent: "center", alignItems: "center" } }],
  CenteredOneWay: [true, "text", { enterStyle: { justifyContent: "center" } }],
};
const shows: Record<string, ComponentType> = {
  ...Object.fromEntries(Object.entries(cases).map(([id, { show }]) => [id, show])),
  ...Object.fromEntries(DIRECTIONS.map((direction) => [`Slide-${direction}`, () => series(scene({}, "a"), change(linear, { presentation: slide(direction ? { direction } : {}) }), scene({}, "b"))])),
  Usual: () => series(scene({}, "a"), h(TransitionSeries.Transition, { timing: linear }), scene({}, "b")),
  Spring: () => series(scene({}, "a"), change(springTiming({ config: { damping: 200 }, durationInFrames: 5 })), scene({}, h(Born))),
};
for (const [id, [, content, styles = {}]] of Object.entries(contents)) shows[`In-${id}`] = () => series(h(TransitionSeries.Sequence, { durationInFrames: 10 }), change(linear, { presentation: slide(styles) }), scene({}, content));
/** Two scenes of ten frames that touch on every side, so only the place of the first one differs. */
const fill = (key: string) => h(AbsoluteFill, { key }, key);
for (const direction of ["from-left", "from-top"] as const) shows[`Fill-${direction}`] = () => series(scene({}, fill("a")), change(linear, { presentation: slide({ direction }) }), scene({}, fill("b")));
shows["LeavesAt"] = () => series(scene({}, at("p", { children: "x" }, 11)), change(linear, { presentation: slide() }), scene({}, fill("b")));
shows["LeavesCentered"] = () => series(scene({}, "a"), change(linear, { presentation: slide({ exitStyle: { justifyContent: "center", alignItems: "center" } }) }), scene({}, fill("b")));
const leavesEmpty = (exitStyle: object) => () => series(h(TransitionSeries.Sequence, { durationInFrames: 10 }), change(linear, { presentation: slide({ exitStyle }) }), scene({}, fill("b")));
shows["LeavesPainted"] = leavesEmpty({ backgroundColor: "red", width: 32 });
shows["LeavesWithShadow"] = leavesEmpty({ boxShadow: "0 0 4px red" });
shows["LeavesEmpty"] = leavesEmpty({ justifyContent: "center", alignItems: "center" });
shows["LeavesPaintedPlaced"] = leavesEmpty({ backgroundColor: "red", transform: "none" });
shows["LeavesPlaced"] = () => series(scene({}, fill("a")), change(linear, { presentation: slide({ exitStyle: { transform: "none" } }) }), scene({}, fill("b")));
shows["InAt"] = () => series(h(TransitionSeries.Sequence, { durationInFrames: 10 }), change(linear, { presentation: slide() }), scene({}, at("p", { children: "x" }, 9)));
registerRoot(() => Object.entries(shows).map(([id, component]) => h(Composition, { key: id, id, component, width: 64, height: 48, fps: 30, durationInFrames: 40 })));

const host = { engine, runJobs };
const replayer = new Replayer();
async function show(composition: string, frame = 0) {
  const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
  return { diagnostics: result.diagnostics, tree: result.status === "frame" ? replayer.apply(result.bytes).tree() : null };
}
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");
/** What is on the element around each scene. */
const moved = (nodes: ReplayedNode[]): [string, string][] => nodes.flatMap((node) => {
  const transform = node.style?.find(([name]) => name === "transform")?.[1];
  return transform === undefined ? moved(node.children ?? []) : [[textOf(node.children!), transform] as [string, string]];
});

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

test("slide() moves both scenes by their own size, so that they always touch", async () => {
  // The rule in transitions-slide.ts. The scenes overlap from frame 5 on, and 2 frames later the progress is 0.4.
  const expected = { undefined: "translateX(-60%) translateX(40%)", "from-left": "translateX(-60%) translateX(40%)", "from-right": "translateX(60%) translateX(-40%)", "from-top": "translateY(-60%) translateY(40%)", "from-bottom": "translateY(60%) translateY(-40%)" };
  for (const [direction, both] of Object.entries(expected)) {
    const [enters, leaves] = both.split(" ");
    assert.deepEqual(moved((await show(`Slide-${direction}`, 7)).tree!), [["a", leaves], ["b", enters]], direction);
    for (let frame = 5; frame < 10; frame++) {
      const [a, b] = moved((await show(`Slide-${direction}`, frame)).tree!).map(([, text]) => Number(/\((.*)%\)/.exec(text)![1])) as [number, number];
      assert.equal(Math.abs(a - b), 100);
    }
  }
});

for (const [id, [warns]] of Object.entries(contents)) {
  test(`what is in a sliding scene: ${id}`, async () => {
    const { diagnostics, tree } = await show(`In-${id}`, 7);
    assert.notEqual(tree, null);
    assert.deepEqual(diagnostics.map(({ code, severity, feature }) => [code, severity, feature]), warns ? [["BV3003", "warning", "slide()"]] : []);
    if (warns) assert.match(`${diagnostics[0]!.message}. ${diagnostics[0]!.fix}`, /in its middle.*picture may differ.*<AbsoluteFill>.*enterStyle.*exitStyle/);
  });
}
test("while the scene that leaves is shown, one warning says how far it can be off", async () => {
  const said = async (id: string, frame: number) => (await show(id, frame)).diagnostics.map(({ code, severity, feature, message, fix, source }) => [code, severity, feature, `${message}. ${fix}`, source?.line] as const);
  for (const [id, distance] of [["Fill-from-left", "0.0064 px for a scene that is 64 px wide"], ["Fill-from-top", "0.0048 px for a scene that is 48 px high"], ["LeavesCentered", "0.0064 px"], ["LeavesPainted", "0.0032 px for a scene that is 32 px wide"], ["LeavesWithShadow", "0.0064 px for a scene that is 64 px wide"]] as const) {
    // In any order. Also before the slide, which begins at frame 5, and not after it.
    for (const frame of [7, 12, 0, 9, 10, 5]) {
      const found = await said(id, frame);
      assert.equal(found.length, frame < 10 ? 1 : 0, `${id} at ${frame}`);
      for (const [code, severity, feature, text, line] of found) {
        assert.deepEqual([code, severity, feature, line], ["BV3003", "warning", "slide()", undefined]);
        assert.ok(text.includes(`0.01% of its size away from its place in Remotion, which is ${distance}`), text);
        assert.match(text, /The scene that enters is where it is in Remotion/);
        assert.doesNotMatch(text, /middle|AbsoluteFill/);
      }
    }
  }
  for (const id of ["LeavesPlaced", "LeavesPaintedPlaced"]) assert.deepEqual(await said(id, 7), [], "the project's own transform");
  assert.deepEqual(await said("LeavesEmpty", 7), [], "nothing to see");
  const [both, ...more] = await said("LeavesAt", 7);
  assert.deepEqual([more, both![4]], [[], 11]);
  assert.match(both![3], /0\.01% of its size away.*in its middle.*fade\(\).*<AbsoluteFill>/);
});
test("the warning for a sliding scene says where its content is, also long after the transition", async () => {
  for (const frame of [7, 14]) assert.equal((await show("InAt", frame)).diagnostics[0]!.source!.line, 9);
});

test("a transition without a presentation slides from the left", async () => {
  for (const frame of [0, 5, 7, 9, 12]) assert.deepEqual((await show("Usual", frame)).tree, (await show("Slide-from-left", frame)).tree);
});

test("a scene keeps its state when its transition ends", async () => {
  assert.equal(textOf((await show("Spring", 5)).tree!), "a0/0 ");
  for (const frame of [9, 10, 14]) assert.match(textOf((await show("Spring", frame)).tree!), new RegExp(`0/${frame - 5} $`));
});

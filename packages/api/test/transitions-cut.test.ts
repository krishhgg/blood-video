// wipe() and iris(), which cut the scenes. The rules are read from pictures of version 4.0.552, see transitions-wipe.ts and transitions-iris.ts.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement as h, type CSSProperties, type ReactNode } from "react";
import type { ReplayedNode } from "./engine-host.ts";
import type { TransitionPresentation } from "../src/transitions.ts";
import type { WipeDirection } from "../src/transitions-wipe.ts";

const { ask, Replayer } = await import("./engine-host.ts");
const { Composition, registerRoot } = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { linearTiming, TransitionSeries } = await import("../src/transitions.ts");
const { clockWipe } = await import("../src/transitions-clock-wipe.ts");
const { flip } = await import("../src/transitions-flip.ts");
const { iris } = await import("../src/transitions-iris.ts");
const { wipe } = await import("../src/transitions-wipe.ts");

const box = h("div", { style: { width: 20, height: 10 } }, "box");
const series = (presentation: () => TransitionPresentation<any>, progress?: number) => (): ReactNode => {
  const timing = progress === undefined ? linearTiming({ durationInFrames: 5 }) : { getDurationInFrames: () => 5, getProgress: () => progress };
  const part = (key: string) => h(TransitionSeries.Sequence, { durationInFrames: 10, key }, key === "leaves" ? "leaves" : box);
  return h(TransitionSeries, null, part("leaves"), h(TransitionSeries.Transition, { timing, presentation: presentation() }), part("enters"));
};
const styles: Record<string, CSSProperties> = { outerEnterStyle: { color: "red" }, outerExitStyle: { color: "blue" }, innerEnterStyle: { clipPath: "none", opacity: 0.5 }, innerExitStyle: { justifyContent: "end" } };

const SIDES = ["from-left", "from-right", "from-top", "from-bottom"] as const;
/** The clip of the entering and of the leaving scene. Outside of 0 and 1 a part that sticks out of the scene is left. */
const WIPES: [progress: number, enters: Record<(typeof SIDES)[number], string>, leaves: Record<(typeof SIDES)[number], string>][] = [
  [0, { "from-left": "0% 100% 0% 0%", "from-right": "0% 0% 0% 100%", "from-top": "0% 0% 100% 0%", "from-bottom": "100% 0% 0% 0%" }, { "from-left": "0% 0% 0% 0%", "from-right": "0% 0% 0% 0%", "from-top": "0% 0% 0% 0%", "from-bottom": "0% 0% 0% 0%" }],
  [0.25, { "from-left": "0% 75% 0% 0%", "from-right": "0% 0% 0% 75%", "from-top": "0% 0% 75% 0%", "from-bottom": "75% 0% 0% 0%" }, { "from-left": "0% 0% 0% 25%", "from-right": "0% 25% 0% 0%", "from-top": "25% 0% 0% 0%", "from-bottom": "0% 0% 25% 0%" }],
  [0.5, { "from-left": "0% 50% 0% 0%", "from-right": "0% 0% 0% 50%", "from-top": "0% 0% 50% 0%", "from-bottom": "50% 0% 0% 0%" }, { "from-left": "0% 0% 0% 50%", "from-right": "0% 50% 0% 0%", "from-top": "50% 0% 0% 0%", "from-bottom": "0% 0% 50% 0%" }],
  [1, { "from-left": "0% 0% 0% 0%", "from-right": "0% 0% 0% 0%", "from-top": "0% 0% 0% 0%", "from-bottom": "0% 0% 0% 0%" }, { "from-left": "0% 0% 0% 100%", "from-right": "0% 100% 0% 0%", "from-top": "100% 0% 0% 0%", "from-bottom": "0% 0% 100% 0%" }],
  [-0.125, { "from-left": "0% 100% 0% -12.5%", "from-right": "0% -12.5% 0% 100%", "from-top": "-12.5% 0% 100% 0%", "from-bottom": "100% 0% -12.5% 0%" }, { "from-left": "0% 0% 0% -12.5%", "from-right": "0% -12.5% 0% 0%", "from-top": "-12.5% 0% 0% 0%", "from-bottom": "0% 0% -12.5% 0%" }],
  [1.125, { "from-left": "0% -12.5% 0% 0%", "from-right": "0% 0% 0% -12.5%", "from-top": "0% 0% -12.5% 0%", "from-bottom": "-12.5% 0% 0% 0%" }, { "from-left": "0% -12.5% 0% 100%", "from-right": "0% 100% 0% -12.5%", "from-top": "100% 0% -12.5% 0%", "from-bottom": "-12.5% 0% 100% 0%" }],
];

const shows: Record<string, () => ReactNode> = {
  Usual: series(() => wipe()),
  FromLeft: series(() => wipe({ direction: "from-left" })),
  WipeStyles: series(() => wipe(styles), 0.5),
  IrisStyles: series(() => iris({ width: 60, height: 80, ...styles }), 0.5),
  WrongWay: series(() => wipe({ direction: "left" as never })),
  NoSize: series(() => iris({ width: 60 } as never)),
  NoOptions: series(() => (iris as () => never)()),
  Clock: series(() => clockWipe({ width: 60, height: 80 })),
  Flip: series(() => flip()),
};
for (const [progress] of WIPES) for (const direction of SIDES) shows[`Wipe-${direction}${progress * 1000}`] = series(() => wipe({ direction }), progress);
for (const progress of [0, 0.25, 0.5, 1, -0.1]) shows[`Iris${progress * 1000}`] = series(() => iris({ width: 60, height: 80 }), progress);
const CORNERS: WipeDirection[] = ["from-top-left", "from-top-right", "from-bottom-right", "from-bottom-left"];
/** The triangles of the entering and of the leaving scene. */
const CORNER_WIPES: [progress: number, enters: Partial<Record<WipeDirection, string>>, leaves: Partial<Record<WipeDirection, string>>][] = [
  [0, { "from-top-left": "0% 0%, 0% 0%, 0% 0%", "from-top-right": "100% 0%, 100% 0%, 100% 0%", "from-bottom-right": "100% 100%, 100% 100%, 100% 100%", "from-bottom-left": "0% 100%, 0% 100%, 0% 100%" }, { "from-top-left": "100% 100%, -100% 100%, 100% -100%", "from-top-right": "0% 100%, 200% 100%, 0% -100%", "from-bottom-right": "0% 0%, 200% 0%, 0% 200%", "from-bottom-left": "100% 0%, -100% 0%, 100% 200%" }],
  [0.25, { "from-top-left": "0% 0%, 50% 0%, 0% 50%", "from-top-right": "100% 0%, 50% 0%, 100% 50%", "from-bottom-right": "100% 100%, 50% 100%, 100% 50%", "from-bottom-left": "0% 100%, 50% 100%, 0% 50%" }, { "from-top-left": "100% 100%, -50% 100%, 100% -50%", "from-top-right": "0% 100%, 150% 100%, 0% -50%", "from-bottom-right": "0% 0%, 150% 0%, 0% 150%", "from-bottom-left": "100% 0%, -50% 0%, 100% 150%" }],
  [1, { "from-top-left": "0% 0%, 200% 0%, 0% 200%", "from-top-right": "100% 0%, -100% 0%, 100% 200%", "from-bottom-right": "100% 100%, -100% 100%, 100% -100%", "from-bottom-left": "0% 100%, 200% 100%, 0% -100%" }, { "from-top-left": "100% 100%, 100% 100%, 100% 100%", "from-top-right": "0% 100%, 0% 100%, 0% 100%", "from-bottom-right": "0% 0%, 0% 0%, 0% 0%", "from-bottom-left": "100% 0%, 100% 0%, 100% 0%" }],
  [-0.125, { "from-top-left": "0% 0%, -25% 0%, 0% -25%", "from-top-right": "100% 0%, 125% 0%, 100% -25%", "from-bottom-right": "100% 100%, 125% 100%, 100% 125%", "from-bottom-left": "0% 100%, -25% 100%, 0% 125%" }, { "from-top-left": "100% 100%, -125% 100%, 100% -125%", "from-top-right": "0% 100%, 225% 100%, 0% -125%", "from-bottom-right": "0% 0%, 225% 0%, 0% 225%", "from-bottom-left": "100% 0%, -125% 0%, 100% 225%" }],
  [1.125, { "from-top-left": "0% 0%, 225% 0%, 0% 225%", "from-top-right": "100% 0%, -125% 0%, 100% 225%", "from-bottom-right": "100% 100%, -125% 100%, 100% -125%", "from-bottom-left": "0% 100%, 225% 100%, 0% -125%" }, { "from-top-left": "100% 100%, 125% 100%, 100% 125%", "from-top-right": "0% 100%, -25% 100%, 0% 125%", "from-bottom-right": "0% 0%, -25% 0%, 0% -25%", "from-bottom-left": "100% 0%, 125% 0%, 100% -25%" }],
];
for (const direction of CORNERS) for (const [progress] of CORNER_WIPES) shows[`Corner-${direction}${progress * 1000}`] = series(() => wipe({ direction }), progress);
shows["CornerStyles"] = series(() => wipe({ direction: "from-top-left", ...styles }), 0.5);
registerRoot(() => Object.entries(shows).map(([id, component]) => h(Composition, { key: id, id, component, width: 64, height: 48, fps: 30, durationInFrames: 40 })));

const host = { engine, runJobs };
const replayer = new Replayer();
async function show(composition: string, frame = 7) {
  const result = await ask(host, { kind: "frame", composition, props: "{}", frame });
  return { diagnostics: result.diagnostics, tree: result.status === "frame" ? replayer.apply(result.bytes).tree() : null };
}
/** The styles of the elements around the content of each scene, from the outside. */
const around = (nodes: ReplayedNode[], content: string, above: Map<string, string>[] = []): Map<string, string>[] | null => {
  for (const node of nodes) {
    if (node.text === content) return above;
    const found = around(node.children ?? [], content, [...above, new Map((node.style ?? []).map(([name, value]) => [name, value]))]);
    if (found) return found;
  }
  return null;
};
/** The outer and the inner element of a presentation. The box in the entering scene is an element too. */
async function cutsOf(id: string, frame = 7) {
  const { diagnostics, tree } = await show(id, frame);
  assert.deepEqual(diagnostics, [], id);
  return { enters: around(tree!, "box")?.slice(-3, -1), leaves: around(tree!, "leaves")?.slice(-2) };
}
const clips = async (id: string, frame?: number) => {
  const { enters, leaves } = await cutsOf(id, frame);
  return [enters?.[1]!.get("clip-path"), leaves?.[1]!.get("clip-path")];
};

test("wipe() cuts both scenes along one edge, from all four sides", async () => {
  for (const [progress, enters, leaves] of WIPES) {
    for (const side of SIDES) assert.deepEqual(await clips(`Wipe-${side}${progress * 1000}`), [`inset(${enters[side]})`, `inset(${leaves[side]})`], `${side} at ${progress}`);
  }
  // Before the transition, in it, and after it. It goes from the left if nothing else is said.
  assert.deepEqual(await clips("Usual", 2), [undefined, "inset(0% 0% 0% 0%)"]);
  assert.deepEqual(await clips("Usual", 7), ["inset(0% 60% 0% 0%)", "inset(0% 0% 0% 40%)"]);
  assert.deepEqual(await clips("Usual", 12), ["inset(0% 0% 0% 0%)", undefined]);
  for (const frame of [2, 7, 12]) assert.deepEqual(await clips("Usual", frame), await clips("FromLeft", frame));
});

test("wipe() cuts both scenes to a triangle, from all four corners", async () => {
  for (const [progress, enters, leaves] of CORNER_WIPES) {
    for (const corner of CORNERS) assert.deepEqual(await clips(`Corner-${corner}${progress * 1000}`), [`polygon(${enters[corner]})`, `polygon(${leaves[corner]})`], `${corner} at ${progress}`);
  }
  const { enters, leaves } = await cutsOf("CornerStyles");
  assert.deepEqual([enters![1]!.get("clip-path"), leaves![1]!.get("clip-path")], ["none", "polygon(100% 100%, 0% 100%, 100% 0%)"]);
  assert.deepEqual([enters![1]!.get("align-items"), leaves![1]!.get("align-items"), leaves![1]!.get("justify-content")], ["center", "center", "end"]);
});

test("iris() cuts only the entering scene, by a circle through the corners at the end", async () => {
  // Half of the diagonal of 60 x 80 is 50.
  for (const [progress, radius] of [[0, 0], [0.25, 12.5], [0.5, 25], [1, 50], [-0.1, 5]] as const) assert.deepEqual(await clips(`Iris${progress * 1000}`), [`circle(${radius}px at 30px 40px)`, undefined]);
});

test("what is in a wipe is in its middle, and at the top left in an iris", async () => {
  for (const [id, middle] of [["Wipe-from-top500", "center"], ["Iris500", undefined]] as const) {
    const { enters, leaves } = await cutsOf(id);
    for (const both of [enters!, leaves!]) {
      assert.deepEqual(both.map((style) => [style.get("justify-content"), style.get("align-items")]), [[undefined, undefined], [middle, middle]]);
      // Both elements are as large as the scene, whatever is in it.
      for (const style of both) assert.deepEqual([style.get("position"), style.get("width"), style.get("height")], ["absolute", "100%", "100%"]);
    }
  }
});

test("the styles of the project go to the outer and the inner element, and win", async () => {
  for (const id of ["WipeStyles", "IrisStyles"]) {
    const { enters, leaves } = await cutsOf(id);
    assert.deepEqual([enters, leaves].map((both) => both!.map((style) => style.get("color"))), [["red", undefined], ["blue", undefined]]);
    assert.deepEqual([enters![1]!.get("clip-path"), enters![1]!.get("opacity")], ["none", "0.5"]);
    assert.deepEqual([leaves![1]!.get("clip-path"), leaves![1]!.get("justify-content")], [id === "WipeStyles" ? "inset(0% 0% 0% 50%)" : undefined, "end"]);
  }
});

test("what is not supported is an error by name that says what works, and wrong options are errors", async () => {
  for (const [id, code, feature, message] of [
    ["Clock", "BV3003", "clockWipe()", /not supported yet.*wipe\(\) from a side or a corner, iris\(\)/] as const,
    ["Flip", "BV3003", "flip()", /three dimensions.*wipe\(\)/] as const,
    ["WrongWay", "BV3001", null, /wipe\(\) goes from-top, .*from-bottom-left, but not "left"/] as const,
    ["NoSize", "BV3001", null, /iris\(\) needs the height of the video as a number, but got undefined/] as const,
    ["NoOptions", "BV3001", null, /iris\(\) needs the width/] as const,
  ]) {
    const { diagnostics, tree } = await show(id);
    assert.equal(tree, null, id);
    const [found] = diagnostics;
    assert.deepEqual([found!.code, found!.severity], [code, "error"], id);
    if (feature !== null) assert.equal(found!.feature, feature);
    assert.match(`${found!.message}. ${found!.fix}`, message);
  }
});

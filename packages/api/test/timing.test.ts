// Sequence, AbsoluteFill, Img and the components that place others in time, against what the installed Remotion put into its page, for 60 frames of each tree.
import { runJobs } from "./plain-engine.ts";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import { createContext, createElement as h, Fragment, type ReactNode, useContext } from "react";
import type { TransitionPresentationComponentProps } from "../src/transitions.ts";
import type { ReplayedNode } from "./engine-host.ts";
import type { Diagnostic } from "../src/problem.ts";
import { type Api, build, plain, timingOf, type Tree } from "./fixtures/observe/src/evaluate.ts";

const { ask, Replayer } = await import("./engine-host.ts");
const api = await import("../src/index.ts");
const { engine } = await import("../src/engine.ts");
const { linearTiming, springTiming, TransitionSeries, useTransitionProgress } = await import("../src/transitions.ts");
const { fade } = await import("../src/transitions-fade.ts");
const { none } = await import("../src/transitions-none.ts");
const { slide } = await import("../src/transitions-slide.ts");
const { classes: classNames, trees: developmentTrees } = await import("./fixtures/observe/src/development.ts");
const { confirm, confirm2, confirm3 } = await import("./fixtures/observe/src/confirm.ts");
const { edges, edges2 } = await import("./fixtures/observe/src/edges.ts");
const { far } = await import("./fixtures/observe/src/far.ts");
const { margin } = await import("./fixtures/observe/src/margin.ts");
const { mixed, mixed2, small } = await import("./fixtures/observe/src/small.ts");
const { transitions } = await import("./fixtures/observe/src/transitions.ts");
const { trees: heldoutTrees } = await import("./fixtures/observe/src/heldout.ts");

const { AbsoluteFill, Composition, Folder, Freeze, Img, Loop, registerRoot, Sequence, Series, Track, useCurrentFrame, useVideoConfig } = api;
const sets: Record<string, Tree[]> = { development: developmentTrees, heldout: heldoutTrees, confirm: confirm.trees, confirm2: confirm2.trees, confirm3: confirm3.trees, edges: edges.trees, edges2: edges2.trees, ...Object.fromEntries(Object.entries({ ...far, ...margin, ...small, mixed, mixed2, ...transitions }).map(([set, { trees }]) => [set, trees])) };

const Probe = ({ id }: { id: string }) => {
  const { durationInFrames, width, height } = useVideoConfig();
  return h("i", { id }, JSON.stringify(plain([useCurrentFrame(), durationInFrames, width, height])));
};
const AroundRoot = createContext("no value");
const Context = () => h("i", null, useContext(AroundRoot));
const Config = () => h("i", null, Object.keys(useVideoConfig()).join());
const LoopProbe = ({ id }: { id: string }) => h("i", { id }, JSON.stringify(plain([useCurrentFrame(), useVideoConfig().durationInFrames, Loop.useLoop()])));
const FreezeBelow = ({ below, ...props }: { below: number; frame: number }) => h(Freeze, { ...props, active: (frame) => frame < below });
const FreezeWhen = ({ value, ...props }: { value: unknown; frame: number }) => h(Freeze, { ...props, active: () => value as boolean });
const Wrapped = (props: { durationInFrames: number }) => h(Series.Sequence, props);
const ProgressProbe = ({ id }: { id: string }) => {
  const { durationInFrames, width, height } = useVideoConfig();
  const { entering, exiting, isInTransitionSeries } = useTransitionProgress();
  return h("i", { id }, JSON.stringify(plain([useCurrentFrame(), durationInFrames, width, height, entering, exiting, isInTransitionSeries])));
};
const Shown = ({ children, presentationDirection, presentationProgress, presentationDurationInFrames, passedProps }: TransitionPresentationComponentProps) =>
  h("u", null, h("s", null, JSON.stringify(plain([presentationDirection, presentationProgress, presentationDurationInFrames, passedProps, useCurrentFrame(), useVideoConfig().durationInFrames]))), children);
const presentations: Record<string, (options: never) => unknown> = { fade, none, slide, shown: (props) => ({ component: Shown, props }) };
const prepare = ({ timing, presentation, ...props }: { timing?: [string]; presentation?: [string, never] }) => ({
  ...props,
  ...(timing ? { timing: timingOf({ Easing: api.Easing, linearTiming, springTiming } as unknown as Api, timing) } : {}),
  ...(presentation ? { presentation: presentations[presentation[0]]!(presentation[1]) } : {}),
});
const Box = ({ id }: { id: string }) => h(AbsoluteFill, { id, ...{ "data-box": "" } });
const WrappedScene = (props: { durationInFrames: number }) => h(TransitionSeries.Sequence, props);
const inTransitions = { Box, ProgressProbe, TransitionSeries, "TransitionSeries.Overlay": TransitionSeries.Overlay, "TransitionSeries.Sequence": TransitionSeries.Sequence, "TransitionSeries.Transition": TransitionSeries.Transition, "#TransitionSeries.Transition": prepare, WrappedScene };
const parts = { ...inTransitions, AbsoluteFill, Config, Context, Folder, Fragment, Freeze, FreezeBelow, FreezeWhen, Img, Loop, LoopProbe, Probe, Sequence, Series, "Series.Sequence": Series.Sequence, Track, Wrapped };

const Trees = ({ set, index }: { set: string; index: number }) => build(h as never, parts, sets[set]![index]!) as ReactNode;
/** Outside of the loop the frame is already beside a whole one. */
const Beside = () => h(Sequence, { from: 0.9999999999999999 }, h(Loop, { durationInFrames: 1 }, h(Sequence, null, h(Frame))));
const Frame = () => String(useCurrentFrame());
const Classes = () => classNames.map((name) => h(AbsoluteFill, { key: name, className: name }));
registerRoot(() =>
  h(
    AroundRoot.Provider,
    { value: "from around the composition" },
    h(Composition, { id: "Trees", component: Trees, width: 64, height: 48, fps: 30, durationInFrames: 60 }),
    h(Composition, { id: "Far", component: Trees, width: 64, height: 48, fps: 30, durationInFrames: 100_060 }),
    h(Composition, { id: "Beside", component: Beside, width: 64, height: 48, fps: 30, durationInFrames: 60 }),
    h(Composition, { id: "Classes", component: Classes, width: 64, height: 48, fps: 30, durationInFrames: 1 }),
  ),
);

type Seen = { error: true } | { text: string | [string, string][]; elements?: { tag: string; style: string; box?: number[]; attributes: Record<string, string> }[] };
type Run = [first: number, last: number, seen: Seen];
const read = (set: string) => JSON.parse(readFileSync(join(import.meta.dirname, `observed-${set}.json`), "utf8")) as { trees: Run[][]; classes: [string, string][] };

/** A spring may differ in the last digits, see values.test.ts, so in the sets with transitions a progress counts with 12 digits. */
const digits = (text: string) => text.replace(/-?\d+\.\d+(e-?\d+)?/g, (number) => String(Number(Number(number).toPrecision(12))));

const flat = (nodes: ReplayedNode[]): ReplayedNode[] => nodes.flatMap((node) => (node.tag ? [node, ...flat(node.children!)] : []));
const textOf = (nodes: ReplayedNode[]): string => nodes.map((node) => node.text ?? textOf(node.children!)).join("");

/** The browser reports the four sides as one `inset`, 0 as 0px, and an opacity with six digits. */
function browserText(style: [string, string][]): string {
  const sides = ["top", "right", "bottom", "left"].map((side) => style.find(([name]) => name === side)?.[1].replace(/^0$/, "0px"));
  const whole = sides.every((side) => side !== undefined);
  const inset = sides.slice(0, sides[3] !== sides[1] ? 4 : sides[2] !== sides[0] ? 3 : sides[1] !== sides[0] ? 2 : 1).join(" ");
  let given = false;
  return style
    .flatMap(([name, value]) => {
      if (name === "opacity") return [`opacity: ${Number(Number(value).toPrecision(6))};`];
      if (!/^(top|right|bottom|left)$/.test(name)) return [`${name}: ${value};`];
      if (!whole) return [`${name}: ${value.replace(/^0$/, "0px")};`];
      if (given) return [];
      given = true;
      return [`inset: ${inset};`];
    })
    .join(" ");
}

/** Pages where only the last digits of a fraction differ, by less than 1e-9 of a frame, as "tree at frame". Each one has the warning. */
const LAST_DIGIT: Record<string, string[]> = { mixed: [43, 44, 45, 46, 47, 48].map((frame) => `112 at ${frame}`), mixed2: ["180 at 12"] };
/** The sets with loops. Pages of the others can have such a frame too, but there it is the same as in Remotion, so nothing is said. */
const WITH_LOOPS = ["loop", "mixed", "mixed2"];
const rounded = ([id, text]: (string | undefined)[]) => {
  const [frame, ...rest] = JSON.parse(text!) as [number, ...unknown[]];
  return [id, Math.round(frame * 1e9) + 0, ...rest]; // Without -0.
};

/** Where slide() puts the boxes of a 64 x 48 picture: the recorded places, and ours from our transforms. */
const MOVE = / ?transform: translate([XY])\(([-\d.e]+)%\);/;
const placesOf = (nodes: ReplayedNode[], x = 0, y = 0): number[][] =>
  nodes.flatMap((node) => {
    if (!node.tag) return [];
    const [, axis, percent] = MOVE.exec(browserText(node.style!)) ?? [];
    const [left, top] = [x + (axis === "X" ? (64 * Number(percent)) / 100 : 0), y + (axis === "Y" ? (48 * Number(percent)) / 100 : 0)];
    return [...(new Map(node.attributes).has("data-box") ? [[left, top, 64, 48]] : []), ...placesOf(node.children!, left, top)];
  });

const host = { engine, runJobs };
const replayer = new Replayer();
/** Of the last page that was shown. */
let uncertain: Diagnostic[] = [];
async function show(composition: string, frame: number, props: object): Promise<ReplayedNode[] | null> {
  const result = await ask(host, { kind: "frame", composition, props: JSON.stringify(props), frame });
  uncertain = result.diagnostics.filter(({ feature }) => feature.endsWith("in a loop with a fraction"));
  return result.status === "frame" ? replayer.apply(result.bytes).tree() : null;
}

for (const [set, trees] of Object.entries(sets)) {
  if (!existsSync(join(import.meta.dirname, `observed-${set}.json`))) continue;
  const observed: Run[][] = read(set).trees;
  test(`trees match the ${set} set`, async (t) => {
    let compared = 0;
    const lastDigit: string[] = [];
    let furthest = 0;
    for (const [index, tree] of trees.entries()) {
      const name = JSON.stringify(tree);
      if (/"Handles"|^\["div"/.test(name)) continue; // See elements.test.ts.
      if (/^\["Loop",\{[^}]*"from"/.test(name)) continue; // Not in the documentation, and refused with BV3004. See scenes.test.ts.
      if (name.includes('"motionBlur"')) continue; // Refused with BV3004. See transitions.test.ts.
      const nan = name.includes('"durationInFrames":"#NaN"'); // On purpose: we refuse this mistake, and Remotion shows nothing.
      for (const [first, last, seen] of observed[index]!) {
        for (let frame = first; frame <= last; frame++) {
          const ours = await show(set in far || set in margin ? "Far" : "Trees", frame, { set, index });
          compared++;
          if (!WITH_LOOPS.includes(set)) assert.deepEqual(uncertain, [], `${name} at ${frame}`);
          if ("error" in seen || nan) {
            assert.equal(ours, null, `${name} must fail`);
            continue;
          }
          assert.ok(ours, `${name} at ${frame} must not fail`);
          const probes = flat(ours).filter((node) => node.tag === "i").map((node) => [new Map(node.attributes).get("id"), textOf(node.children!)]);
          if (Array.isArray(seen.text) && set in LAST_DIGIT && !isDeepStrictEqual(probes, seen.text) && isDeepStrictEqual(probes.map(rounded), seen.text.map(rounded))) {
            lastDigit.push(`${index} at ${frame}`);
            assert.equal(uncertain.length, 1, `${name} at ${frame} has a warning`);
          }
          else if (Array.isArray(seen.text)) assert.deepEqual(probes, seen.text, `${name} at ${frame}`);
          if (set in transitions) assert.equal(digits(textOf(ours)), digits(seen.text as string), `${name} at ${frame}`);
          if (!seen.elements) continue;
          if (name === '["Config"]') assert.equal(textOf(ours), Object.keys(JSON.parse(seen.text as string) as object).join());
          else if (!(set in transitions)) assert.equal(textOf(ours), seen.text, `${name} at ${frame}`);
          const mine = flat(ours).map((node) => ({ tag: node.tag, style: browserText(node.style!), attributes: { ...Object.fromEntries(node.attributes!), ...(node.className ? { class: node.className } : {}) } }));
          // The browser's way of decoding a picture means nothing here.
          // Recorded, overlays and halves: one such element in a tree with an overlay. It draws nothing, and we leave it out. See the README.
          const isWrapper = ({ tag, style, attributes }: (typeof seen.elements)[0]) => tag === "div" && style === "display: contents;" && Object.keys(attributes).length === 0;
          const wrapper = name.includes('"TransitionSeries.Overlay"') ? seen.elements.findIndex(isWrapper) : -1;
          const theirs = seen.elements.filter((_, at) => at !== wrapper).map(({ attributes: { decoding: _, ...attributes }, tag, style }) => ({ tag, style, attributes }));
          if (set === "slides") {
            // slide() is made from the documentation and not from these pages. Two known differences, see the README: Remotion's scene that
            // leaves is a little further back, so places are compared and not styles, and Remotion centers what is in a slide.
            const places = placesOf(ours);
            const boxes = seen.elements.flatMap(({ box }) => (box ? [box] : []));
            assert.equal(places.length, boxes.length);
            // The browser had not placed the page yet in the first two frames of the recording.
            boxes.forEach((box, i) => box[1] !== -999999 && box.forEach((value, side) => (furthest = Math.max(furthest, Math.abs(value - places[i]![side]!)))));
            for (const element of theirs.filter(({ style }) => MOVE.test(style))) {
              assert.match(element.style, / justify-content: center; align-items: center;/);
              element.style = element.style.replace(" justify-content: center; align-items: center;", "");
            }
            for (const element of [...mine, ...theirs]) element.style = element.style.replace(MOVE, "");
          }
          assert.deepEqual(mine, theirs, `${name} at ${frame}`);
        }
      }
    }
    t.diagnostic(`${compared} pages compared`);
    // 0.01% of the scene is 0.0064 of the 64 pixels here, plus what the browser rounds.
    if (set === "slides") assert.ok(furthest < 0.00641, `slide() is ${furthest} pixels away`);
    assert.deepEqual(lastDigit, LAST_DIGIT[set] ?? [], "pages with another last digit");
  });
}

test("a loop that hands out a frame just beside a whole one says so, in every order of the frames", async () => {
  const said = async (frame: number) => {
    await show("Trees", frame, { set: "mixed", index: 112 });
    return uncertain.map(({ code, severity, feature }) => [code, severity, feature]);
  };
  const warning = [["BV3003", "warning", "<Sequence> in a loop with a fraction"]];
  for (const frame of [43, 2, 48, 43, 44]) assert.deepEqual(await said(frame), frame === 2 ? [] : warning, `frame ${frame}`);
  assert.match(uncertain[0]!.message, /useCurrentFrame\(\) can give 7e-15 where Remotion gives 0/);
  assert.match(uncertain[0]!.fix, /Math\.round/);
});

test("the first loop says so too if the frame around it is already beside a whole one, and only once", async () => {
  // Rounding brings frame 5 to exactly 0 again.
  for (const frame of [1, 5, 1]) {
    const shown = Number(textOf((await show("Beside", frame, {}))!));
    assert.equal(shown === 0, frame === 5, `frame ${frame}`);
    assert.deepEqual(uncertain.map(({ feature }) => feature), frame === 5 ? [] : ["<Loop> in a loop with a fraction"], `frame ${frame}`);
  }
});

test("AbsoluteFill leaves out the same inline styles for class names", async () => {
  const ours = await show("Classes", 0, {});
  assert.deepEqual(ours!.map((node) => [node.className, browserText(node.style!)]), read("development").classes);
});

// <TransitionSeries>, its timings and presentations. Chosen by hand, and recorded before the code was written. The sets from `slides` on were
// recorded after it, and `drawn` and `drawn2` come from a fixed seed. See the README.
import type { Case, Curve, Tree } from "./evaluate.ts";

type Timing = [name: string, options?: Record<string, unknown>];
const linear = (durationInFrames: unknown, more: object = {}): Timing => ["linear", { durationInFrames, ...more }];
const probe = (id: string): Tree => ["ProgressProbe", { id }];
const scene = (durationInFrames: unknown, id: string, props: object = {}): Tree => ["TransitionSeries.Sequence", { durationInFrames, ...props }, probe(id)];
/** A `timing` or `presentation` is written as [name, options], see build() in evaluate.ts. "shown" is a presentation of our own that writes down its props. */
const change = (timing: Timing | null, presentation: unknown = ["shown", { a: 1 }], props: object = {}): Tree => ["TransitionSeries.Transition", { ...(timing ? { timing } : {}), ...(presentation ? { presentation } : {}), ...props }];
const over = (durationInFrames: unknown, props: object = {}): Tree => ["TransitionSeries.Overlay", { durationInFrames, ...props }, probe("over")];
const series = (...children: Tree[2][]): Tree => ["TransitionSeries", null, ...children];
const between = (...middle: Tree[]) => series(scene(20, "a"), ...middle, scene(20, "b"));

const looks: Tree[] = [
  between(change(linear(10))),
  between(change(linear(10), ["none"])),
  between(change(linear(10), ["none", { enterStyle: { color: "red" }, exitStyle: { color: "blue" } }])),
  between(change(linear(10), ["fade"])),
  between(change(linear(10), ["fade", { shouldFadeOutExitingScene: true }])),
  between(change(linear(10), ["fade", { shouldFadeOutExitingScene: true, enterStyle: { color: "red", opacity: 0.3 }, exitStyle: { color: "blue", opacity: 0.4, width: 5 } }])),
  between(change(linear(10), ["fade", { enterStyle: { color: "red", position: "relative" }, exitStyle: { color: "blue", opacity: 0.4 } }])),
  between(change(linear(8, { easing: ["quad"] }), ["fade"])),
  between(change(["spring", { config: { damping: 200 }, durationInFrames: 12 }], ["fade", { shouldFadeOutExitingScene: true }])),
  // Beyond 0 and 1.
  between(change(["own", { frames: 10, from: -0.5, to: 1.5 }])),
  between(change(["own", { frames: 10, from: -0.5, to: 1.5 }], ["fade", { shouldFadeOutExitingScene: true }])),
  between(change(linear(10), ["fade"], { motionBlur: {} })),
];

const order: Tree[] = [
  series(change(linear(10)), scene(30, "a")),
  series(scene(30, "a"), change(linear(10))),
  series(change(linear(10)), scene(30, "a"), change(linear(12))),
  series(change(linear(10), ["fade", { shouldFadeOutExitingScene: true }]), scene(30, "a"), change(linear(12), ["fade", { shouldFadeOutExitingScene: true }])),
  series(change(linear(10), ["none"]), scene(30, "a"), change(linear(12), ["none"])),
  series(scene(20, "a"), change(linear(8)), scene(20, "b"), change(linear(6)), scene(20, "c")),
  series(scene(20, "a"), change(linear(8), ["fade"]), scene(20, "b"), change(linear(6), ["none"]), scene(20, "c")),
  // Both transitions of `b` at once.
  series(scene(20, "a"), change(linear(8)), scene(10, "b"), change(linear(8)), scene(20, "c")),
  series(scene(20, "a"), change(linear(10)), scene(10, "b"), change(linear(10)), scene(20, "c")),
  series(scene(20, "a"), scene(10, "b"), change(linear(5)), scene(20, "c")),
  series(scene(20, "a"), change(linear(5)), scene(10, "b"), scene(20, "c")),
  series(scene(10, "a")),
  series(),
  series(change(linear(10))),
  series(scene(20, "a"), change(linear(5)), change(linear(5)), scene(20, "b")),
  series(change(linear(5)), change(linear(5)), scene(20, "b")),
  series(scene(10, "a"), change(linear(10)), scene(20, "b")),
  series(scene(10, "a"), change(linear(11)), scene(20, "b")),
  series(scene(20, "a"), change(linear(11)), scene(10, "b")),
  series(change(linear(11)), scene(10, "a")),
  series(scene(10, "a"), change(linear(11))),
  // The timing.
  between(change(null)),
  between(change(linear(0))),
  between(change(linear(1))),
  between(change(linear(2))),
  between(change(linear(7.5))),
  between(change(linear("#NaN"))),
  between(change(linear(-3))),
  between(change(linear("#Infinity"))),
  between(change(["own", { frames: 7.5 }])),
  between(change(["own", { frames: 0 }])),
  between(change(["own", { frames: "#NaN" }])),
  between(change(["own", { frames: -3 }])),
  between(change(["spring", { config: { damping: 200 } }])),
  between(change(["spring", { config: { damping: 200 }, durationInFrames: 10, reverse: true }])),
  // Children.
  series(scene(20, "a"), null, change(linear(5)), null, scene(20, "b")),
  series(["#list", null, scene(20, "a"), change(linear(5)), scene(20, "b")]),
  series(["Fragment", null, scene(20, "a"), change(linear(5)), scene(20, "b")]),
  series(["Fragment", null, scene(20, "a")], change(linear(5)), scene(20, "b")),
  series(scene(20, "a"), " ", scene(20, "b")),
  series(scene(20, "a"), "text", scene(20, "b")),
  series(["div", null]),
  series(["Series.Sequence", { durationInFrames: 5 }, probe("a")]),
  series(["WrappedScene", { durationInFrames: 5 }, probe("a")]),
  ["TransitionSeries.Sequence", { durationInFrames: 5 }, probe("a")],
  change(linear(5)),
  over(5),
  ["Series", null, scene(20, "a")],
  ["TransitionSeries.Transition", { timing: linear(5), presentation: ["none"] }, probe("a")],
  series(scene(20, "a"), ["TransitionSeries.Transition", { timing: linear(5), presentation: ["none"] }, probe("x")], scene(20, "b")),
];

const scenes: Tree[] = [
  series(scene(20, "a"), change(linear(5)), scene(20, "b", { offset: 4 }), change(linear(5)), scene(20, "c")),
  series(scene(20, "a"), change(linear(5)), scene(20, "b", { offset: -4 }), change(linear(5)), scene(20, "c")),
  series(scene(20, "a", { offset: 6 }), change(linear(5)), scene(20, "b")),
  series(scene(20, "a", { offset: -6 }), change(linear(5)), scene(20, "b")),
  series(scene(20, "a"), scene(20, "b", { offset: 4 }), scene(10, "c", { offset: -2 })),
  series(change(linear(5)), scene(20, "a", { offset: 4 }), change(linear(5))),
  ...[0.5, "#NaN", "#Infinity", null, "2"].map((offset) => series(scene(20, "a"), change(linear(5)), scene(20, "b", { offset }))),
  ...[0, -1, 7.5, "#NaN", "20", null, "#undefined"].map((length) => series(scene(20, "a"), change(linear(5)), scene(length, "b"), scene(10, "c"))),
  series(scene(20, "a"), change(linear(5)), scene("#Infinity", "b")),
  series(scene("#Infinity", "a"), change(linear(5)), scene(20, "b")),
  series(scene("#Infinity", "a"), scene(20, "b")),
  series(scene("#Infinity", "a"), change(linear(5))),
  series(change(linear(5)), scene("#Infinity", "a")),
  ...[{ trimBefore: 4 }, { freeze: 3 }, { hidden: true }, { from: 5 }, { loop: true }, { layout: "none" }, { layout: "absolute-fill" }, { style: { color: "red", opacity: 0.5 }, className: "x" }, { width: 30, height: 20 }, { name: "N", premountFor: 5, postmountFor: 5 }, { className: "flex top-1" }].map((props) =>
    series(scene(20, "a"), change(linear(5), ["fade"]), scene(20, "b", props), change(linear(5), ["fade"]), scene(20, "c")),
  ),
];

const whole: Tree[] = [
  ...[{ from: 5 }, { from: -5 }, { trimBefore: 4 }, { durationInFrames: 22 }, { loop: true, durationInFrames: 15 }, { loop: true, durationInFrames: 50 }, { freeze: 18 }, { hidden: true }, { layout: "none" }, { layout: "absolute-fill" }, { style: { color: "red" }, className: "x" }, { width: 30, height: 20 }, { name: "N", showInTimeline: false }].map(
    (props): Tree => ["TransitionSeries", props, scene(20, "a"), change(linear(8), ["fade"]), scene(20, "b")],
  ),
  ["Sequence", { from: 7, durationInFrames: 25, layout: "none" }, between(change(linear(8), ["fade"]))],
  ["Freeze", { frame: 16 }, between(change(linear(8), ["fade"]))],
  ["Fragment", null, probe("outside"), between(change(linear(8)))],
  // Inside each other.
  series(["TransitionSeries.Sequence", { durationInFrames: 30 }, probe("a"), series(scene(12, "a1"), change(linear(6)), scene(18, "a2"))], change(linear(8)), scene(30, "b")),
  series(["TransitionSeries.Sequence", { durationInFrames: 30 }, probe("a"), ["Sequence", { from: 5 }, probe("a1")]], change(linear(8)), scene(30, "b")),
];

const overlays: Tree[] = [
  between(over(10)),
  between(over(9)),
  between(over(1)),
  between(over(10, { offset: 3 })),
  between(over(10, { offset: -3 })),
  between(over(9, { offset: 2 })),
  between(over(40)),
  between(over(42)),
  between(over(10, { offset: 15 })),
  between(over(10, { offset: 16 })),
  between(over(10, { offset: -15 })),
  between(over(10, { offset: -16 })),
  ...[0, -2, 4.5, "#NaN", "#Infinity", null, "#undefined"].map((length) => between(over(length))),
  ...[0.5, "#NaN", "#Infinity", null].map((offset) => between(over(10, { offset }))),
  between(over(10, { hidden: true })),
  between(over(10, { premountFor: 5, postmountFor: 5 })),
  between(over(10, { style: { color: "red" }, className: "x", layout: "none", from: 3, freeze: 2 })),
  between(over(10), over(5)),
  between(over(10), change(linear(5))),
  between(change(linear(5)), over(10)),
  series(over(10), scene(20, "a")),
  series(scene(20, "a"), over(10)),
  series(over(10)),
  series(scene(20, "a"), change(linear(8)), scene(20, "b"), over(6), scene(20, "c")),
  series(scene(20, "a"), over(6), scene(20, "b"), change(linear(8)), scene(20, "c")),
  // The overlay reaches into the transition.
  series(scene(20, "a"), change(linear(8)), scene(10, "b"), over(10), scene(20, "c")),
  series(scene(20, "a"), change(linear(8)), scene(10, "b"), over(20), scene(20, "c")),
  series(scene(20, "a"), over(10), scene(20, "b", { offset: 4 })),
  series(scene(20, "a"), over(10), scene(20, "b", { offset: -4 })),
  series(scene(20, "a"), over(6), scene(20, "b"), over(6), scene(20, "c")),
];

/** An odd overlay just at the limits: of the scene before it, of frame 0, and of the scene after it. */
const halves: Tree[] = [
  ...[-1, 0, 1].map((offset) => series(scene(20, "a"), scene(8, "b"), over(17, { offset }), scene(20, "c"))),
  ...[-1, 0, 1].map((offset) => series(scene(8, "a"), over(17, { offset }), scene(20, "b"))),
  ...[-1, 0, 1].map((offset) => series(scene(20, "a"), over(17, { offset }), scene(8, "b"))),
  series(scene(20, "a"), scene(20, "b", { offset: -12 }), over(17), scene(20, "c")),
];

const FRAMES = [-5, -1, 0, 0.5, 1, 2, 3, 5, 7.25, 10, 15, 22, 23, 29, 30, 31, 45, 100, "#NaN", "#Infinity"];
const lengths = (timing: Timing, inputs: (number | string)[] = [23.976, 24, 25, 30, 50, 59.94, 60, 120]): Case => ({ call: "timingLength", timing, inputs });
const progress = (timing: Timing, fps = 30, inputs: (number | string)[] = FRAMES): Case => ({ call: "timingProgress", timing, fps, inputs });
const curves: Curve[] = [["quad"], ["in", ["ease"]], ["out", ["back", 3]], ["bezier", 0.1, 0.9, 0.2, 1]];
const DAMPED = { config: { damping: 200 } };
const timings: Case[] = [
  ...[30, 10, 1, 7.5, 0, -3, "#NaN", "#Infinity", null, "#undefined", "10"].flatMap((durationInFrames) => [lengths(linear(durationInFrames), [30]), progress(linear(durationInFrames))]),
  ...curves.map((easing) => progress(linear(30, { easing }))),
  ...[{}, { config: { stiffness: 50 } }, { config: { mass: 0.5 } }, { durationRestThreshold: 0.001 }, { durationInFrames: 30 }, { durationInFrames: 45, durationRestThreshold: 0.001 }, { reverse: true }, { reverse: true, durationInFrames: 20 }, { durationInFrames: 7.5 }, { durationInFrames: 0 }, { config: { overshootClamping: true } }].flatMap((more) => {
    const timing: Timing = ["spring", { ...DAMPED, ...more, config: { damping: 200, ...("config" in more ? more.config : {}) } }];
    return [lengths(timing), progress(timing), progress(timing, 60), progress(timing, 24)];
  }),
];

/** Where slide() puts the scenes. "Box" writes down its place in the page, from the outermost element of the tree. */
const box = (durationInFrames: number, id: string): Tree => ["TransitionSeries.Sequence", { durationInFrames }, ["Box", { id }]];
const slides: Tree[] = [
  ...[null, ["slide"], ...["from-left", "from-right", "from-top", "from-bottom"].map((direction) => ["slide", { direction }])].map((presentation) => series(box(20, "a"), change(linear(10), presentation), box(20, "b"))),
  series(box(20, "a"), change(["spring", { config: { damping: 200 }, durationInFrames: 14 }], ["slide"]), box(20, "b")),
  series(box(20, "a"), change(linear(7, { easing: ["quad"] }), ["slide", { direction: "from-bottom", enterStyle: { color: "red" }, exitStyle: { color: "blue" } }]), box(20, "b")),
  series(change(linear(10), ["slide"]), box(30, "a"), change(linear(12), ["slide", { direction: "from-top" }])),
];

/** Series of any shape, also wrong ones. */
function drawn(seed: number, count: number): Tree[] {
  let state = seed;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  const whole = (low: number, high: number) => Math.floor(low + next() * (high - low + 1));
  const maybe = (chance: number, props: () => object) => (next() < chance ? props() : {});
  const timing = (): Timing => {
    const length = whole(1, 12);
    const kind = next();
    if (kind < 0.6) return linear(length, maybe(0.3, () => ({ easing: curves[whole(0, curves.length - 1)] })));
    if (kind < 0.8) return ["spring", { config: { damping: whole(20, 200) }, durationInFrames: length, ...maybe(0.3, () => ({ reverse: true })) }];
    return ["own", { frames: length, from: whole(-5, 5) / 10, to: whole(5, 15) / 10 }];
  };
  const presentation = () => [["shown", { a: 1 }], ["none"], ["fade"], ["fade", { shouldFadeOutExitingScene: true }]][whole(0, 3)];
  const node = (depth: number, id: string): Tree => {
    const children: Tree[] = [];
    const count = whole(1, 4);
    if (next() < 0.2) children.push(change(timing(), presentation()));
    for (let i = 0; i < count; i++) {
      const inner = depth > 0 && next() < 0.4 ? [node(depth - 1, `${id}${i}`)] : [];
      children.push(["TransitionSeries.Sequence", { durationInFrames: whole(8, 26), ...maybe(0.25, () => ({ offset: whole(-9, 9) })), ...maybe(0.1, () => ({ trimBefore: whole(0, 9) })), ...maybe(0.07, () => ({ freeze: whole(0, 20) })) }, probe(`${id}${i}`), ...inner]);
      const kind = next();
      if (i === count - 1 && kind < 0.7) break;
      if (kind < 0.65) children.push(change(timing(), presentation()));
      else if (kind < 0.85) children.push(["TransitionSeries.Overlay", { durationInFrames: whole(1, 24), ...maybe(0.4, () => ({ offset: whole(-8, 8) })) }, probe(`${id}over${i}`)]);
    }
    return ["TransitionSeries", { ...maybe(0.3, () => ({ from: whole(-9, 15) })), ...maybe(0.15, () => ({ trimBefore: whole(0, 9) })), ...maybe(0.15, () => ({ durationInFrames: whole(10, 45) })), ...maybe(0.1, () => ({ layout: "none" })) }, ...children];
  };
  return Array.from({ length: count }, () => node(whole(0, 2), "t"));
}

const set = (...trees: Tree[]) => ({ cases: [] as Case[], trees });
export const transitions = { looks: set(...looks), order: set(...order), scenes: set(...scenes), whole: set(...whole), overlays: set(...overlays), timings: { cases: timings, trees: [] as Tree[] }, slides: set(...slides), halves: set(...halves), drawn: set(...drawn(20270601, 150)), drawn2: set(...drawn(20270602, 150)) };

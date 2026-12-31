// Still, Folder, Freeze, Series, Loop, the prop `loop`, Track and interpolateColors. Chosen by hand, and recorded before the code was written.
// `mixed`, `mixed2` and `colors2` are drawn from fixed seeds, and were recorded only after the code was finished. See the README.
import type { Case, Curve, Tree } from "./evaluate.ts";

const probe = (id = "a"): Tree => ["Probe", { id }];
const loopProbe = (id = "a"): Tree => ["LoopProbe", { id }];
const scene = (durationInFrames: unknown, id: string, props: object = {}): Tree => ["Series.Sequence", { durationInFrames, ...props }, probe(id)];
const NONE = { layout: "none" };

const freeze: Tree[] = [
  ["Freeze", { frame: 30 }, probe()],
  ["Freeze", { frame: 0 }, probe()],
  ["Freeze", { frame: 12.5 }, probe()],
  ["Freeze", { frame: -5 }, probe()],
  ["Freeze", { frame: 500 }, probe()],
  ["Freeze", {}, probe()],
  ["Freeze", { frame: "#NaN" }, probe()],
  ["Freeze", { frame: "#Infinity" }, probe()],
  ["Freeze", { frame: "10" }, probe()],
  ["Freeze", { frame: null }, probe()],
  ["Freeze", { frame: 7, active: false }, probe()],
  ["Freeze", { frame: 7, active: true }, probe()],
  ["Freeze", { frame: 7, active: 0 }, probe()],
  ["Freeze", { frame: 7, active: "yes" }, probe()],
  ["Freeze", { frame: 7, active: null }, probe()],
  ["FreezeBelow", { frame: 20, below: 20 }, probe()],
  ["Sequence", { from: 10, ...NONE }, ["FreezeBelow", { frame: 20, below: 20 }, probe()]],
  ["Sequence", { from: 10, ...NONE }, ["Freeze", { frame: 5 }, probe()]],
  ["Sequence", { from: 10, durationInFrames: 20, ...NONE }, ["Freeze", { frame: 5 }, probe("a"), ["Sequence", { from: 3, ...NONE }, probe("b")], ["Sequence", { from: 6, ...NONE }, probe("c")]]],
  ["Freeze", { frame: 25 }, ["Sequence", { from: 10, durationInFrames: 10, ...NONE }, probe("a")], ["Sequence", { from: 20, ...NONE }, probe("b"), ["Sequence", { from: 4, ...NONE }, probe("c")]]],
  ["Freeze", { frame: 25 }, ["Freeze", { frame: 8 }, probe()]],
  ["Freeze", { frame: 25 }, ["Freeze", { frame: 8, active: false }, probe()]],
  ["Freeze", { frame: 25 }, ["FreezeBelow", { frame: 3, below: 26 }, probe()]],
  ["Freeze", { frame: 25 }, ["Sequence", { from: 10, ...NONE }, ["FreezeBelow", { frame: 3, below: 16 }, probe()]]],
  ["Freeze", { frame: 25 }, ["Sequence", { from: 10, freeze: 4, ...NONE }, probe()]],
  ["Sequence", { from: 10, freeze: 4, ...NONE }, ["Freeze", { frame: 25 }, probe("a"), ["Sequence", { from: 5, ...NONE }, probe("b")]]],
  ["Sequence", { from: 10, trimBefore: 5, ...NONE }, ["Freeze", { frame: 25 }, probe("a"), ["Sequence", { from: 5, ...NONE }, probe("b")]]],
  ["Freeze", { frame: 25, style: { color: "red" }, className: "x" }, ["b", null, "text"]],
  ["Sequence", { from: 20 }, ["Freeze", { frame: -5 }, probe()]],
  ["Sequence", { from: 20 }, ["Freeze", { frame: -25 }, probe()]],
  ["Sequence", { from: -20 }, ["Freeze", { frame: 5 }, probe()]],
  ["Sequence", { from: 20, durationInFrames: 10 }, ["Freeze", { frame: 45 }, probe()]],
  ["Sequence", { from: 20, durationInFrames: 10 }, ["Freeze", { frame: 38 }, probe()]],
  ["Sequence", { from: 20, durationInFrames: 10 }, ["Freeze", { frame: 38.7 }, probe()]],
  ["Freeze", { frame: 59.5 }, probe()],
  ["Sequence", { freeze: 500 }, probe()],
  ["Sequence", { from: 20, freeze: 45 }, probe()],
  ["Sequence", { from: 20, freeze: 39.5 }, probe()],
  ["Sequence", { from: 20, trimBefore: 5, freeze: 45 }, probe()],
  ["Sequence", { from: 10 }, ["Sequence", { from: 20, freeze: 45 }, probe("a"), ["Sequence", { from: 5 }, probe("b")]]],
  ["Freeze", { frame: 30 }, ["Sequence", { from: 10, freeze: 80 }, probe()]],
  ["FreezeWhen", { frame: 7, value: 1 }, probe()],
  ["FreezeWhen", { frame: 7, value: 0 }, probe()],
  ["FreezeWhen", { frame: 7, value: "#undefined" }, probe()],
  ["Freeze", { frame: 7 }],
];

const folders: Tree[] = [
  ...["Visuals", "a-1", "a b", "a_b", "", "中文", "ä", "#undefined", 5, "a/b"].map((name): Tree => ["Folder", { name }, ["b", null, "in"]]),
  ["Folder", { name: "A" }, ["Folder", { name: "B" }, probe()]],
  ["Folder", {}, probe()],
];

const series: Tree[] = [
  ["Series", null, scene(10, "a"), scene(15, "b"), scene(20, "c")],
  ["Series", null, scene(10, "a", { offset: 5 }), scene(15, "b", { offset: -4 }), scene(20, "c")],
  ["Series", null, scene(10, "a", { offset: -3 }), scene(15, "b")],
  ["Series", null, scene(10, "a"), scene("#Infinity", "b")],
  ["Series", null, scene("#Infinity", "a"), scene(10, "b")],
  ["Series", null, scene(10, "a"), null, scene(10, "b"), "", scene(10, "c")],
  ["Series", null, ["Fragment", null, scene(10, "a"), scene(10, "b")], scene(10, "c")],
  ["Series", null, ["#list", null, scene(10, "a"), scene(10, "b")], ["Fragment", null, ["Fragment", null, scene(10, "c")], null, scene(10, "d")]],
  ["Series", null],
  ["Series", null, scene(10, "a"), ["b", null, "no scene"]],
  ["Series", null, scene(10, "a"), "text"],
  ["Series", null, scene(10, "a"), " "],
  ["Series", null, scene(10, "a"), ["Sequence", { from: 5 }, probe("b")]],
  ["Series", null, ["Wrapped", { durationInFrames: 10 }, probe("a")]],
  scene(10, "a"),
  ["Series", null, scene(undefined, "a")],
  ["Series", null, scene("#undefined", "a")],
  ["Series", null, scene(10, "a"), scene("#undefined", "b")],
  ["Series", null, scene(0, "a"), scene(5, "b")],
  ["Series", null, scene(-3, "a"), scene(5, "b")],
  ["Series", null, scene(2.5, "a"), scene(5, "b")],
  ["Series", null, scene(5, "a"), scene(2.5, "b")],
  ["Series", null, scene("10", "a"), scene(5, "b")],
  ["Series", null, scene("#NaN", "a"), scene(5, "b")],
  ["Series", null, scene(5, "a"), scene("#NaN", "b")],
  ["Series", null, scene(5, "a", { offset: 1.5 }), scene(5, "b")],
  ["Series", null, scene(5, "a"), scene(5, "b", { offset: -0.5 })],
  ["Series", null, scene(5, "a", { offset: "#NaN" }), scene(5, "b")],
  ["Series", null, scene(5, "a", { offset: "#Infinity" }), scene(5, "b")],
  ["Series", null, scene(5, "a", { offset: "2" }), scene(5, "b")],
  ["Series", null, scene(5, "a", { offset: null }), scene(5, "b")],
  ["Series", null, scene(10, "a", { trimBefore: 4 }), scene(10, "b")],
  ["Series", null, scene(10, "a", { freeze: 4 }), scene(10, "b", { freeze: 2 }), scene(10, "c")],
  ["Series", null, scene(10, "a", { hidden: true }), scene(10, "b")],
  ["Series", null, scene(10, "a", { from: 7 }), scene(10, "b")],
  ["Series", null, scene(10, "a", { layout: "none" }), scene(10, "b", { style: { color: "red" }, className: "x" }), scene(10, "c", { name: "C", premountFor: 5, postmountFor: 5 })],
  ["Series", null, scene(10, "a", { layout: "none", style: { color: "red" } })],
  ["Series", null, scene(10, "a", { layout: "none", className: "x" })],
  ["Series", null, scene(10, "a", { width: 20, height: 10 })],
  ["Series", { from: 12 }, scene(10, "a"), scene(10, "b")],
  ["Series", { from: 12, durationInFrames: 15 }, scene(10, "a"), scene(10, "b")],
  ["Series", { trimBefore: 5 }, scene(10, "a"), scene(10, "b")],
  ["Series", { freeze: 12 }, scene(10, "a"), scene(10, "b")],
  ["Series", { hidden: true }, scene(10, "a")],
  ["Series", { layout: "absolute-fill", style: { color: "red" }, className: "x", name: "S" }, scene(10, "a")],
  ["Series", { style: { color: "red" } }, scene(10, "a")],
  ["Series", { className: "x" }, scene(10, "a")],
  ["Series", null, ["Series.Sequence", { durationInFrames: 30, offset: 5 }, probe("a"), ["Series", null, scene(10, "b"), scene(10, "c")]], scene(10, "d")],
  ["Sequence", { from: 8, durationInFrames: 22 }, ["Series", null, scene(10, "a"), scene(10, "b"), scene(10, "c")]],
  ["Freeze", { frame: 12 }, ["Series", null, scene(10, "a"), scene(10, "b")]],
  ["Series", null, scene(10, "a"), scene("#Infinity", "b"), null],
  ["Series", null, scene(10, "a"), scene("#Infinity", "b"), ["Fragment", null]],
  ["Series", null, ["Series", null, scene(10, "a")]],
  ["Series", null, ["Series.Sequence", { durationInFrames: 10 }], scene(5, "b")],
  ["Series", null, scene(10, "a", { offset: -20 }), scene(10, "b", { offset: 15 })],
  ["Series", null, scene(10, "a", { layout: "other" })],
  ["Series", { durationInFrames: 0 }, scene(10, "a")],
];

const loop: Tree[] = [
  ["Loop", { durationInFrames: 10 }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: 2 }, loopProbe()],
  ["Loop", { durationInFrames: 25, times: 2 }, loopProbe()],
  ["Loop", { durationInFrames: 50, times: 3 }, loopProbe()],
  ["Loop", { durationInFrames: 100 }, loopProbe()],
  ["Loop", { durationInFrames: 1 }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: "#Infinity" }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: "#undefined" }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: 0 }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: -1 }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: 1.5 }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: "#NaN" }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: "2" }, loopProbe()],
  ["Loop", { durationInFrames: 10, times: null }, loopProbe()],
  ["Loop", {}, loopProbe()],
  ["Loop", { durationInFrames: 0 }, loopProbe()],
  ["Loop", { durationInFrames: -5 }, loopProbe()],
  ["Loop", { durationInFrames: 7.5 }, loopProbe()],
  ["Loop", { durationInFrames: 0.5 }, loopProbe()],
  ["Loop", { durationInFrames: "#NaN" }, loopProbe()],
  ["Loop", { durationInFrames: "#Infinity" }, loopProbe()],
  ["Loop", { durationInFrames: "10" }, loopProbe()],
  ["Loop", { durationInFrames: 10, layout: "none" }, loopProbe()],
  ["Loop", { durationInFrames: 10, layout: "none", style: { color: "red" } }, loopProbe()],
  ["Loop", { durationInFrames: 10, layout: "none", className: "x" }, loopProbe()],
  ["Loop", { durationInFrames: 10, style: { color: "red" }, className: "x", name: "L", showInTimeline: false }, loopProbe()],
  ["Loop", { durationInFrames: 10, premountFor: 5, postmountFor: 5, times: 2 }, loopProbe()],
  ["Loop", { durationInFrames: 10, layout: "other" }, loopProbe()],
  ["Loop", { durationInFrames: 10, from: 5 }, loopProbe()],
  ["Loop", { durationInFrames: 10, trimBefore: 5 }, loopProbe()],
  ["Loop", { durationInFrames: 10, freeze: 5 }, loopProbe()],
  ["Loop", { durationInFrames: 10, hidden: true }, loopProbe()],
  ["Loop", { durationInFrames: 10, width: 20, height: 10 }, loopProbe(), probe("b")],
  ["Loop", { durationInFrames: 25 }, loopProbe("a"), ["Loop", { durationInFrames: 10 }, loopProbe("b")]],
  ["Loop", { durationInFrames: 25, times: 2 }, ["Loop", { durationInFrames: 5, times: 3 }, loopProbe("b")]],
  ["Loop", { durationInFrames: 20 }, ["Sequence", { from: 5, durationInFrames: 10 }, loopProbe("a")], ["Sequence", { from: 15 }, loopProbe("b")]],
  ["Sequence", { from: 7, durationInFrames: 30 }, loopProbe("x"), ["Loop", { durationInFrames: 8 }, loopProbe("a")]],
  ["Sequence", { from: 7, durationInFrames: 30 }, ["Loop", { durationInFrames: 8, times: 10 }, loopProbe("a")]],
  ["Sequence", { from: -7 }, ["Loop", { durationInFrames: 8, times: 4 }, loopProbe("a")]],
  ["Sequence", { from: 7, trimBefore: 5 }, ["Loop", { durationInFrames: 8 }, loopProbe("a")]],
  ["Sequence", { from: 2.5 }, ["Loop", { durationInFrames: 8 }, loopProbe("a")]],
  ["Freeze", { frame: 23 }, ["Loop", { durationInFrames: 10 }, loopProbe("a")]],
  ["Loop", { durationInFrames: 10 }, ["Freeze", { frame: 23 }, loopProbe("a")]],
  ["Sequence", { freeze: 23 }, ["Loop", { durationInFrames: 10 }, loopProbe("a")]],
  ["Loop", { durationInFrames: 10 }, ["Sequence", { freeze: 3 }, loopProbe("a")]],
  ["Loop", { durationInFrames: 20 }, ["Series", null, ["Series.Sequence", { durationInFrames: 12 }, loopProbe("a")], ["Series.Sequence", { durationInFrames: 12 }, loopProbe("b")]]],
  ["Series", null, scene(10, "a"), ["Series.Sequence", { durationInFrames: 25 }, ["Loop", { durationInFrames: 10 }, loopProbe("b")]], scene(10, "c")],
  loopProbe(),
  ["Loop", { durationInFrames: 0.7 }, loopProbe()],
  ["Loop", { durationInFrames: 1.1, times: 20 }, loopProbe()],
  ["Loop", { durationInFrames: 2.3, times: 9 }, loopProbe()],
  ["Loop", { durationInFrames: 3.3 }, ["Loop", { durationInFrames: 1.1 }, loopProbe()]],
  ["Sequence", { from: 4, durationInFrames: 20, trimBefore: 10 }, ["Loop", { durationInFrames: 8 }, loopProbe()]],
  ["Sequence", { from: 4, durationInFrames: 20, trimBefore: 10 }, ["Loop", { durationInFrames: 8, times: 9 }, loopProbe()]],
  ["Sequence", { from: -30, durationInFrames: 80 }, ["Loop", { durationInFrames: 8 }, loopProbe()]],
  ["Sequence", { from: 4, durationInFrames: 20.5 }, ["Loop", { durationInFrames: 8 }, loopProbe()]],
  ["Sequence", { from: 20 }, ["Freeze", { frame: -10 }, probe("b"), ["Loop", { durationInFrames: 8 }, loopProbe()]]],
];

/** The timing prop, which the documentation describes with the same words as Loop. */
const looped: Tree[] = [
  ["Sequence", { loop: true, durationInFrames: 10 }, loopProbe()],
  ["Sequence", { loop: true }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: "#Infinity" }, loopProbe()],
  ["Sequence", { loop: false, durationInFrames: 10 }, loopProbe()],
  ["Sequence", { loop: "yes", durationInFrames: 10 }, loopProbe()],
  ["Sequence", { loop: null, durationInFrames: 10 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 7.5 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, from: 5 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, from: -5 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, from: 2.5 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, trimBefore: 4 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, from: 5, trimBefore: 4 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, from: 5, freeze: 4 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, freeze: 14 }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, hidden: true }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, loopBehavior: "extend" }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, layout: "none" }, loopProbe()],
  ["Sequence", { loop: true, durationInFrames: 10, width: 20, height: 10, style: { color: "red" }, className: "x" }, loopProbe("a"), probe("b")],
  ["Sequence", { durationInFrames: 25, from: 3 }, ["Sequence", { loop: true, durationInFrames: 10, from: 2 }, loopProbe("a"), ["Sequence", { from: 4, durationInFrames: 3 }, loopProbe("b")]]],
  ["Sequence", { from: 4, durationInFrames: 20, trimBefore: 10 }, ["Sequence", { loop: true, durationInFrames: 8 }, loopProbe()]],
  ["Sequence", { loop: true, durationInFrames: 20 }, ["Sequence", { loop: true, durationInFrames: 6 }, loopProbe()]],
  ["Sequence", { loop: true, durationInFrames: 20 }, ["Loop", { durationInFrames: 6, times: 2 }, loopProbe()]],
  ["Loop", { durationInFrames: 20 }, ["Sequence", { loop: true, durationInFrames: 6 }, loopProbe()]],
  ["Series", null, scene(10, "a", { loop: true }), scene(10, "b")],
  ["Series", { loop: true, durationInFrames: 20 }, scene(10, "a"), scene(10, "b")],
  ["Series", { loop: true, durationInFrames: 15 }, scene(10, "a"), scene(10, "b")],
  ["AbsoluteFill", { loop: true, durationInFrames: 10 }, loopProbe()],
  ["AbsoluteFill", { loop: true, durationInFrames: 10, from: 5, trimBefore: 4 }, loopProbe()],
  ["AbsoluteFill", { loop: true }, loopProbe()],
  ["Img", { src: "IMAGE", loop: true, durationInFrames: 10, from: 5 }],
];


const track: Tree[] = [
  ["Track", { name: "T" }, probe("a"), ["b", null, "text"]],
  ["Track", { from: 10, durationInFrames: 20, trimBefore: 3, width: 20, height: 10 }, probe()],
  ["Track", { freeze: 4 }, probe()],
  ["Track", { hidden: true }, probe()],
  ["Track", { loop: true, durationInFrames: 10, from: 3 }, loopProbe()],
  ["Track", { style: { color: "red" }, className: "x", layout: "absolute-fill" }, probe()],
  ["Track", null, ["Sequence", { durationInFrames: 10 }, probe("a")], ["Sequence", { from: 5, durationInFrames: 10 }, probe("b")]],
];

type Colors = Extract<Case, { call: "interpolateColors" }>;
const HALF = [0, 5, 10, 13, 20];
const pair = (from: unknown, to: unknown, inputs: Colors["inputs"] = HALF, more: Partial<Colors> = {}): Colors => ({ call: "interpolateColors", inputRange: [0, 20], outputRange: [from, to], inputs, ...more });
/** One colour alone shows how a text is read. */
const read = (...texts: unknown[]): Colors[] => texts.map((text) => ({ call: "interpolateColors", inputRange: [0], outputRange: [text], inputs: [0] }));

const colors: Case[] = [
  pair("red", "yellow"),
  pair("#ff0000", "#ffff00"),
  pair("rgba(255, 0, 0, 1)", "rgba(255, 255, 0, 0)"),
  pair("black", "white", Array.from({ length: 41 }, (_, i) => i / 2)),
  pair("rgba(0, 0, 0, 0)", "rgba(255, 255, 255, 1)", Array.from({ length: 41 }, (_, i) => i / 2)),
  pair("transparent", "red"),
  pair("red", "blue", [-30, -5, -0.001, 20.001, 25, 100, "#NaN", "#Infinity", "#-Infinity", "#undefined"]),
  { ...pair("red", "blue"), inputRange: [0, 10, 20], outputRange: ["red", "lime", "blue"], inputs: [-1, 0, 4, 10, 10.5, 15, 20, 21] },
  { ...pair("red", "blue"), inputRange: [0, 10], outputRange: ["red"] },
  { ...pair("red", "blue"), inputRange: [], outputRange: [] },
  { ...pair("red", "blue"), inputRange: [10, 0] },
  { ...pair("red", "blue"), inputRange: [5, 5] },
  { ...pair("red", "blue"), inputRange: [0, "#Infinity"] },
  { ...pair("red", "blue"), inputRange: [0], outputRange: ["red"], inputs: [-5, 0, 5, "#NaN"] },
  pair("red", "blue", HALF, { options: { posterize: 3 } }),
  pair("red", "blue", [0], { options: { posterize: 0 } }),
  pair("red", "blue", [0], { options: { posterize: -1 } }),
  pair("red", "blue", [0, 7, 9], { options: { posterize: 2.5 } }),
  pair("red", "blue", [25], { options: { extrapolateRight: "extend" } }),
  pair("red", "blue", HALF, { easing: ["in", ["quad"]] }),
  pair("rgba(100, 100, 100, 0.5)", "rgba(200, 200, 200, 0.9)", [0, 2, 4, 6, 14, 16, 18, 20], { easing: ["back", 4] }),
  pair("rgba(100, 100, 100, 0.5)", "rgba(200, 200, 200, 0.9)", [0, 2, 4, 6, 14, 16, 18, 20], { easing: ["out", ["elastic", 3]] }),
  { ...pair("red", "blue", [0, 4, 10, 13, 20]), inputRange: [0, 10, 20], outputRange: ["black", "red", "white"], easing: [["in", ["quad"]], ["out", ["quad"]]] },
  { ...pair("red", "blue", [0]), inputRange: [0, 10, 20], outputRange: ["black", "red", "white"], easing: [["quad"]] },
  pair("hsl(0, 100%, 50%)", "hsl(60, 100%, 50%)"),
  pair("hsla(350, 80%, 40%, 0.2)", "hsla(10, 30%, 70%, 0.7)"),
  pair("oklch(0.5 0.2 240)", "oklch(0.9 0.1 120)"),
  pair("oklch(0.5 0.2 240 / 1)", "oklch(0.9 0.1 120 / 0.5)"),
  pair("oklab(0.5 -0.1 0.1)", "oklab(0.9 0 0)"),
  pair("lab(50 -20 40)", "lab(90 0 0)"),
  pair("lch(50 60 240)", "lch(90 30 120)"),
  pair("hwb(0 0% 0%)", "hwb(120 10% 10%)"),
  pair("rgba(10, 10, 10, 0.05)", "rgba(250, 250, 250, 0.95)", Array.from({ length: 21 }, (_, i) => i), { easing: ["back", 4] }),
  pair("black", "white", Array.from({ length: 21 }, (_, i) => i), { easing: ["out", ["elastic", 3]] }),
  pair("transparent", "white", Array.from({ length: 21 }, (_, i) => i), { easing: ["inOut", ["back", 4]] }),
  { ...pair("red", "blue", [0.35, 7.77, 19.2]), inputRange: [0, 7, 20], outputRange: ["#123456", "oklch(0.7 0.15 180 / 0.5)", "hsla(17, 62%, 23%, 0.33)"] },
  ...read("#f00", "#F0a", "#f008", "#ff000080", "#FF0000", "#ff00", "#ff000", "ff0000", "RED", " red ", "Red", "rebeccapurple", "grey", "darkslategrey", "currentcolor", "currentColor", "inherit", "", "nonsense", null, "#undefined", 255, 4278190335),
  ...read("rgb(1,2,3)", "rgb( 1 , 2 , 3 )", "rgb(1 2 3)", "rgb(1 2 3 / 0.5)", "rgb(1 2 3 / 50%)", "rgba(1 2 3 / 0.5)", "rgb(1, 2, 3, 0.5)", "rgba(1, 2, 3)", "rgba(1, 2, 3, 50%)", "rgb(10%, 20%, 30%)", "rgb(10% 20% 30%)", "rgb(300, -20, 3)", "rgb(1.5, 2.4, 2.6)", "rgba(1, 2, 3, 1.5)", "rgba(1, 2, 3, -1)", "rgba(1, 2, 3, .5)", "rgba(1,2,3,0.12345678)", "RGB(1, 2, 3)", "rgb(1, 2)", "rgb(none 2 3)", "rgba(1,2,3,1e-3)", "rgb(1, 2 3)"),
  ...read("hsl(120, 50%, 50%)", "hsl(120 50% 50%)", "hsl(120 50% 50% / 0.3)", "hsl(120deg, 50%, 50%)", "hsl(0.5turn 50% 50%)", "hsl(2rad 50% 50%)", "hsl(100grad 50% 50%)", "hsl(-120, 50%, 50%)", "hsl(480, 50%, 50%)", "hsl(120.5, 33.3%, 44.4%)", "hsl(120, 150%, 50%)", "hsl(120, 50, 50)", "hsla(120, 50%, 50%, 50%)", "hsl(210, 0%, 40%)", "hsl(17, 62%, 23%)"),
  ...read("hwb(120 10% 10%)", "hwb(120 60% 60%)", "hwb(120 10% 10% / 0.5)", "hwb(100grad 0% 0%)", "hwb(90deg 0% 0%)", "hwb(2turn 0% 0%)", "hwb(-30 20% 5%)", "hwb(120, 10%, 10%)", "hwb(120 10 10)"),
  ...read("lab(50 -20 40)", "lab(50% -20 40)", "lab(50% -20% 40%)", "lab(29.2345% 39.3825 20.0664)", "lab(50 -20 40 / 0.3)", "lab(100 0 0)", "lab(0 0 0)", "lab(150 0 0)", "lab(50 150 -150)", "lab(5 1 2)"),
  ...read("lch(50 60 240)", "lch(50% 60 240)", "lch(50% 40% 240)", "lch(52.2345% 72.2 56.2)", "lch(50 60 0.5turn)", "lch(50 60 240deg / 50%)", "lch(50 -10 240)", "lch(50 60 600)"),
  ...read("oklab(0.5 -0.1 0.1)", "oklab(50% -0.1 0.1)", "oklab(50% -25% 25%)", "oklab(0.5 -0.1 0.1 / 0.4)", "oklab(1 0 0)", "oklab(0 0 0)", "oklab(0.7 0.3 -0.3)", "oklab(1.5 0 0)", "oklab(.5 .05 none)"),
  ...read("oklch(0.5 0.2 240)", "oklch(50% 0.2 240)", "oklch(0.7 0.15 180 / 0.5)", "oklch(70% 50% 180deg / 50%)", "oklch(0.7 0.4 150)", "oklch(0.7 0.15 0.5turn)", "oklch(0.7 0.15 -60)", "oklch(0.7 0.15 none)", "oklch(0.7, 0.15, 180)", "OKLCH(0.7 0.15 180)", "oklch(0.623 0.214 259.815)"),
  ...read("color(display-p3 1 0 0)", "color(srgb 1 0 0)", "color-mix(in srgb, red, blue)", "var(--x)", "light-dark(red, blue)", "rgb(from red r g b)", "linear-gradient(red, blue)"),
];

type Set = { cases: Case[]; trees: Tree[] };
const trees = (...trees: Tree[]): Set => ({ cases: [], trees });
export const small: Record<"still" | "freeze" | "series" | "loop" | "track" | "colors", Set> = {
  still: trees(...folders),
  freeze: trees(...freeze),
  series: trees(...series),
  loop: trees(...loop, ...looped),
  track: trees(...track),
  colors: { cases: colors, trees: [] },
};

const random = (seed: number) => {
  let state = seed;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296;
  return { next, whole: (low: number, high: number) => Math.floor(low + next() * (high - low + 1)) };
};

/** Everything inside of everything else, with times that begin and end anywhere, also outside of the parent. */
function draw(seed: number, count: number, wholes = 0.85): Set {
  const { next, whole } = random(seed);
  /** Whole numbers, and sometimes tenths. */
  const time = (low: number, high: number) => (next() < wholes ? whole(low, high) : whole(low * 10, high * 10) / 10);
  const maybe = (chance: number, props: object) => (next() < chance ? props : {});
  const node = (depth: number, id: string): Tree => {
    const inner = (): Tree[] => [loopProbe(id), ...(depth > 0 ? Array.from({ length: whole(1, 2) }, (_, i) => node(depth - 1, `${id}${i}`)) : [])];
    const timing = () => ({ ...maybe(0.7, { from: time(-12, 25) }), ...maybe(0.3, { trimBefore: time(0, 9) }), ...maybe(0.15, { freeze: time(-10, 80) }) });
    const kind = next();
    if (kind < 0.2) return ["Freeze", { frame: time(-15, 75), ...maybe(0.2, { active: false }) }, ...inner()];
    if (kind < 0.3) return ["FreezeBelow", { frame: time(0, 40), below: whole(0, 40) }, ...inner()];
    if (kind < 0.5) return ["Loop", { durationInFrames: time(1, 25), ...maybe(0.5, { times: whole(0, 5) }), ...NONE }, ...inner()];
    if (kind < 0.65) return ["Sequence", { ...timing(), durationInFrames: time(1, 25), loop: true, ...NONE }, ...inner()];
    if (kind < 0.75) return ["Track", { ...timing(), ...maybe(0.5, { durationInFrames: time(1, 40) }) }, ...inner()];
    if (kind < 0.85) return ["Sequence", { ...timing(), ...maybe(0.6, { durationInFrames: time(1, 40) }), ...NONE }, ...inner()];
    const scenes = Array.from({ length: whole(1, 4) }, (_, i): Tree => {
      const { from: _from, ...rest } = timing() as { from?: number };
      return ["Series.Sequence", { ...rest, durationInFrames: time(1, 20), ...maybe(0.4, { offset: whole(-8, 8) }), ...NONE }, ...(i === 0 ? inner() : [loopProbe(`${id}s${i}`)])];
    });
    return ["Series", { ...maybe(0.4, { from: time(-12, 25) }), ...maybe(0.3, { durationInFrames: time(1, 50) }) }, ...scenes];
  };
  return trees(...Array.from({ length: count }, () => node(whole(1, 3), "a")));
}

export const mixed = draw(20270501, 300);
export const mixed2 = draw(20270503, 200, 0.4);

/** Colours in every documented form, with ranges, easings and inputs between them. */
function drawColors(seed: number, count: number): Set {
  const { next, whole } = random(seed);
  const number = (low: number, high: number, digits: number) => String(Number((low + next() * (high - low)).toFixed(digits)));
  const hue = () => `${number(-400, 800, whole(0, 2))}${next() < 0.3 ? "deg" : ""}`;
  const end = () => (next() < 0.4 ? ` / ${next() < 0.5 ? number(0, 1, 3) : `${number(0, 100, 1)}%`})` : ")");
  const share = () => `${number(0, 100, whole(0, 2))}%`;
  const color = (): string => {
    const kind = whole(0, 10);
    if (kind === 0) return `#${Array.from({ length: [3, 4, 6, 8][whole(0, 3)]! }, () => whole(0, 15).toString(16)).join("")}`;
    if (kind === 1) return ["teal", "salmon", "transparent", "peachpuff", "navy", "gold", "lightgray"][whole(0, 6)]!;
    if (kind === 2) return `rgb(${whole(0, 255)}, ${whole(0, 255)}, ${whole(0, 255)})`;
    if (kind === 3) return `rgba(${number(0, 255, 1)}, ${whole(0, 255)}, ${whole(0, 255)}, ${number(0, 1, 3)})`;
    if (kind === 4) return `hsl(${number(-400, 800, whole(0, 2))}, ${share()}, ${share()})`;
    if (kind === 5) return `hsla(${whole(0, 360)}, ${share()}, ${share()}, ${number(0, 1, 2)})`;
    if (kind === 6) return `hwb(${hue()} ${share()} ${share()}${end()}`;
    if (kind === 7) return `lab(${number(0, 100, 1)}${next() < 0.5 ? "%" : ""} ${number(-125, 125, 1)} ${number(-125, 125, 1)}${end()}`;
    if (kind === 8) return `lch(${number(0, 100, 1)}${next() < 0.5 ? "%" : ""} ${number(0, 150, 1)} ${hue()}${end()}`;
    if (kind === 9) return `oklab(${number(0, 1, 3)} ${number(-0.4, 0.4, 3)} ${number(-0.4, 0.4, 3)}${end()}`;
    return `oklch(${next() < 0.5 ? number(0, 1, 3) : share()} ${number(0, 0.4, 3)} ${hue()}${end()}`;
  };
  const curves: Curve[] = [["linear"], ["ease"], ["in", ["cubic"]], ["inOut", ["back", 3]], ["out", ["elastic", 2]], ["bounce"]];
  const cases = Array.from({ length: count }, (): Case => {
    const inputRange = [whole(-20, 20)];
    for (let i = whole(1, 3); i > 0; i--) inputRange.push(inputRange.at(-1)! + whole(1, 40));
    const inputs = Array.from({ length: 8 }, () => (next() < 0.5 ? whole(-25, 100) : Number(number(-25, 100, 2))));
    const curve = () => curves[whole(0, curves.length - 1)]!;
    const easing = next() < 0.5 ? {} : { easing: next() < 0.6 ? curve() : inputRange.slice(1).map(curve) };
    return { call: "interpolateColors", inputRange, outputRange: inputRange.map(color), inputs, ...easing, ...(next() < 0.15 ? { options: { posterize: whole(1, 9) } } : {}) };
  });
  return { cases, trees: [] };
}

export const colors2 = drawColors(20270502, 400);

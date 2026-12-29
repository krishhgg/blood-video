// Written by hand to learn how the API behaves. See heldout.ts for the cases that were kept out of sight.
import type { Case, Curve, Tree, Value } from "./evaluate.ts";

const grid = (from: number, to: number, step: number) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => Number((from + i * step).toFixed(6)));
const odd = ["#NaN", "#Infinity", "#-Infinity", "#-0", "#undefined"];
const unit = [-1.5, -0.25, ...grid(0, 1, 0.05), 1.25, 2.5];
const frames = [-40, -7, -1, -0.5, 0, 0.5, ...grid(1, 32, 1), 40.25, 61, 100, 1000, "#Infinity", "#NaN"];

const curves: Curve[] = [
  ["elastic"], ["back"],
  ["poly", 0], ["poly", 0.5], ["poly", 3], ["poly", -1], ["poly", "#NaN"], ["elastic", -1], ["elastic", 0.5], ["elastic", 2.5], ["back", 0], ["back", -2],
  ["bezier", 0.42, 0, 1, 1], ["bezier", 0.42, 0, 0.58, 1], ["bezier", 0, 1.5, 1, -0.5], ["bezier", 0.5, 0, 0.5, 1], ["bezier", 1, 1, 0, 0], ["bezier", 0, 0, 0, 1], ["bezier", 1, 0, 1, 1],
  ["bezier", -0.1, 0, 1, 1], ["bezier", 0, 0, 1.1, 1], ["bezier", "#NaN", 0, 1, 1], ["bezier", 0.2, "#Infinity", 1, 1],
  ["spring"], ["spring", {}], ["spring", { damping: 200 }], ["spring", { damping: 5, mass: 2, stiffness: 60 }], ["spring", { overshootClamping: true }],
  ["spring", { damping: 200, durationRestThreshold: 0.03 }], ["spring", { durationRestThreshold: 0.2 }],
  ["out", ["spring", { damping: 12 }]], ["inOut", ["back", 2]], ["in", ["out", ["inOut", ["cubic"]]]], ["out", ["bezier", 0.3, 0, 0.1, 1]],
];

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" };
const wrap = { extrapolateLeft: "wrap", extrapolateRight: "wrap" };
const identity = { extrapolateLeft: "identity", extrapolateRight: "identity" };
const wide = grid(-30, 60, 2.5);
const interpolations: Omit<Extract<Case, { call: "interpolate" }>, "call">[] = [
  { inputRange: [0, 20], outputRange: [0, 1], options: { ...identity, posterize: 7 }, inputs: wide },
  { inputRange: [0, 20], outputRange: [0, 1], options: { ...wrap, posterize: 7 }, inputs: wide },
  { inputRange: [5, 9, 20], outputRange: [1, -3, 7], options: wrap, inputs: grid(-20, 45, 1) },
  { inputRange: [5, 9, 20], outputRange: [1, -3, 7], options: wrap, easing: ["out", ["back"]], inputs: wide },
  { inputRange: [0, 20], outputRange: [10, 30], options: clamp, easing: ["back"], inputs: wide },
  { inputRange: [0, 20], outputRange: [10, 30], easing: ["bounce"], inputs: wide },
  { inputRange: [0, 20], outputRange: [10, 30], easing: ["step1"], inputs: wide },
  { inputRange: [0, 10, 20], outputRange: [10, 30, 5], easing: ["step0"], inputs: wide },
  { inputRange: [0, 10, 20], outputRange: [0.5, 2, 1], options: { ...wrap, output: "perceptual-scale" }, inputs: wide },
  { inputRange: [0, 10, 20], outputRange: [0, 2, 1], easing: [["linear"], ["quad"]], inputs: wide },
  { inputRange: [0, 10, 20], outputRange: [0, 2, 1], easing: [["linear"]], inputs: [5] },
  { inputRange: [7], outputRange: [2], easing: [["linear"]], inputs: [5] },
  { inputRange: [7], outputRange: [2], options: identity, inputs: [5, 7, 9, "#NaN"] },
  { inputRange: [0, 20], outputRange: [0, 1], options: { extrapolateLeft: "bogus" }, inputs: [-5, 5, 25] },
  { inputRange: [0, 20], outputRange: [0, 1], options: { extrapolateRight: "bogus" }, inputs: [-5, 5, 25] },
  { inputRange: [0, 20], outputRange: [0, 1], options: { output: "bogus" }, inputs: [5] },
  { inputRange: [0, 20], outputRange: [0, 1], options: { posterize: "#Infinity" }, inputs: [5] },
  { inputRange: [0, 20], outputRange: [0, 1], options: { posterize: -3 }, inputs: [5] },
  { inputRange: [0, 20], outputRange: [0, 1], options: wrap, inputs: [...odd, "5"] },
  { inputRange: [0, 20], outputRange: [0, 1], options: identity, inputs: odd },
  { inputRange: [0, 20], outputRange: [0, 1], easing: ["quad"], inputs: odd },
  ...[123, "quad", {}, true, null, [null], ["#undefined"], [123], [[]]].map((easing) => ({ inputRange: [0, 20], outputRange: [0, 1], options: { easing }, inputs: [5] })),
  { inputRange: ["#NaN", 20], outputRange: [0, 1], inputs: [5] },
  { inputRange: ["#-Infinity", 20], outputRange: [0, 1], inputs: [5] },
  { inputRange: [0, 20], outputRange: ["#NaN", 1], inputs: [5] },
];

type SpringCase = { options: Record<string, unknown>; vary: string; inputs: Value[] };
// Left out because the installed copy does not return in time: measureSpring() with a stiffness of 0, spring() with a
// durationInFrames and a durationRestThreshold of 0, and spring() with a delay of -Infinity.
const springs: SpringCase[] = [
  { options: { fps: 30 }, vary: "frame", inputs: [...odd, "5"] },
  { options: { fps: 30, delay: 10, reverse: true }, vary: "frame", inputs: frames },
  { options: { fps: 30, reverse: true, config: { damping: 200 } }, vary: "frame", inputs: frames },
  { options: { fps: 30, reverse: true, config: { damping: 5, overshootClamping: true }, from: 3, to: -2 }, vary: "frame", inputs: frames },
  { options: { fps: 30, delay: -10 }, vary: "frame", inputs: frames },
  { options: { fps: 30, delay: 5, durationInFrames: 12.5 }, vary: "frame", inputs: frames },
  { options: { fps: 30, durationInFrames: 12.5, reverse: true }, vary: "frame", inputs: frames },
  { options: { fps: 30, durationInFrames: 10, durationRestThreshold: 0.5 }, vary: "frame", inputs: frames },
  { options: { fps: 30, frame: 4 }, vary: "durationInFrames", inputs: [0, -5, 0.5, 1, 2, 500, "#Infinity", "#NaN", "#undefined"] },
  { options: { fps: 30, frame: 4, reverse: true }, vary: "durationInFrames", inputs: [0.5, 1, 2, 500, "#undefined"] },
  { options: { fps: 30, frame: 4, durationInFrames: 20 }, vary: "durationRestThreshold", inputs: [1, 1.5, 0.999, 0.0001, 1e-9, -1, "#NaN", "#Infinity", "#undefined"] },
  { options: { fps: 30, frame: 4 }, vary: "config.mass", inputs: [0, -1, 0.0001, 0.3, 2, 100, "#NaN", "#undefined"] },
  { options: { fps: 30, frame: 4 }, vary: "config.stiffness", inputs: [0, -1, 0.0001, 5, 1000, "#NaN", "#undefined"] },
  { options: { fps: 30, frame: 4 }, vary: "config.damping", inputs: [0.0001, 1, 19.999, 20, 20.001, 1000, "#NaN", "#undefined"] },
  { options: { frame: 4 }, vary: "fps", inputs: [-30, 1, 23.976, 120, "#NaN", "#Infinity", "#undefined"] },
  { options: { fps: 30, frame: 4 }, vary: "delay", inputs: ["#NaN", "#Infinity", "#undefined"] },
  { options: { fps: 30, frame: 4, reverse: true }, vary: "delay", inputs: ["#Infinity"] },
  { options: { fps: 30, frame: 4, reverse: true, durationInFrames: 10 }, vary: "delay", inputs: ["#Infinity"] },
  { options: { fps: 30, frame: 4, to: 5 }, vary: "from", inputs: ["#NaN", "#undefined", -2, 1e9] },
];
const measures: SpringCase[] = [
  { options: { fps: 30 }, vary: "threshold", inputs: [0, 1, 1.5, 0.999, 0.5, 0.3, 0.1, 0.0001, 1e-9, -1, "#NaN", "#Infinity", "#undefined"] },
  { options: { fps: 30 }, vary: "config.damping", inputs: [0, 0.5, 1, 7, 13, 14, 19.9, 21, 500, "#undefined"] },
  { options: { fps: 30 }, vary: "config.mass", inputs: [0.01, 0.2, 7, 40] },
  { options: { fps: 30 }, vary: "config.stiffness", inputs: [1, 7, 40, 5000] },
  { options: {}, vary: "fps", inputs: [1, 10, 23.976, 59.94, 120, 0, "#NaN", "#Infinity"] },
];

const files: Case = {
  call: "staticFile",
  inputs: ["a.png", "/a.png", "nested/a b.txt", "logo (1)'s*!.svg", "ü/日本.png", "my-image#portrait.png", "a%20b.png", "what?.png", "a&b=c+d,e;f@g$.png", "a//b.png", "./a.png", "../a.png", "a/../b.png", "", "/", "http://example.com/a.png", "https://example.com/a.png", "//example.com/a.png", "data:text/plain,hi", "blob:abc", "public/a.png", "/public/a.png", "C:\\a.png", "a\\b.png", "/Users/a.png", "/home/a.png", 5, null, "#undefined"],
};

const paths: Case = {
  call: "staticFile",
  inputs: [
    ...["public", "var", "etc", "tmp", "opt", "root", "usr", "home", "Users", "private", "mnt", "srv", "bin", "dev", "Library", "Volumes", "images", "VAR", "users"].flatMap((name) => [`/${name}`, `/${name}/a.png`, `/${name}x/a.png`]),
    "public", "var/a.png", "//public/a.png", "//var/a.png", "/public/", "D:/a.png", "d:a.png", "ab:/a.png", "\\\\server\\a.png", "/images/var/a.png",
  ],
};

export const cases: Case[] = [
  ...curves.map((curve): Case => ({ call: "easing", curve, inputs: [...unit, ...odd] })),
  ...interpolations.map((item): Case => ({ call: "interpolate", ...item })),
  ...springs.map((item): Case => ({ call: "spring", ...item })),
  ...measures.map((item): Case => ({ call: "measureSpring", ...item })),
  files,
  paths,
];

const probe = (id = "p"): Tree => ["Probe", { id }];
const spread = { backgroundColor: "red" };
export const trees: Tree[] = [
  ["Sequence", null, probe()],
  ["Sequence", { from: 5, durationInFrames: 10, name: "n", className: "c", style: { color: "red", top: 3, display: "block" } }, probe()],
  ["Sequence", { layout: "none", from: 5, durationInFrames: 10 }, probe()],
  ["Sequence", { layout: "none", style: spread }, probe()],
  ["Sequence", { layout: "none", className: "x" }, probe()],
  ["Sequence", { layout: "bogus" }, probe()],
  ["Sequence", { width: 30, height: 20 }, probe()],
  ["Sequence", { width: 30, height: 20, layout: "none" }, probe()],
  ["Sequence", { width: 30, style: { width: 10, height: 11 } }, ["Sequence", { from: 2 }, probe()]],
  ["Sequence", { hidden: true }, probe()],
  ["Sequence", { className: "w-5 top-5 flex-row block" }, probe()],
  ["Sequence", { from: 5, premountFor: 3, postmountFor: 4, durationInFrames: 6 }, probe()],
  ["Sequence", { from: 5, premountFor: 3, styleWhilePremounted: { color: "red" } }, probe()],
  ["Sequence", { durationInFrames: 0 }, probe()], ["Sequence", { durationInFrames: -1 }, probe()], ["Sequence", { durationInFrames: "#NaN" }, probe()], ["Sequence", { durationInFrames: "5" }, probe()], ["Sequence", { durationInFrames: "#Infinity" }, probe()],
  ["Sequence", { from: "#Infinity" }, probe()], ["Sequence", { from: "#-Infinity" }, probe()], ["Sequence", { from: "#NaN" }, probe()], ["Sequence", { from: "5" }, probe()], ["Sequence", { from: null }, probe()], ["Sequence", { durationInFrames: null }, probe()],
  ["Sequence", { trimBefore: 5, from: 3 }, probe()], ["Sequence", { trimBefore: -5 }, probe()], ["Sequence", { trimBefore: 2.5, durationInFrames: 5.5 }, probe()],
  ["Sequence", { from: 4, trimBefore: 6 }, ["Sequence", { from: 8, durationInFrames: 5 }, probe()]],
  ["Sequence", { from: -4 }, ["Sequence", { from: 8, durationInFrames: 5 }, probe()]],
  ["Sequence", { freeze: 7, from: 5, durationInFrames: 9 }, ["Sequence", { from: 3, durationInFrames: 5 }, probe()]],
  ["Sequence", { freeze: 7 }, ["Sequence", { from: 10 }, probe()]],
  ["Sequence", { freeze: null }, probe()], ["Sequence", { freeze: 3, trimBefore: 4, from: 2 }, probe()],
  ["Sequence", { durationInFrames: 12 }, ["Sequence", { from: 5 }, probe()], ["Sequence", { durationInFrames: "#Infinity" }, probe("q")]],
  ["Sequence", { "data-x": "1", id: "sid" }, probe()],
  ["AbsoluteFill", null, probe()],
  ["AbsoluteFill", { style: { top: 5, backgroundColor: "red", display: "block" }, className: "a", id: "i", "data-x": 1 }, probe()],
  ["AbsoluteFill", { from: 5, durationInFrames: 10, name: "n" }, probe()],
  ["AbsoluteFill", { from: 5, trimBefore: 3, style: spread }, probe()],
  ["AbsoluteFill", { hidden: true }, probe()], ["AbsoluteFill", { freeze: 4 }, probe()], ["AbsoluteFill", { name: "only-name" }, probe()],
  ["Img", { src: "IMAGE" }],
  ["Img", { src: "IMAGE", width: 5, height: 6, alt: "a", className: "c", style: { width: 7, opacity: 0.5 } }],
  ["Img", { src: "IMAGE", from: 5, durationInFrames: 6 }],
  ["Img", { src: "IMAGE", crossOrigin: "anonymous", maxRetries: 1, pauseWhenLoading: true, delayRenderRetries: 1, delayRenderTimeoutInMilliseconds: 5000, effects: [] }],
  ["div", { style: { color: "red !important", width: 5 } }],
  ["div", { style: { background: "red", backgroundColor: "blue" } }],
  ["div", { style: { color: "red;", width: "5", height: "red", top: " 5px ", left: "" } }],
  ["Img", {}],
  ["Context"], ["Config"], ["Handles"],
  // A frozen Sequence, and what stops the frame that it is frozen at.
  ...([
    [{ from: -10, freeze: 2 }], [{ from: -10, freeze: 12 }], [{ from: 5, durationInFrames: 10, freeze: 50 }], [{ freeze: 5.5 }], [{ freeze: -5 }], [{ from: 10, freeze: -5 }],
    [{ trimBefore: 5, freeze: 2 }], [{ trimBefore: 5, freeze: 8 }], [{ from: 4.8, freeze: 7 }],
    [{ from: -3 }, { from: -10, freeze: 2 }], [{ from: -3, trimBefore: 4 }, { from: -10, freeze: 2 }], [{ from: 10 }, { from: -3 }, { from: -10, freeze: 2 }],
    [{ from: 5, durationInFrames: 10 }, { from: 2, durationInFrames: 20, freeze: 30 }, { from: 1 }], [{ from: 5 }, { from: 2, freeze: 3 }, { from: -8, freeze: 1 }],
    [{ freeze: 3 }, { from: -10, freeze: 2 }], [{ freeze: 20 }, { from: 4, freeze: 2 }, { from: 1 }], [{ from: 6, freeze: 2 }, { from: -4, freeze: 1 }], [{ from: 6, freeze: 2 }, { from: 1, freeze: 9 }],
  ] satisfies Record<string, number>[][]).map((chain) => chain.reduceRight<Tree>((inner, timing, depth) => ["Sequence", timing, ["Probe", { id: `depth ${depth}` }], inner], "end" as unknown as Tree)),
  // How far a begin or an end may be from a frame and still count as being on it.
  ...[6, 9, 12, 13, 14].flatMap((digits) => [1, 3].flatMap((size): Tree[] => {
    const little = Number(`${size}e-${digits}`);
    return [["Sequence", { durationInFrames: 10 + little }, probe()], ["Sequence", { from: 10 + little }, probe()], ["Sequence", { durationInFrames: 10 - little }, probe()], ["Sequence", { from: 10 - little }, probe()]];
  })),
];

/** Classes that might switch off an inline style of AbsoluteFill. */
export const classes: string[] = [
  "absolute relative fixed sticky static inset-0 inset-5 inset-x-0 inset-y-2 top-0 top-5 -top-2 top-1/2 top-auto top-[3px] left-3 right-3 bottom-3 start-0 end-0",
  "w-full w-1/2 w-5 w-px w-[3px] w-auto w-screen h-full h-5 h-[3px] h-auto h-screen size-5 size-full min-w-0 min-h-0 max-w-full max-h-full",
  "block inline-block inline flex inline-flex grid inline-grid table contents flow-root list-item hidden",
  "flex-row flex-row-reverse flex-col flex-col-reverse flex-1 flex-auto flex-initial flex-none flex-wrap",
  "p-5 m-5 text-red-500 bg-red-500 items-center justify-center gap-4 rounded opacity-50 overflow-hidden",
  "w-foo h-stack top-bar left-panel right-side bottom-line inset-shadow-sm -left-3 -inset-5 blockquote flex-column block! max-md:w-5 [&>p]:w-5 group-hover/a:w-5 [top:5px] w h w- left md:!w-5 !md:w-5",
  "md:flex-row md:w-5 hover:block !block !flex-row !top-5 dark:hidden sm:absolute myflex-row flex-rowx title",
].join(" ").split(" ");

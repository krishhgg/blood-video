// Records how Chromium fills SVG paths and draws lines along them.
//
//   node pkg/draw/testdata/capture_paths.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes paths.png with one case in
// each cell of 64 by 64 px, and paths.tsv with a name and what is drawn, in the words of capture_clips.mjs. A path is
// `path rule color`, and then its segments: M, L, Q, C and Z as in SVG, and W for a conic with its weight at the end.
// strokes.png and strokes.tsv are the same for lines: `stroke color width cap join limit`, and then the segments.
// thin.png and thin.tsv have lines that are at most 1 px wide on the surface, which follow other rules.
// All colours are grey, and the page is white.
//
// With MORE=n it writes n other random curves for each file instead, and none of the cases by hand. SEED gives others
// again. With STRETCH=s the thin ones are also turned, and stretched so that their width differs by up to s/255 px.
//
// The stored files are from Linux x86-64.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const OUT = process.env.OUT ?? "pkg/draw/testdata";
const [SIZE, COLUMNS] = [64, 20];

let seed = Number(process.env.SEED ?? 2027);
const random = (from = 0, to = 1) => from + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (to - from);
const short = (v) => +v.toFixed(3);
const some = (n, from = 4, to = 60) => Array.from({ length: n }, () => short(random(from, to)));

// Paths are lists of segments. An arc has its centre, radius and two angles in degrees, and becomes conics of at most 120.
const letters = (text) => [...text.matchAll(/([MLQCZ])([^MLQCZ]*)/g)].map(([, k, v]) => [k, ...(v.trim() ? v.trim().split(/[ ,]+/).map(Number) : [])]);
const spot = (x, y, r, deg) => [x + r * Math.cos((deg * Math.PI) / 180), y + r * Math.sin((deg * Math.PI) / 180)];
const conics = ([, x, y, r, from, to]) => {
  const n = Math.ceil((to - from) / 120 - 1e-9), step = (to - from) / n, w = Math.cos((step * Math.PI) / 360);
  return Array.from({ length: n }, (_, i) => `W${[...spot(x, y, r / w, from + (i + 0.5) * step), ...spot(x, y, r, from + (i + 1) * step), w].join(",")}`);
};
const words = (segments) => segments.flatMap((s) => (s[0] === "A" ? conics(s) : [s[0] + s.slice(1).join(",")])).join(" ");
const path = (d, rule = "nonzero", color = "0,0,0,1") => {
  const segments = typeof d === "string" ? letters(d) : d;
  shapes.set(words(segments), segments);
  return `path ${rule} ${color} ${words(segments)}`;
};
// What the page has to draw for the words of a path.
const shapes = new Map();
const svg = (text) => shapes.get(text).map(([k, ...v]) => (k === "A" ? `A${v[2]} ${v[2]} 0 ${v[4] - v[3] > 180 ? 1 : 0} 1 ${spot(v[0], v[1], v[2], v[4]).join(" ")}` : k + v.join(" "))).join("");

const line = (d, width, { cap = "butt", join = "miter", limit = 4, color = "0,0,0,1" } = {}) => `stroke ${color} ${width} ${cap} ${join} ${limit} ${path(d).split(" ").slice(3).join(" ")}`;

let cases = [];
const add = (name, ...parts) => {
  const open = parts.reduce((n, part) => n + (part === "end" ? -1 : /^(clip|move|group)/.test(part) ? 1 : 0), 0);
  cases.push([name, [...parts, ...Array(open).fill("end")].join(";")]);
};
const cubic = (v) => `M${v.slice(0, 2)}C${v.slice(2)}Z`;
const quad = (v) => `M${v.slice(0, 2)}Q${v.slice(2)}Z`;

if (process.env.MORE) {
  for (let i = 0; i < Number(process.env.MORE); i++) add(`more, ${i}`, path(cubic(some(8))));
} else {
  for (let i = 0; i < 60; i++) add(`curve, cubic ${i}`, path(cubic(some(8))));
  for (let i = 0; i < 20; i++) add(`curve, quadratic ${i}`, path(i % 2 ? `M${some(2)}Q${some(4)}L${some(2)}Z` : quad(some(6))));
  // Out to the side, from hardly to far.
  for (const by of [1, 3, 5, 8, 11, 14, 18, 24]) add(`curve, steep ${by}`, path(`M4 6L22 6C${22 + by} 23.3 ${22 + by} 40.7 22 58L4 58L7 30Z`));
  // The angles around the limit between one and two arcs, and between two and three.
  for (const angle of [30, 90, 119, 121, 179, 181, 239, 241, 300]) add(`arc, ${angle} degrees`, path([["M", ...spot(32, 32, 26.4, 25)], ["A", 32, 32, 26.4, 25, 25 + angle], ["Z"]]));
  for (const r of [1, 3, 4.1, 4.2, 10, 16.4, 16.6, 28]) add(`arc, circle of ${r}`, path([["M", 32.3 + r, 31.7], ["A", 32.3, 31.7, r, 0, 90], ["A", 32.3, 31.7, r, 90, 180], ["A", 32.3, 31.7, r, 180, 270], ["A", 32.3, 31.7, r, 270, 360], ["Z"]]));

  const star = "M32 4L50 57L4 24L60 24L14 57Z";
  const rings = "M6 6L58 6L58 58L6 58ZM16.4 16.3L16.4 48.2L48.1 48.2L48.1 16.3Z";
  const same = "M6 6L58 6L58 58L6 58ZM16.4 16.3L48.1 16.3L48.1 48.2L16.4 48.2Z";
  for (const rule of ["nonzero", "evenodd"]) for (const [name, d] of Object.entries({ star, "a hole": rings, "two boxes the same way": same, "two turns": "M10 10L54 12L50 52L12 50L10 10L54 12L50 52L12 50Z", "a knot": "M8 8C70 60 -6 60 56 8L50 58L12 56Z" })) add(`rule, ${name}, ${rule}`, path(d, rule));
  add("open, a corner", path("M6 6L58 20L20 58"));
  add("open, two parts", path("M6 6L40 9L9 40M58 58L30 50L55 30"));
  add("open, a point after a close", path("M6 6L58 20L20 58ZM40 40Z"));
  add("flat, a line", path("M6 6L58 20"));
  add("flat, back and forth", path("M6 6L58 20L6 6Z"));
  for (let i = 0; i < 10; i++) add(`lines, crossing ${i}`, path(`M${some(2)}${Array.from({ length: 4 + i * 2 }, () => `L${some(2)}`).join("")}Z`, i % 2 ? "evenodd" : "nonzero"));

  // One box alone. A small one keeps its heights, all others go to quarters of a pixel.
  const box = ([x, y, w, h]) => `M${x} ${y}L${short(x + w)} ${y}L${short(x + w)} ${short(y + h)}L${x} ${short(y + h)}Z`;
  const B = [9.3, 7.4, 20.45, 21.7];
  const [l, t, r, b] = [B[0], B[1], short(B[0] + B[2]), short(B[1] + B[3])];
  const forms = {
    "as a box": box(B),
    "the other way": `M${l} ${t}L${l} ${b}L${r} ${b}L${r} ${t}Z`, "from another corner": `M${r} ${b}L${l} ${b}L${l} ${t}L${r} ${t}Z`, "open": `M${l} ${t}L${r} ${t}L${r} ${b}L${l} ${b}`, "back to the start": `M${l} ${t}L${r} ${t}L${r} ${b}L${l} ${b}L${l} ${t}Z`,
    "a point in a side": `M${l} ${t}L20 ${t}L${r} ${t}L${r} ${b}L${l} ${b}Z`, "from the middle of a side": `M20 ${t}L${r} ${t}L${r} ${b}L${l} ${b}L${l} ${t}Z`,
    "a second part far away": `${box(B)}M60 60Z`, "two boxes": `${box(B)}M50 50L55 50L55 55L50 55Z`, "back in a side": `M${l} ${t}L${r} ${t}L20 ${t}L${r} ${t}L${r} ${b}L${l} ${b}Z`, "a corner off by 0.001": `M${l} ${t}L${r} ${short(t + 0.001)}L${r} ${b}L${l} ${b}Z`, "a side as a curve": `M${l} ${t}Q20 ${t} ${r} ${t}L${r} ${b}L${l} ${b}Z`,
  };
  for (const [name, d] of Object.entries(forms)) add(`box, ${name}`, path(d));
  add("box, evenodd", path(box(B), "evenodd"));
  // The box of whole pixels around it: 3 to 32 wide, and at most 1,024 with the width in steps of 4.
  for (const [w, h] of [[2, 20], [3, 20], [32, 32], [32, 33], [33, 20], [29, 32], [28, 36], [28, 37], [5, 60], [25, 36], [25, 37]]) add(`box, ${w} by ${h} pixels`, path(box([1.3, 1.4, short(w - 0.6), short(h - 0.7)])));
  for (let i = 0; i < 40; i++) add(`box, by chance ${i}`, path(box([...some(2, 1, 12), short(0.3 + random() ** 2 * 48), short(0.3 + random() * 48)])));
  for (const v of [6, 7, 8, 9, 246, 247, 248, 249]) add(`box, a side of ${v} steps`, path(box([10 + 1 - v / 255 - 0.001, 10, 12, 12])));
  // The rule holds on the surface.
  for (const [name, m] of Object.entries({ "scaled": "0.5 0 0 0.5 3 2", "larger": "2 0 0 1.5 -8 -5", "a quarter turn": "0 1 -1 0 60 0", "mirrored": "-1 0 0 1 60 0.2", "turned": "0.96 0.28 -0.28 0.96 6 -2" })) add(`box, ${name}`, `move ${m}`, path(box(B)));
  add("box, cut by the page", path(box([-8.3, -5.4, 22.5, 20.6])));
  add("box, larger than the page", path(box([-8.3, 10.4, 90, 20.6])));

  // Transforms, on shapes with curves.
  const leaf = "M8 30C10 4 50 2 56 34Q40 60 24 44Z";
  for (const [name, m] of Object.entries({ "none": "1 0 0 1 0 0", "moved": "1 0 0 1 0.3 0.4", "larger": "3 0 0 3 -60 -50", "smaller": "0.2 0 0 0.2 10 10", "stretched": "1.4 0 0 0.5 -10 10", "mirrored": "-1 0 0 1 64 0", "turned": "0.8 0.6 -0.6 0.8 22 -14", "skewed": "1 0.2 0.5 0.8 -18 0", "flat": "1 0 0 0 0 20" })) add(`transform, ${name}`, `move ${m}`, path(leaf));

  // Out of a clip, and out of the page.
  for (let i = 0; i < 30; i++) {
    const v = some(8, -10, 74), d = i % 2 ? cubic(v) : quad(v.slice(0, 6));
    if (i < 10) add(`cut, by the page ${i}`, path(d));
    else add(`cut, by a clip ${i}`, `clip ${[8 + Math.floor(random(0, 12)), 8 + Math.floor(random(0, 12)), 20 + Math.floor(random(0, 20)), 20 + Math.floor(random(0, 20))].join(" ")} 0`, path(d));
  }
  add("cut, by a round clip", "clip 8 8 48 48 20", path(star));
  add("cut, far away", path("M-4000 -3000C9000 -2000 -9000 5000 6000 4000Z"));
  add("cut, far away, with a hole", path("M-4000 -3000L5000 -3000L5000 4000L-4000 4000ZM10 10Q60 20 40 60Z", "evenodd"));

  // Colours and groups.
  const grey = "90,90,90,0.55";
  add("color, translucent and crossing itself", path(star, "nonzero", grey));
  add("color, clear", path(star, "nonzero", "0,0,0,0"));
  for (const o of [0, 0.0019, 0.35, 0.8, 1]) add(`group, one path at ${o}`, `group ${o}`, path(leaf, "nonzero", grey));
  add("group, two paths", "group 0.6", path(leaf, "nonzero", grey), path(star, "evenodd", "10,10,10,0.7"));
  add("group, a path and a box", "group 0.6", "fill 12 12 40 20 60,60,60,1 0", path(star, "nonzero", grey));
  add("group, a small box", "group 0.6", path(box(B), "nonzero", grey));

  // Which box a path has. Two clips end in the middle of a pixel, and are one if nothing between them uses the
  // first one. The path lies 0.05 px inside or outside of the place where it begins to count.
  const K = 32, px = (...v) => v.map((n) => Math.round(n * K)).join(" ");
  const half = `clip ${px(10, 10, 20.5, 40)} 0`, all = "fill -999 -999 9999 9999 0,0,0,1 0", end = 30.5;
  const scaled = (d) => letters(d).map(([k, ...v]) => [k, ...v.map((n) => Math.round(n * K * 1000) / 1000)]);
  const reach = {
    "a corner": (x) => scaled(`M55 20L${x} 25L55 30Z`), "a quadratic curve": (x) => scaled(`M${x + 8} 20Q${x - 8} 25 ${x + 8} 30Z`), "a cubic curve": (x) => scaled(`M${x + 9} 20C${x - 3} 20 ${x - 3} 30 ${x + 9} 30Z`),
    "an arc": (x) => [["M", ...spot((x + 6) * K, 25 * K, 6 * K, 100)], ["A", (x + 6) * K, 25 * K, 6 * K, 100, 260], ["Z"]],
    "a point alone": (x) => scaled(`M55 20L50 25L55 30ZM${x} 25Z`), "a first point": (x) => scaled(`M${x} 25ZM55 20L50 25L55 30Z`), "a level line": (x) => scaled(`M${x} 25L55 25Z`), "an upright line": (x) => scaled(`M${x} 20L${x} 30Z`),
  };
  for (const [name, form] of Object.entries(reach)) for (const by of [-0.05, 0.05]) for (const alpha of [1, 0]) add(`reach, ${name}, ${by < 0 ? "inside" : "outside"}, ${alpha ? "seen" : "clear"}`, `move ${1 / K} 0 0 ${1 / K} 0 0`, half, path(form(end + by), "nonzero", `255,255,255,${alpha}`), half, all);
  // Seen through a transform, a clip reaches to the next whole number there: 30.5 becomes 30.53. The transform also
  // moves. An element that is only scaled is a group, and there the box of the <svg> itself counts too.
  for (const [name, by] of [["inside", -0.05], ["outside", 0.1]]) add(`reach, a corner in a stretched space, ${name}`, `move ${1 / K} 0 0 ${1 / K} 0 0`, half, `move 3 0 0 1 ${K} 0`, path(scaled(`M20 20L${(end + by - 1) / 3} 25L20 30Z`), "nonzero", "255,255,255,1"), "end", half, all);
}

const fills = cases;
cases = [];
const WIDTHS = [1.33, 2, 4, 8];
const curve = (kind, v) => (kind === "quadratic" ? `M${v.slice(0, 2)}Q${v.slice(2, 6)}` : `M${v.slice(0, 2)}C${v.slice(2)}`);
const arc = () => {
  const r = random(4, 24), from = random(0, 360);
  return [["M", ...spot(32, 32, r, from)], ["A", 32, 32, r, from, from + random(20, 340)]];
};
if (process.env.MORE) {
  for (let i = 0; i < Number(process.env.MORE); i++) {
    const kind = ["quadratic", "cubic", "arc"][i % 3];
    add(`more ${kind}, ${i}`, line(kind === "arc" ? arc() : curve(kind, some(8, 8, 56)), WIDTHS[Math.floor(i / 3) % 4], { cap: ["butt", "round", "square"][Math.floor(i / 12) % 3] }));
  }
} else {
  for (const kind of ["quadratic", "cubic", "arc"]) for (let i = 0; i < 20; i++) add(`curve, ${kind} ${i}`, line(kind === "arc" ? arc() : curve(kind, some(8, 8, 56)), WIDTHS[i % 4], { cap: ["butt", "round", "square"][i % 3] }));
  for (const [name, d] of Object.entries({ "a tight bend": "M12 52Q32 -28 36 52", "a loop": "M12 52C72 4 -8 4 52 52", "a cusp": "M12 52C52 8 12 8 52 52", "an S": "M10 32C10 -8 54 72 54 32", "a control point on the start": "M10 40C10 40 30 0 54 40", "a control point on the end": "M10 40C30 0 54 40 54 40", "nearly straight": "M10 20Q32 32.1 54 44", "straight": "M10 20Q21 26 54 44" })) for (const w of [2, 9]) add(`curve, ${name}, ${w}`, line(d, w));
  for (const r of [2, 5, 12, 20, 27]) for (const w of [1.5, 4]) add(`curve, circle of ${r}, ${w}`, line([["M", 32.3 + r, 31.7], ...[0, 90, 180, 270].map((a) => ["A", 32.3, 31.7, r, a, a + 90]), ["Z"]], w));
  // A curve that goes back on its own line.
  for (const cap of ["butt", "round"]) for (const d of ["M10 20Q74 20 20 20", "M10 20C80 20 0 20 40 20", "M10 20Q10 20 40 44", "M10 14Q74 46 20 19", "M12 52C52 8 12 8 52 52", "M8 40C70 20 -6 20 56 41"]) add(`fold, ${d}, ${cap}`, line(d, 6, { cap }));

  for (const cap of ["butt", "round", "square"]) {
    for (const w of [1.5, 3, 7]) for (const [name, d] of Object.entries({ "a slope": "M12.3 18.7L50.2 41.4", "a level line": "M12.3 20.4L50.2 20.4", "an upright line": "M20.4 12.3L20.4 50.2", "short": "M30 30L30.4 30.2" })) add(`cap, ${cap}, ${w}, ${name}`, line(d, w, { cap }));
    for (const [name, d] of Object.entries({ "a move and a close": "M30.3 30.2Z", "a line to itself": "M30.3 30.2L30.3 30.2", "a curve to itself": "M30.3 30.2C30.3 30.2 30.3 30.2 30.3 30.2", "after a line": "M10 10L20 20M40.3 40.2Z", "on a line": "M10 20L55 42M31.3 30.2Z", "on a line the other way": "M55 42L10 20M31.3 30.2Z" })) add(`cap, dot, ${cap}, ${name}`, line(d, 9, { cap }));
  }
  for (const join of ["miter", "round", "bevel"]) {
    for (const w of [2, 5, 11]) for (const [name, d] of Object.entries({ "wide": "M10 45L32 18L54 44", "sharp": "M14 52L32 13L37 52", "back": "M13 32.2L45 32.2L26 32.2", "square": "M14.2 50.3L14.2 16.4L50.6 16.4", "closed": "M14 50L31 13L52 46Z", "to a curve": "M12 40L32 40Q50 40 50 18", "to the other side": "M12 20L30 40L12 48L40 56" })) add(`join, ${join}, ${w}, ${name}`, line(d, w, { join }));
  }
  // Two sides at a right angle have a miter of 1.41421 times the width.
  for (const limit of [1, 1.41, 1.42, 3, 10]) for (const [name, d] of Object.entries({ "square": "M14 50L14 16L50 16", "sharp": "M14 52L32 13L37 52" })) add(`join, limit ${limit}, ${name}`, line(d, 6, { limit }));
  add("join, hardly a turn", line("M8 30L32 30L56 30.3", 10));
  add("join, a box", line("M10.3 10.4L48.2 10.4L48.2 44.7L10.3 44.7Z", 3));

  const wave = "M10 40C20 0 40 60 54 20L40 54";
  for (const [name, m] of Object.entries({ "larger": "3 0 0 3 -60 -50", "smaller": "0.25 0 0 0.25 10 10", "stretched": "1.4 0 0 0.5 -10 10", "mirrored": "-1 0 0 1 64 0", "turned": "0.8 0.6 -0.6 0.8 22 -14", "skewed": "1 0.2 0.5 0.8 -18 0", "flat": "1 0 0 0 0 20" })) for (const join of ["miter", "round"]) add(`transform, ${name}, ${join}`, `move ${m}`, line(wave, 6, { join, cap: join === "round" ? "round" : "square" }));

  for (let i = 0; i < 20; i++) add(`cut, ${i}`, ...(i < 10 ? [] : [`clip ${8 + Math.floor(random(0, 12))} ${8 + Math.floor(random(0, 12))} ${20 + Math.floor(random(0, 20))} ${20 + Math.floor(random(0, 20))} 0`]), line(curve(i % 2 ? "quadratic" : "cubic", some(8, -10, 74)), WIDTHS[i % 4], { cap: ["butt", "round", "square"][i % 3] }));
  add("cut, far away", line("M-3000 10C-1000 90 1000 -90 3000 60", 12));

  const grey = "90,90,90,0.55";
  add("color, translucent and crossing itself", line("M10 50L50 10L50 50L10 10", 7, { color: grey }));
  add("group, one line", "group 0.6", line("M10 50L50 10L50 50L10 10", 7, { color: grey }));
  add("group, a line and a path", "group 0.6", path("M12 12L50 20L30 52Z", "nonzero", grey), line("M10 50L50 10L50 50", 7, { color: grey }));

  // Where a line begins to count for the clip around it, 0.05 px inside and outside of that.
  const K = 32, px = (...v) => v.map((n) => Math.round(n * K)).join(" ");
  const half = `clip ${px(10, 10, 20.5, 40)} 0`, all = "fill -999 -999 9999 9999 0,0,0,1 0", end = 30.5;
  const scaled = (d) => letters(d).map(([k, ...v]) => [k, ...v.map((n) => Math.round(n * K * 1000) / 1000)]);
  const upright = (x) => scaled(`M${x} 20L${x} 30`), corner = (x) => scaled(`M55 20L${x} 25L55 30`), closed = (x) => scaled(`M55 20L${x} 25L55 30Z`), two = (x) => scaled(`M${x} 20L${x} 24L${x} 30`);
  const forms = [["one line, miter", upright, 1, {}], ["one line, square", upright, Math.SQRT2, { cap: "square" }], ["one line, round", upright, 1, { cap: "round", join: "round" }], ["a corner, miter", corner, 4, {}], ["a corner, limit 2", corner, 2, { limit: 2 }], ["a corner, limit 1, square", corner, Math.SQRT2, { limit: 1, cap: "square" }], ["a corner, bevel", corner, 1, { join: "bevel" }], ["closed, bevel, square", closed, Math.SQRT2, { join: "bevel", cap: "square" }], ["two lines, miter", two, 4, {}]];
  for (const [name, form, f, style] of forms) for (const by of [-0.05, 0.05]) add(`reach, ${name}, ${by < 0 ? "inside" : "outside"}`, `move ${1 / K} 0 0 ${1 / K} 0 0`, half, line(form(end + by + f * 1.5), 3 * K, { ...style, color: "255,255,255,1" }), half, all);
  // Found with SEED=4002 MORE=400. It is the only one of 800 that we do not draw well enough.
  add("miss, a sharp bend", line("M28.315 20.368C20.571 51.543 33.41 19.586 47.535 27.443", 1.33, { cap: "round" }));
}

const lines = cases;
cases = [];
const THIN = [1, 0.75, 0.5];
if (process.env.MORE) {
  for (let i = 0; i < Number(process.env.MORE); i++) {
    const kind = ["quadratic", "cubic", "arc", "line"][i % 4], cap = ["butt", "round", "square"][Math.floor(i / 12) % 3];
    const d = kind === "arc" ? arc() : kind === "line" ? `M${some(2, 8, 56)}L${some(2, 8, 56)}` : curve(kind, some(8, 8, 56));
    const width = THIN[Math.floor(i / 4) % 3];
    if (!process.env.STRETCH) {
      add(`more ${kind}, ${i}`, line(d, width, { cap }));
      continue;
    }
    // Two turns with a stretch between them. In every second case it is as strong as it may be.
    const most = Number(process.env.STRETCH);
    const less = 1 - ((i % 2 ? most : random(0, most)) / 255 / width) * 0.999;
    const [first, second] = [random(0, 6.283), random(0, 6.283)];
    const turn = (angle) => [Math.cos(angle), Math.sin(angle), -Math.sin(angle), Math.cos(angle)];
    const times = (p, q) => [p[0] * q[0] + p[2] * q[1], p[1] * q[0] + p[3] * q[1], p[0] * q[2] + p[2] * q[3], p[1] * q[2] + p[3] * q[3]];
    const m = times(turn(first), times([1, 0, 0, less], turn(second)));
    const move = [...m, 32 - m[0] * 32 - m[2] * 32, 32 - m[1] * 32 - m[3] * 32].map((v) => +v.toFixed(6));
    add(`more ${kind}, ${i}`, `move ${move.join(" ")}`, line(d, width, { cap }));
  }
} else {
  for (let i = 0; i < 24; i++) add(`line, ${i}`, line(`M${some(2)}L${some(2)}`, THIN[i % 3], { cap: ["butt", "round", "square"][Math.floor(i / 3) % 3] }));
  for (const [name, d] of Object.entries({ "level": "M8 20L56 20", "level between rows": "M8 20.5L56 20.5", "almost level": "M8 20.2L56 22.1", "upright": "M20 8L20 56", "upright between columns": "M20.5 8L20.5 56", "almost upright": "M20.2 8L22.1 56", "at 45 degrees": "M10 12L52 54", "at 45 degrees up": "M10 52L52 10" })) add(`line, ${name}`, line(d, 1));
  for (const w of [0.9, 0.6, 0.3, 0.1, 0.01, 0.001]) add(`line, ${w} wide`, line("M9.3 12.2L54.1 40.6", w));
  for (const kind of ["quadratic", "cubic", "arc"]) for (let i = 0; i < 20; i++) add(`curve, ${kind} ${i}`, line(kind === "arc" ? arc() : curve(kind, some(8, 8, 56)), THIN[i % 3], { cap: ["butt", "round", "square"][Math.floor(i / 3) % 3] }));
  for (const [name, d] of Object.entries({ "a tight bend": "M12 52Q32 -28 36 52", "a loop": "M12 52C72 4 -8 4 52 52", "a cusp": "M12 52C52 8 12 8 52 52", "an S": "M10 32C10 -8 54 72 54 32", "nearly straight": "M10 20Q32 32.1 54 44", "back on itself": "M10 20Q74 20 20 20" })) add(`curve, ${name}`, line(d, 1));
  for (const r of [2, 5, 12, 20, 27]) add(`curve, circle of ${r}`, line([["M", 32.3 + r, 31.7], ...[0, 90, 180, 270].map((a) => ["A", 32.3, 31.7, r, a, a + 90]), ["Z"]], 1));

  for (const cap of ["butt", "round", "square"]) {
    for (const [name, d] of Object.entries({ "a slope": "M12.3 18.7L50.2 41.4", "a level line": "M12.3 20.4L50.2 20.4", "an upright line": "M20.4 12.3L20.4 50.2", "short": "M30 30L30.4 30.2", "a curve": "M12.3 18.7C30.1 60.2 40.4 10.3 50.2 41.4", "two parts": "M12.3 18.7L50.2 21.4M12.3 38.7L50.2 41.4", "closed": "M12.3 18.7L50.2 21.4L30.6 48.1Z" })) add(`cap, ${cap}, ${name}`, line(d, 1, { cap }));
    for (const [name, d] of Object.entries({ "a move and a close": "M30.3 30.2Z", "a line to itself": "M30.3 30.2L30.3 30.2", "after a line": "M10 10L20 20M40.3 40.2Z", "on a line": "M10 20L55 42M31.3 30.2Z" })) add(`cap, dot, ${cap}, ${name}`, line(d, 1, { cap }));
  }
  for (const join of ["miter", "round", "bevel"]) for (const [name, d] of Object.entries({ "wide": "M10 45L32 18L54 44", "sharp": "M14 52L32 13L37 52", "back": "M13 32.2L45 32.2L26 32.2", "square": "M14.2 50.3L14.2 16.4L50.6 16.4", "a box": "M10.3 10.4L48.2 10.4L48.2 44.7L10.3 44.7Z", "to a curve": "M12 40L32 40Q50 40 50 18" })) add(`join, ${join}, ${name}`, line(d, 1, { join }));
  for (let i = 0; i < 6; i++) add(`join, crossing ${i}`, line(`M${some(2)}${Array.from({ length: 3 + i }, () => `L${some(2)}`).join("")}`, THIN[i % 3]));

  const wave = "M10 40C20 0 40 60 54 20L40 54", grey = "90,90,90,0.55";
  // Under a transform that stretches more than this, a thin line is not drawn yet.
  for (const [name, m, w] of [["an icon", "0.6666667 0 0 0.6666667 10 10", 1.5], ["larger", "3 0 0 3 -60 -50", 0.8 / 3], ["smaller", "0.25 0 0 0.25 10 10", 3.2], ["stretched a little", "1 0 0 0.97 0 1", 0.8], ["mirrored", "-1 0 0 1 64 0", 0.8], ["turned", "0.8 0.6 -0.6 0.8 22 -14", 0.8], ["skewed a little", "1 0.01 0.02 1 -1 0", 0.8], ["flat", "1 0 0 0 0 20", 0.8]]) for (const cap of ["butt", "round"]) add(`transform, ${name}, ${cap}`, `move ${m}`, line(wave, +w.toFixed(5), { cap }));
  for (let i = 0; i < 20; i++) add(`cut, ${i}`, ...(i < 10 ? [] : [`clip ${8 + Math.floor(random(0, 12))} ${8 + Math.floor(random(0, 12))} ${20 + Math.floor(random(0, 20))} ${20 + Math.floor(random(0, 20))} 0`]), line(curve(i % 2 ? "quadratic" : "cubic", some(8, -10, 74)), THIN[i % 3], { cap: ["butt", "round", "square"][i % 3] }));
  add("cut, by a round clip", "clip 8 8 48 48 20", line("M4 4L60 60M4 60L60 4M4 32L60 32", 1));
  add("cut, far away", line("M-3000 10C-1000 90 1000 -90 3000 60", 1));
  add("cut, along the edge", line("M0 10L0 50M10 0L50 0M64 10L64 50M10 64L50 64", 1));

  for (const w of [1, 0.5]) add(`color, translucent and crossing itself, ${w}`, line("M10 50L50 10L50 50L10 10", w, { color: grey }));
  add("group, one line", "group 0.6", line("M10 50L50 10L50 50L10 10", 1, { color: grey }));
  add("group, a line and a path", "group 0.6", path("M12 12L50 20L30 52Z", "nonzero", grey), line("M10 50L50 10L50 50", 1, { color: grey }));

  // Where a thin line begins to count for the clip around it, as above.
  const K = 32, px = (...v) => v.map((n) => Math.round(n * K)).join(" ");
  const half = `clip ${px(10, 10, 20.5, 40)} 0`, all = "fill -999 -999 9999 9999 0,0,0,1 0", end = 30.5;
  const scaled = (d) => letters(d).map(([k, ...v]) => [k, ...v.map((n) => Math.round(n * K * 1000) / 1000)]);
  const upright = (x) => scaled(`M${x} 20L${x} 30`), corner = (x) => scaled(`M55 20L${x} 25L55 30`);
  for (const [name, form, f, style] of [["one line, miter", upright, 1, {}], ["one line, square", upright, Math.SQRT2, { cap: "square" }], ["a corner, miter", corner, 4, {}], ["a corner, bevel", corner, 1, { join: "bevel" }]]) for (const by of [-0.05, 0.05]) add(`reach, ${name}, ${by < 0 ? "inside" : "outside"}`, `move ${1 / K} 0 0 ${1 / K} 0 0`, half, line(form(end + by + f * 0.4), 0.8 * K, { ...style, color: "255,255,255,1" }), half, all);
}

const div = (x, y, w, h, css, inside = "") => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${css}">${inside}`;
const html = (drawing) => {
  const open = [];
  return drawing.split(";").map((part) => {
    const [kind, ...v] = part.split(" ");
    if (["group", "move", "clip"].includes(kind)) open.push(kind);
    switch (kind) {
      case "fill": return div(...v.slice(0, 4), `background:rgba(${v[4]})`, "</div>");
      case "path": return `<svg width="${SIZE}" height="${SIZE}"><path d="${svg(v.slice(2).join(" "))}" fill-rule="${v[0]}" style="fill:rgba(${v[1]})"/></svg>`;
      case "stroke": return `<svg width="${SIZE}" height="${SIZE}"><path d="${svg(v.slice(5).join(" "))}" fill="none" stroke-width="${v[1]}" stroke-linecap="${v[2]}" stroke-linejoin="${v[3]}" stroke-miterlimit="${v[4]}" style="stroke:rgba(${v[0]})"/></svg>`;
      case "group": return div(0, 0, 0, 0, `opacity:${v[0]}`);
      case "move": return div(0, 0, 0, 0, `transform-origin:0 0;transform:matrix(${v})`);
      // Inside, everything still counts from the corner of the page. So a clip is two boxes.
      case "clip": return div(...v.slice(0, 4), `overflow:hidden;border-radius:${v[4]}px`, div(-v[0], -v[1], 0, 0, ""));
      default: return open.pop() === "clip" ? "</div></div>" : "</div>";
    }
  }).join("");
};

const browser = await chromium.launch({ headless: true, args: FLAGS });
for (const [file, list] of [["paths", fills], ["strokes", lines], ["thin", cases]]) {
  const sheet = new PNG({ width: SIZE * COLUMNS, height: SIZE * Math.ceil(list.length / COLUMNS) });
  await Promise.all([0, 1, 2, 3].map(async (k) => {
    const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
    for (let i = k; i < list.length; i += 4) {
      await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}div,svg{position:absolute}svg{left:0;top:0;overflow:visible}</style>${html(list[i][1])}`);
      PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, SIZE, SIZE, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE);
    }
    await page.close();
  }));
  writeFileSync(`${OUT}/${file}.png`, PNG.sync.write(sheet, { colorType: 0 }));
  writeFileSync(`${OUT}/${file}.tsv`, list.map((c) => `${c.join("\t")}\n`).join(""));
  console.log(browser.version(), process.platform, process.arch, file, list.length, "cases");
}
await browser.close();

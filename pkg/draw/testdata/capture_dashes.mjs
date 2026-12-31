// Records how Chromium draws dashed lines along SVG paths.
//
//   node pkg/draw/testdata/capture_dashes.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes dashes.png with one case in each
// cell of 64 by 64 px, and dashes.tsv with a name and what is drawn: `dashed color width cap join dashes offset`, and
// then the segments of the path as in capture_paths.mjs.
//
// With MORE=n it writes n random ones instead, and with WHOLE=1 closed ones in one dash. SEED gives others again. The stored files are from Linux x86-64.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const OUT = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(OUT, { recursive: true });
const [SIZE, COLUMNS] = [64, 20];

let seed = Number(process.env.SEED ?? 2031);
const random = (from = 0, to = 1) => from + ((seed = (seed * 48271) % 2147483647) / 2147483647) * (to - from);
const some = (n, from = 8, to = 56) => Array.from({ length: n }, () => +random(from, to).toFixed(3));

const browser = await chromium.launch({ headless: true, args: FLAGS });
const first = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
const lengthOf = (d) => first.evaluate((d) => { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); return p.getTotalLength(); }, d);

const cases = [];
const add = (name, d, width, cap, dashes, offset, { join = "miter", segments = d } = {}) => cases.push({ name, d, width, cap, join, dashes, offset, segments });
// A circle that begins at the top, as rings that show progress do. Its two arcs are two conics each.
const circle = (r) => {
  const w = Math.SQRT1_2, p = (x, y) => `${32 + x * r},${32 + y * r}`;
  return [`M32 ${32 - r}A${r} ${r} 0 1 1 32 ${32 + r}A${r} ${r} 0 1 1 32 ${32 - r}Z`, `M${p(0, -1)} W${p(1, -1)},${p(1, 0)},${w} W${p(1, 1)},${p(0, 1)},${w} W${p(-1, 1)},${p(-1, 0)},${w} W${p(-1, -1)},${p(0, -1)},${w} Z`];
};
const shapes = { line: "M8 20L56 44", curve: "M8 48Q30 -10 56 40", wave: "M6 40C20 -20 40 90 58 20", corners: "M10 50L20 12L40 48L54 10", box: "M12.5 12.5L51.5 12.5L51.5 47.5L12.5 47.5Z" };

if (process.env.MORE) {
  for (let i = 0; i < Number(process.env.MORE); i++) {
    const kind = process.env.WHOLE ? ["closed", "circle", "box"][i % 3] : ["line", "quadratic", "cubic", "corners", "closed", "circle"][i % 6];
    const cap = ["butt", "round", "square"][Math.floor(i / 6) % 3], join = ["miter", "round", "bevel"][Math.floor(i / 18) % 3];
    const width = i % 5 === 0 ? 1 : +random(1.5, 6).toFixed(2);
    const dashes = process.env.WHOLE ? [500, 10] : Array.from({ length: i % 7 === 0 ? 4 : 2 }, () => +random(1, 25).toFixed(2));
    const offset = +random(0, process.env.WHOLE ? 200 : dashes.reduce((a, b) => a + b)).toFixed(2), [x, y] = some(2);
    const [d, segments] = kind === "circle" ? circle(+random(6, 26).toFixed(2)) : [{ line: `M${some(2)}L${some(2)}`, quadratic: `M${some(2)}Q${some(4)}`, cubic: `M${some(2)}C${some(6)}`, corners: `M${some(2)}L${some(2)}L${some(2)}`, closed: `M${some(2)}L${some(2)}L${some(2)}Z`, box: `M${x} ${y}L${64 - x} ${y}L${64 - x} ${64 - y}L${x} ${64 - y}Z` }[kind]];
    add(`more ${kind}, ${i}`, d, width, cap, dashes, offset, { join, segments });
  }
} else {
  // A line that draws itself: one dash as long as the path, and the offset goes down to 0.
  const ring = circle(24);
  for (const [name, d] of [...Object.entries(shapes), ["ring", ring[0]]]) {
    const length = await lengthOf(d), segments = name === "ring" ? ring[1] : d;
    for (const [width, cap] of [[4, "butt"], [4, "round"], [1, "round"]])
      for (const done of [0, 0.001, 0.1, 0.35, 0.8, 0.999, 1]) add(`draws, ${name}, ${width} px, ${cap}, ${done}`, d, width, cap, [length, length], done === 1 ? 0 : length * (1 - done), { segments });
  }
  const straight = "M10 32L54 32", caps = ["butt", "round", "square"];
  for (const cap of caps) for (const width of [5, 1]) {
    const own = (name, d, dashes, offset, more) => add(`${name}, ${width} px, ${cap}`, d, width, cap, dashes, offset, more);
    // Dashes without a length are dots along the axes, also on a slanted line.
    own("dots, straight", straight, [0, 11], 0);
    own("dots, slanted", "M10 14L50 44", [0, 10], 5);
    own("dots, at the offset", straight, [8, 12, 0, 12], 20);
    own("dots, at the end", straight, [8, 36, 0, 12], 0);
    own("ends, a gap ends there", straight, [22, 22], 22);
    own("ends, a gap without a length", straight, [11, 0], 0);
    own("ends, an offset of a gap", straight, [14, 0, 8, 20], 14);
    own("parts, two", "M8 16L40 16M8 46L58 46", [14, 14], 0);
    own("parts, a dot", "M32 32L32 32", [10, 10], 0);
    own("parts, a dot in a gap", "M32 32L32 32", [10, 10], 15);
    // Closed ones, 148 px around.
    own("closed, over the start", shapes.box, [40, 34], 20);
    own("closed, ends at the start", shapes.box, [40, 34], 34);
    own("closed, all in one dash", shapes.box, [160, 10], 5);
    own("closed, nearly in one dash", shapes.box, [147.9, 160], 0);
    // Closed ones in one dash. Only a box alone stays closed.
    own("whole, triangle", "M12.5 14.5L51.5 20.5L24.5 47.5Z", [500, 10], 5);
    own("whole, turned box", "M30 8L56 30L34 56L8 34Z", [500, 10], 5);
    own("whole, box and a line", `${shapes.box}M22.5 30.5L41.5 30.5`, [500, 10], 5);
    own("whole, box with more points", "M12.5 12.5L30.5 12.5L51.5 12.5L51.5 47.5L12.5 47.5L12.5 12.5Z", [500, 10], 5);
    own("corners, inside of a dash", shapes.corners, [45, 9], 0, { join: "round" });
  }
}

const words = (text) => text.replace(/([MLQCZW])\s*/g, " $1").trim().split(/ (?=[MLQCZW])/).map((s) => s[0] + s.slice(1).trim().split(/[ ,]+/).join(",")).join(" ");
const sheet = new PNG({ width: SIZE * COLUMNS, height: SIZE * Math.ceil(cases.length / COLUMNS) });
await first.close();
await Promise.all([0, 1, 2, 3].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  for (let i = k; i < cases.length; i += 4) {
    const c = cases[i];
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}svg{position:absolute;left:0;top:0;overflow:visible}</style><svg width="64" height="64"><path d="${c.d}" fill="none" stroke="#000" stroke-width="${c.width}" stroke-linecap="${c.cap}" stroke-linejoin="${c.join}" stroke-dasharray="${c.dashes.join(" ")}" stroke-dashoffset="${c.offset}"/></svg>`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, SIZE, SIZE, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE);
  }
}));
writeFileSync(`${OUT}/dashes.png`, PNG.sync.write(sheet, { colorType: 0 }));
writeFileSync(`${OUT}/dashes.tsv`, cases.map((c) => `${c.name}\tdashed 0,0,0,1 ${c.width} ${c.cap} ${c.join} ${c.dashes.join(",")} ${c.offset} ${words(c.segments)}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cases.length, "cases");
await browser.close();

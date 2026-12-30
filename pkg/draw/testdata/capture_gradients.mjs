// Records how Chromium paints SVG paths with gradients.
//
//   node pkg/draw/testdata/capture_gradients.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes gradients.png with one case in each
// cell of 64 by 64 px, and gradients.tsv with a name and what is drawn. That is a `path`, `stroke` or `dashed` as in the
// files of the other captures, with a gradient in place of its colour:
// `linear:x1,y1,x2,y2:spread:stops` or `radial:fx,fy,fr,cx,cy,r:matrix:spread:stops`, and a `/` between two stops.
//
// With MORE=n it writes n random ones instead. SEED gives others again. SOLID=1 paints them all black, which shows the
// differences that come from the shapes alone. The stored files are from Linux x86-64.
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
const r3 = (v) => +v.toFixed(3);
const some = (n, from = 8, to = 56) => Array.from({ length: n }, () => r3(random(from, to)));
const pick = (list) => list[Math.floor(random(0, list.length))];

const SAME = [1, 0, 0, 1, 0, 0];
/// Where a linear gradient begins and ends after `m`, so that its lines of one colour stay at a right angle to it.
const moved = ([x1, y1, x2, y2], [a, b, c, d, e, f]) => {
  const x = a * x1 + c * y1 + e, y = b * x1 + d * y1 + f, dx = x2 - x1, dy = y2 - y1, k = (dx * dx + dy * dy) * (a * d - b * c);
  const nx = (d * dx - b * dy) / k, ny = (a * dy - c * dx) / k, l = nx * nx + ny * ny;
  return [x, y, x + nx / l, y + ny / l];
};

const cases = [];
/// `stops` are `[offset, red, green, blue, alpha]`. `by` is the transform of the element.
const add = (name, shape, gradient, stops, { spread = "pad", inner = SAME, by = null, opacity = 1 } = {}) => cases.push({ name, shape, gradient, stops, spread, inner, by, opacity });

const K = Math.SQRT1_2;
/// A box with round corners as a path of lines and conics, from the left end of its upper side.
const round = (x, y, w, h, rx, ry = rx) => {
  const [r, b] = [x + w, y + h];
  return `M${x + rx} ${y}L${r - rx} ${y}W${r} ${y} ${r} ${y + ry} ${K}L${r} ${b - ry}W${r} ${b} ${r - rx} ${b} ${K}L${x + rx} ${b}W${x} ${b} ${x} ${b - ry} ${K}L${x} ${y + ry}W${x} ${y} ${x + rx} ${y} ${K}Z`;
};
const fill = (d) => ({ kind: "fill", d, svg: `<path d="${d}"` });
const stroke = (d, width, cap = "butt", join = "miter", dashes = null) => ({ kind: "stroke", d, width, cap, join, dashes, svg: `<path d="${d}"` });
// From the right end around, as a circle begins.
const circle = (x, y, r, ry = r) => ({ kind: "fill", d: `M${x + r} ${y}W${x + r} ${y + ry} ${x} ${y + ry} ${K}W${x - r} ${y + ry} ${x - r} ${y} ${K}W${x - r} ${y - ry} ${x} ${y - ry} ${K}W${x + r} ${y - ry} ${x + r} ${y} ${K}Z`, svg: `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${ry}"` });
const card = (x, y, w, h, rx) => ({ kind: "fill", d: round(x, y, w, h, rx), svg: `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"` });

const RED = [255, 0, 0, 1], BLUE = [0, 0, 255, 1], two = [[0, ...RED], [1, ...BLUE]], middle = [[0.25, ...RED], [0.75, ...BLUE]];
const soft = [[0, 255, 136, 0, 0.2], [1, 0, 136, 255, 0.9]], hard = [[0, 250, 200, 20, 1], [0.4, 250, 120, 20, 1], [0.4, 20, 60, 120, 1], [1, 20, 180, 120, 1]];
const box = fill("M4 4L60 4L60 60L4 60Z"), leaf = fill("M8 40Q6 8 40 6Q62 30 52 54Q30 62 8 40Z"), line = stroke("M8 50C20 -10 44 74 56 14", 9, "round");
const spreads = ["pad", "reflect", "repeat"];
const turn = (degrees, sx = 1, sy = sx, skew = 0) => {
  const t = (degrees * Math.PI) / 180, [a, b, c, d] = [Math.cos(t) * sx, Math.sin(t) * sx, -Math.sin(t) * sy + Math.cos(t) * skew, Math.cos(t) * sy + Math.sin(t) * skew];
  return [...[a, b, c, d].map((v) => +v.toFixed(6)), r3(32 - 32 * (a + c)), r3(32 - 32 * (b + d))];
};

if (process.env.MORE) {
  for (let i = 0; i < Number(process.env.MORE); i++) {
    const kind = i % 2 ? "radial" : "linear", way = ["plain", "turned", "stretched"][Math.floor(i / 2) % 3];
    let what = ["fill", "wide", "curves", "thin", "dashed", "element"][Math.floor(i / 6) % 6];
    if (what === "thin" && way === "stretched") what = "wide";
    const spread = pick(spreads), width = r3(random(2, 14)), cap = pick(["butt", "round", "square"]), join = pick(["miter", "round", "bevel"]);
    const lines = () => pick([`M${some(2)}L${some(2)}L${some(2)}`, `M${some(2)}C${some(6)}`, `M${some(2)}Q${some(4)}`]);
    const [x, y] = some(2, 6, 18), [w, h] = some(2, 24, 40);
    const shape = {
      fill: () => fill(`M${some(2)}L${some(2)}L${some(2)}L${some(2)}Z`), curves: () => fill(`M${some(2)}C${some(6)}Q${some(4)}Z`),
      wide: () => stroke(lines(), width, cap, join), thin: () => stroke(lines(), pick([1, 1, 0.5]), cap, join),
      dashed: () => stroke(lines(), width, cap, join, [r3(random(4, 20)), r3(random(4, 20))]),
      element: () => pick([() => circle(...some(2, 26, 38), ...some(2, 8, 26)), () => card(x, y, w, h, r3(random(2, 11)))])(),
    }[what]();
    const count = pick([2, 2, 3, 4]), alpha = random() < 0.35, offsets = random() < 0.6 ? Array.from({ length: count }, (_, k) => r3(k / (count - 1))) : some(count, 0, 1).sort((a, b) => a - b);
    if (count > 2 && random() < 0.3) offsets[1] = offsets[2];
    const stops = offsets.map((o) => [o, ...some(3, 0, 255).map(Math.round), alpha ? r3(random()) : 1]);
    const by = way === "plain" ? (random() < 0.5 ? null : [1, 0, 0, 1, ...some(2, -3, 3)]) : way === "turned" ? turn(r3(random(0, 360)), r3(random(0.6, 1.3))) : turn(pick([0, r3(random(0, 360))]), r3(random(0.5, 1.4)), r3(random(0.5, 1.4)), pick([0, r3(random(-0.5, 0.5))]));
    const inner = random() < 0.6 ? SAME : turn(r3(random(0, 360)), r3(random(0.5, 1.5)), r3(random(0.5, 1.5)), r3(random(-0.4, 0.4)));
    let gradient = some(4, 0, 64);
    if (kind === "radial") {
      const [cx, cy] = some(2, 16, 48), r = r3(random(6, 44)), t = random(0, 2 * Math.PI), sort = random();
      // The focus in the middle, inside of the circle, and seldom outside of it.
      const far = sort < 0.4 ? 0 : sort < 0.9 ? random(0, 0.95) : random(1.05, 2), fr = far < 0.9 && random() < 0.3 ? r3(random(0, 0.9 - far) * r) : 0;
      gradient = [r3(cx + far * r * Math.cos(t)), r3(cy + far * r * Math.sin(t)), fr, cx, cy, r];
    }
    add(`${kind} ${what}, ${way}, ${spread}, ${i}`, shape, gradient, stops, { spread, inner, by, opacity: random() < 0.2 ? r3(random(0.2, 1)) : 1 });
  }
} else {
  const ways = [["", null], [", turned", turn(33)], [", stretched", turn(20, 1.2, 0.6, 0.3)]];
  for (const spread of spreads) {
    for (const [name, by] of ways) {
      add(`linear, ${spread}${name}`, box, [20, 12, 44, 30], two, { spread, by });
      add(`linear with alpha, ${spread}${name}`, leaf, [14, 20, 50, 44], soft, { spread, by });
      add(`linear, inner stops, ${spread}${name}`, line, [20, 0, 44, 0], middle, { spread, by });
      add(`radial, ${spread}${name}`, box, [32, 32, 0, 32, 32, 14], two, { spread, by });
      add(`radial with alpha and a focus, ${spread}${name}`, leaf, [24, 28, 0, 32, 32, 20], soft, { spread, by });
      add(`radial, two circles, ${spread}${name}`, line, [36, 30, 5, 32, 32, 18], middle, { spread, by });
      add(`hard changes, ${spread}${name}`, box, [12.3, 9, 40.1, 27], hard, { spread, by });
      add(`radial with hard changes, ${spread}${name}`, box, [30, 28, 0, 32.4, 31.7, 19], hard, { spread, by });
    }
    add(`focus outside, ${spread}`, box, [50, 32, 0, 26, 32, 14], two, { spread });
    add(`focus on the circle, ${spread}`, box, [46, 32, 0, 32, 32, 14], two, { spread });
    add(`focus on the circle, slanted, ${spread}`, box, [40.4, 43.2, 0, 32, 32, 14], two, { spread });
    add(`circle in the focus is larger, ${spread}`, box, [32, 32, 20, 32, 32, 8], two, { spread });
    add(`circles of one size, ${spread}`, box, [24, 32, 10, 40, 32, 10], two, { spread });
    add(`both ends hard, ${spread}`, box, [20, 0, 44, 0], [[0, ...RED], [0, 0, 200, 0, 1], [1, ...BLUE], [1, 250, 220, 0, 1]], { spread });
    add(`the matrix of a gradient, ${spread}`, box, [30, 30, 0, 32, 32, 14], two, { spread, inner: turn(25, 1.6, 0.7, 0.4) });
    add(`the matrix of a linear gradient, ${spread}`, box, [20, 20, 40, 36], two, { spread, inner: turn(25, 1.6, 0.7, 0.4) });
  }
  for (const [name, by] of ways) {
    add(`ellipse${name}`, circle(32, 32, 22, 15), [12, 20, 50, 40], two, { by });
    add(`circle${name}`, circle(31.5, 32.2, 20.3), [28, 26, 0, 32, 32, 22], soft, { by });
    add(`round box${name}`, card(8.4, 12, 46, 36.5, 9), [12, 20, 50, 40], two, { by });
  }
  for (const width of [1, 0.5]) for (const [name, by] of ways.slice(0, 2)) {
    add(`thin, ${width} px${name}`, stroke("M6 50C20 -10 44 74 58 14", width), [8, 0, 56, 0], two, { by });
    add(`thin with alpha, ${width} px${name}`, stroke("M6 40L58 22", width, "round"), [8, 0, 56, 0], soft, { by });
    add(`thin and across itself, ${width} px${name}`, stroke("M10 10L54 50L54 12L8 52", width), [8, 0, 56, 0], [[0, 0, 0, 0, 0.5], [1, 0, 0, 0, 0.5]], { by });
  }
  add("dashes", stroke("M8 50C20 -10 44 74 56 14", 6, "round", "miter", [9, 10]), [8, 0, 56, 0], two);
  add("dashes, thin", stroke("M8 50C20 -10 44 74 56 14", 1, "butt", "miter", [7, 3]), [8, 0, 56, 0], two);
  add("opacity", leaf, [14, 20, 50, 44], soft, { opacity: 0.6 });
  add("opacity, thin", stroke("M6 40L58 22", 1), [8, 0, 56, 0], two, { opacity: 0.6 });
  add("many stops", box, [4, 0, 60, 0], Array.from({ length: 33 }, (_, i) => [i / 32, (i * 97) % 256, (i * 57) % 256, (i * 31) % 256, 1]));
  add("shallow", box, [4, 4, 60, 40], [[0, 40, 40, 60, 1], [1, 52, 46, 70, 1]]);
  add("clear at one end", box, [8, 0, 56, 0], [[0, 255, 255, 255, 0], [1, 0, 0, 0, 1]]);
}

const words = (text) => text.replace(/([MLQCWZ])\s*/g, " $1").trim().split(/ (?=[MLQCWZ])/).map((s) => s[0] + s.slice(1).trim().split(/[ ,]+/).join(",")).join(" ");
const picture = (c) => {
  const stops = c.stops.map(([o, r, g, b, a]) => `<stop offset="${o}" stop-color="rgb(${r},${g},${b})" stop-opacity="${a}"/>`).join("");
  const g = c.gradient, own = `id="g" gradientUnits="userSpaceOnUse" spreadMethod="${c.spread}" gradientTransform="matrix(${c.inner})"`;
  const paint = g.length === 4 ? `<linearGradient ${own} x1="${g[0]}" y1="${g[1]}" x2="${g[2]}" y2="${g[3]}">${stops}</linearGradient>` : `<radialGradient ${own} fx="${g[0]}" fy="${g[1]}" fr="${g[2]}" cx="${g[3]}" cy="${g[4]}" r="${g[5]}">${stops}</radialGradient>`;
  const s = c.shape, [color, opacity] = process.env.SOLID ? ["#000", 1] : ["url(#g)", c.opacity], by = c.by ? ` transform="matrix(${c.by})"` : "";
  const how = s.kind === "fill" ? `fill="${color}" fill-opacity="${opacity}"` : `fill="none" stroke="${color}" stroke-opacity="${opacity}" stroke-width="${s.width}" stroke-linecap="${s.cap}" stroke-linejoin="${s.join}"${s.dashes ? ` stroke-dasharray="${s.dashes.join(" ")}"` : ""}`;
  return `<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}svg{position:absolute;left:0;top:0}</style><svg width="64" height="64"><defs>${paint}</defs>${s.svg} ${how}${by}/></svg>`;
};
const drawn = (c) => {
  const stops = c.stops.map(([o, r, g, b, a]) => [o, r, g, b, a * c.opacity].join(",")).join("/"), g = c.gradient, s = c.shape;
  const paint = g.length === 4 ? `linear:${moved(g, c.inner)}:${c.spread}:${stops}` : `radial:${g}:${c.inner}:${c.spread}:${stops}`;
  const one = s.kind === "fill" ? `path nonzero ${paint} ` : s.dashes ? `dashed ${paint} ${s.width} ${s.cap} ${s.join} ${s.dashes} 0 ` : `stroke ${paint} ${s.width} ${s.cap} ${s.join} 4 `;
  return c.by ? `move ${c.by.join(" ")};${one}${words(s.d)};end` : one + words(s.d);
};
const browser = await chromium.launch({ headless: true, args: FLAGS });
const sheet = new PNG({ width: SIZE * COLUMNS, height: SIZE * Math.ceil(cases.length / COLUMNS) });
await Promise.all([0, 1, 2, 3].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  for (let i = k; i < cases.length; i += 4) {
    await page.setContent(picture(cases[i]));
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, SIZE, SIZE, (i % COLUMNS) * SIZE, Math.floor(i / COLUMNS) * SIZE);
  }
}));
writeFileSync(`${OUT}/gradients.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/gradients.tsv`, cases.map((c) => `${c.name}\t${drawn(c)}\n`).join(""));
console.log(browser.version(), process.platform, process.arch, cases.length, "cases");
await browser.close();

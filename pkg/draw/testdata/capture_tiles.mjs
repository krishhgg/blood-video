// Records how Chromium draws a picture that repeats.
//
//   node pkg/draw/testdata/capture_tiles.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. It writes tiles.png with one case in each cell
// of 64 by 64 px, tile_pictures.png with the picture of each case in a cell of 48 by 36 px, and tiles.tsv with a name, the
// size of the picture, the place and size of one copy, the part of the box that is covered, `x`, `y` or `xy` for the directions that repeat, and the
// transform. Each case has a picture of its own: Chromium makes a small copy of a picture from a larger copy if it still
// has one from another case, and that one is a little different.
//
// MORE is the number of cases, and SEED gives others. The stored files are from Linux x86-64.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const OUT = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(OUT, { recursive: true });
const [SIZE, COLUMNS, COUNT] = [64, 20, Number(process.env.MORE ?? 240)];

let seed = Number(process.env.SEED ?? 2041);
const next = () => (seed = (seed * 48271) % 2147483647);
const random = (from = 0, to = 1) => from + (next() / 2147483647) * (to - from);
const whole = (from, to) => Math.floor(random(from, to + 1));
const part = (v) => Math.round(v * 64) / 64;
const SIZES = [[48, 36], [37, 29], [16, 12], [7, 5]];
const KINDS = ["whole", "size", "place", "both", "alpha", "scaled", "mirrored", "turned"];

/** How many copies can be seen in one direction. */
const seen = (at, size, length) => Math.ceil(((((-at % size) + size) % size) + length) / size - 1e-9);

const cases = [];
while (cases.length < COUNT) {
  const kind = KINDS[cases.length % KINDS.length], repeat = ["xy", "x", "xy", "y"][(cases.length >> 3) % 4];
  const [w, h] = SIZES[whole(0, 3)], [across, down] = [repeat !== "y", repeat !== "x"];
  const own = random() < 0.12, scale = random(0.15, 1.6), other = random() < 0.5 ? scale : random(0.15, 1.6);
  const [parts, moved] = [kind !== "whole" && kind !== "place", kind !== "whole" && kind !== "size"];
  const size = [own ? w : Math.max(2, w * scale), own ? h : Math.max(2, h * other)].map((v, i) => (parts && [across, down][i] ? part(v) : Math.round(v)));
  const box = [whole(2, 9), whole(2, 9), whole(14, 45), whole(14, 42)];
  const at = [0, 1].map((i) => {
    const v = [across, down][i] ? random(-60, 60) : random(-size[i] / 2, box[i + 2] - 3);
    return moved && [across, down][i] ? part(v) : Math.round(v);
  });
  const copies = [across ? seen(at[0], size[0], box[2]) : 1, down ? seen(at[1], size[1], box[3]) : 1];
  // Without a seam it is a part of one picture. A copy that is almost as large as the box is stretched to it by the page.
  if (copies[0] * copies[1] === 1) continue;
  if ([0, 1].some((i) => size[i] !== box[i + 2] && Math.abs(size[i] - box[i + 2]) < 1)) continue;
  const near = (v) => Math.round(v * 256) / 256;
  let matrix = [1, 0, 0, 1, 0, 0];
  if (kind === "scaled") matrix = [near(random(0.4, 1.2)), 0, 0, near(random(0.4, 1.2)), near(random(0, 6)), near(random(0, 6))];
  if (kind === "mirrored") matrix = [-1, 0, 0, whole(0, 1) ? 1 : -1, 62, 0].map((v, i, all) => (i === 5 && all[3] < 0 ? 62 : v));
  if (kind === "turned") {
    const angle = random(-0.5, 0.5), k = random(0.6, 1);
    matrix = [k * Math.cos(angle), k * Math.sin(angle), -k * Math.sin(angle), k * Math.cos(angle), 6, 8].map(near);
  }
  const picture = new PNG({ width: w, height: h });
  for (let i = 0; i < w * h; i++) {
    const alpha = kind === "alpha" ? next() % 256 : 255;
    for (let c = 0; c < 3; c++) picture.data[i * 4 + c] = (next() >> 8) % 256;
    picture.data[i * 4 + 3] = alpha;
  }
  // In a direction that does not repeat, nothing is drawn outside of the one copy.
  const [low, high] = [[0, 1].map((i) => ([across, down][i] ? 0 : Math.max(0, at[i]))), [0, 1].map((i) => ([across, down][i] ? box[i + 2] : Math.min(box[i + 2], at[i] + size[i])))];
  const to = [box[0] + low[0], box[1] + low[1], high[0] - low[0], high[1] - low[1]];
  cases.push({ to, name: `${copies[0] > 1 && copies[1] > 1 ? "both" : "one"} ${kind}, ${cases.length}`, picture, w, h, at, size, box, repeat, matrix });
}

const browser = await chromium.launch({ headless: true, args: FLAGS });
const rows = Math.ceil(cases.length / COLUMNS);
const [sheet, pictures] = [new PNG({ width: SIZE * COLUMNS, height: SIZE * rows }), new PNG({ width: 48 * COLUMNS, height: 36 * rows })];
await Promise.all([0, 1, 2, 3].map(async (k) => {
  const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
  for (let i = k; i < cases.length; i += 4) {
    const c = cases[i], [column, row] = [i % COLUMNS, Math.floor(i / COLUMNS)];
    const url = `data:image/png;base64,${PNG.sync.write(c.picture).toString("base64")}`;
    const [l, t, w, h] = c.box, is = { xy: "repeat", x: "repeat-x", y: "repeat-y" }[c.repeat];
    const transform = c.matrix.join() === "1,0,0,1,0,0" ? "" : `transform:matrix(${c.matrix.join(",")});transform-origin:0 0;`;
    await page.setContent(`<!doctype html><style>body{margin:0;background:#26547c;overflow:hidden}</style><div style="position:absolute;left:0;top:0;width:64px;height:64px;${transform}"><div style="position:absolute;left:${l}px;top:${t}px;width:${w}px;height:${h}px;background:url(${url}) ${c.at[0]}px ${c.at[1]}px / ${c.size[0]}px ${c.size[1]}px ${is}"></div></div>`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, SIZE, SIZE, column * SIZE, row * SIZE);
    PNG.bitblt(c.picture, pictures, 0, 0, c.w, c.h, column * 48, row * 36);
  }
}));
console.log(browser.version(), process.platform, process.arch, cases.length, "cases");
await browser.close();
writeFileSync(`${OUT}/tiles.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/tile_pictures.png`, PNG.sync.write(pictures));
writeFileSync(`${OUT}/tiles.tsv`, cases.map((c) => [c.name, `${c.w} ${c.h}`, [c.box[0] + c.at[0], c.box[1] + c.at[1], ...c.size].join(" "), c.to.join(" "), c.repeat, c.matrix.join(" ")].join("\t") + "\n").join(""));

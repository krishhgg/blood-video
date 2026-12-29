// Shadows of upright boxes with one side half way between two pixels: to which side does Chromium round it?
//
//   node pkg/draw/testdata/capture_shadow_sums.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. capture_shadow_ties.mjs has boxes at 0 without a
// spread, and one blur. Here everything varies: the direction, the scale, also mirrored, and the place, size, offset, spread
// and blur. Each box is drawn three times: on the tie, 0.03 px before it and 0.03 px after it.
// Writes shadow-sums.tsv, one line for each case:
//   kind, direction, the transforms from outside to inside, each as scale,move, then start and size of the box,
//   offset, spread, blur, which side of the shadow is on the tie (first or last in the box), the pixel before the tie,
//   and 1 if the side went up to the next pixel, 0 if down, ? if the picture is neither of the two.
// "power": the end of the blur lies near 64, 128 or 256 px, where an `f32` loses a digit. "high": up to row 1000.
// "nested": a scale and a move in another one. "three": three of them inside each other.
// "origin": one with a `transform-origin`, which becomes a part of the move here. "origins": two that have only a scale and
// an origin, and one inside. In both the side is up to 0.0003 px away from the tie, in rows 230 to 1000.
//
// The stored file is from Linux x86-64.
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const SCALES = [0.3, 0.35, 0.45, 0.55, 0.6, 0.65, 0.7, 0.85, 0.9, 1.1, 1.3, 1.7, 0.333, 0.417, 0.873, 1.234];
// The box is 260 px wide across, and 130 on the screen, so that the largest blur fits.
const LONG = 1080, ACROSS = 1920, COLUMN = 160, WIDE = 260, HALF = 0.5, EACH = 550, PER = ACROSS / COLUMN;

let seed = +(process.env.SEED ?? 7);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const whole = (a, b) => a + Math.floor(random() * (b - a + 1));
const pick = (list) => list[whole(0, list.length - 1)];

const cases = [];
for (const kind of ["all", "power", "high", "nested", "three", "origin", "origins"]) {
  for (let k = 0; k < EACH; ) {
    const near = kind.startsWith("origin"), three = kind === "three" || kind === "origins";
    const outer = kind === "nested" || three ? pick(SCALES) : 1, middle = three ? pick(SCALES) : 1, scale = pick(SCALES) * (random() < 0.3 ? -1 : 1), s = outer * middle * scale;
    const blur = pick(kind === "power" ? [4, 8, 10, 12, 16, 20, 24, 28, 32, 40] : [4, 5, 6, 8, 12, 16]);
    const spread = pick([0, 0, -3, 1, 2, 5, 7, 11]), offset = pick([0, whole(-90, 90)]);
    const count = Math.ceil(3 * blur * Math.sqrt(Math.abs(s) * HALF)), half = Math.floor(count / 2);
    const need = Math.ceil((4 * half + 8) / Math.abs(s)), start = pick([0, whole(1, 140)]), size = whole(need, need + 130) - 2 * spread;
    const side = random() < 0.5 ? "first" : "last", low = (side === "first") === s > 0;
    const v = start + (side === "first" ? -spread : size + spread) + offset;
    const row = kind === "power" ? pick([64, 128, 256]) + (low ? whole(-2, half + 2) : -whole(-1, half + 3)) : kind === "high" || near ? whole(230, 1000) : whole(4, 250);
    const move = +(row + 0.5 + (near ? (random() - 0.5) * 0.0006 : 0) - s * v).toFixed(6);
    if (size < 4 || row < 3 || Math.abs(move) > 1000 || 2 * half + 2 >= WIDE * HALF) continue;
    const small = () => whole(-20, 20) / 10, all = [[scale, move]];
    if (kind === "nested") all.splice(0, 1, [outer, small()], [scale, 0]);
    if (kind === "three") all.splice(0, 1, [outer, small()], [middle, small()], [scale, 0]);
    // The place of each origin, and the move in the page.
    const pages = [];
    if (kind === "origins") {
      pages.push([whole(20, 300), 0], [whole(20, 300), 0]);
      all.splice(0, 1, [outer, pages[0][0] * (1 - outer)], [middle, pages[1][0] * (1 - middle)], [scale, 0]);
    }
    if (kind === "origin") {
      const o = whole(20, 300);
      pages.push([o, +(move - o * (1 - scale)).toFixed(6)]);
      all[0][1] = pages[0][1] + o * (1 - scale);
    }
    // The innermost move puts the side on the tie.
    if (all.length > 1) all[all.length - 1][1] = +((move - all[0][1] - (three ? outer * all[1][1] : 0)) / (outer * middle)).toFixed(6);
    cases.push({ kind, axis: k % 2 ? "x" : "y", all, pages, start, size, offset, spread, blur, side, row });
    k++;
  }
}
const groups = ["x", "y"].flatMap((axis) => {
  const all = cases.filter((c) => c.axis === axis);
  return Array.from({ length: Math.ceil(all.length / PER) }, (_, i) => all.slice(i * PER, i * PER + PER));
});

const browser = await chromium.launch({ headless: true, args: FLAGS });
// The 19 pixels around the side of each box, 1 px beside the box, where nothing hides its shadow.
const shoot = async (page, group, by) => {
  const x = group[0].axis === "x", place = (a, b) => (x ? `left:${b}px;top:${a}px` : `left:${a}px;top:${b}px`), sizes = (a, b) => (x ? `width:${b}px;height:${a}px` : `width:${a}px;height:${b}px`);
  const go = (v) => (x ? `translate(${v}px,0)` : `translate(0,${v}px)`), scale = (a, b) => (x ? `scale(${b},${a})` : `scale(${a},${b})`);
  const html = group.map((c, i) => {
    const box = `<div style="position:absolute;${place(0, c.start)};${sizes(WIDE, c.size)};box-shadow:${x ? `${c.offset}px 0` : `0 ${c.offset}px`} ${c.blur}px ${c.spread}px #000"></div>`;
    // Without a move there is no `translate` in the page, because Chromium adds up such a transform in another way.
    const style = (k, across, more) => {
      const [origin, move] = c.pages[k] ?? [0, c.all[k][1]], all = +(move + more).toFixed(6);
      return `transform-origin:${x ? `${origin}px 0` : `0 ${origin}px`};transform:${origin && !all ? "" : go(all)} ${scale(across, c.all[k][0])}`;
    };
    const inside = c.all.slice(1).reduceRight((html, _, k) => `<div style="position:absolute;${style(k + 1, 1, 0)}">${html}</div>`, box);
    return `<div style="position:absolute;${place(i * COLUMN, 0)};${sizes(COLUMN, LONG)};overflow:hidden"><div style="position:absolute;${place(15, 0)};${style(0, HALF, by)}">${inside}</div></div>`;
  });
  await page.setViewportSize(x ? { width: LONG, height: ACROSS } : { width: ACROSS, height: LONG });
  await page.setContent(`<style>body{margin:0;background:#fff}</style>${html.join("")}`);
  const png = PNG.sync.read(await page.screenshot());
  return group.map((c, i) => Array.from({ length: 19 }, (_, j) => {
    const [a, b] = [i * COLUMN + 14, c.row + j - 9];
    return b < 0 || b >= LONG ? -1 : png.data[(x ? a * png.width + b : b * png.width + a) * 4];
  }).join(" "));
};
const queue = [...groups];
await Promise.all([0, 1, 2, 3].map(async () => {
  const page = await browser.newPage({ deviceScaleFactor: 1 });
  while (queue.length) {
    const group = queue.shift(), at = await shoot(page, group, 0), before = await shoot(page, group, -0.03), after = await shoot(page, group, 0.03);
    group.forEach((c, i) => { c.went = before[i] === after[i] ? "?" : at[i] === before[i] ? 0 : at[i] === after[i] ? 1 : "?"; });
  }
}));
writeFileSync(process.env.OUT ?? "shadow-sums.tsv", cases.map(({ pages, ...c }) => Object.values({ ...c, all: c.all.map((t) => t.join(",")).join(" ") }).join("\t")).join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, cases.length, cases.filter((c) => c.went === "?").length);
await browser.close();

// Shadows of upright boxes with sides on a whole pixel or half way between two: which blur does Chromium take?
//
//   node pkg/draw/testdata/capture_shadow_sides.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Writes shadow-sides.png, with one page
// of 1280 by 960 px below the other. Each has 16 by 12 cells of 80 by 80 px. shadow-sides.tsv has one line for each cell:
//   kind, the transforms from outside to inside, each as scale,x,y, then x, y, width and height of the box,
//   offset x and y, blur, spread, radius, and 1 if the box is filled with an opaque white.
// "whole": a side of the shadow is on a whole pixel, as far as decimals say it. "half": it is half way between two.
// "nested": the same as both, with one transform in another one. "exact": both, with numbers that no sum has to round.
// "round": as "whole", with round corners. "chance" and "round chance": no side is chosen.
//
// The stored files are from Linux x86-64.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const [CELL, ACROSS, DOWN] = [80, 16, 12], EACH = ACROSS * DOWN;
const SCALES = [0.35, 0.45, 0.6, 0.7, 0.85, 0.9, 0.95, 1.05, 1.1, 1.3, 1.7, 0.333, 0.873, 1.234], EXACT = [0.5, 0.75, 1, 1.25, 1.5, 2];
// With these scales and blurs 6 deviations are a whole number, and more than that if the scale is rounded to 32 bits.
const COUNTS = [[0.2, 5], [0.2, 10], [0.2, 15], [0.15, 20], [0.3, 10], [0.4, 5], [0.6, 5], [0.8, 5], [1.2, 5]];

let seed = +(process.env.SEED ?? 11);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const whole = (a, b) => a + Math.floor(random() * (b - a + 1));
const pick = (list) => list[whole(0, list.length - 1)];
const short = (v) => +v.toFixed(6);

const cases = [];
for (const kind of ["whole", "half", "nested", "exact", "count", "round", "chance", "round chance"]) {
  for (let k = 0; k < EACH; k++) {
    const i = cases.length % EACH, exact = kind === "exact";
    const outer = kind === "nested" ? [pick(SCALES), whole(-20, 20) / 10, whole(-20, 20) / 10] : [1, 0, 0];
    const [wide, by] = pick(COUNTS), scale = kind === "count" ? wide : pick(exact ? EXACT : SCALES), s = outer[0] * scale;
    const blur = kind === "count" ? by : pick([1, 2, 3, 4, 5, 6, 8, 12]), spread = pick([0, 0, 1, 2, -1]), offset = [pick([0, 1, 3, -2, 0.5]), pick([0, 2, 4, 1.5])];
    // The shadow ends inside of the cell.
    const most = Math.max(4, Math.floor(44 / s)), size = [whole(3, most), whole(3, most)];
    const place = [pick([0, whole(0, 9)]), pick([0, whole(0, 9)])];
    const move = [0, 1].map((d) => {
      const cell = d ? Math.floor(i / ACROSS) * CELL : (i % ACROSS) * CELL;
      const v = place[d] + offset[d] + (random() < 0.5 ? -spread : size[d] + spread), base = place[d] + offset[d] - spread;
      // The first pixel of the shadow lies 14 to 18 px inside of the cell.
      let at = cell + whole(14, 18) - s * base + random();
      const to = kind === "whole" || kind === "round" ? 0 : kind === "half" ? 0.5 : pick([0, 0.5]);
      if (!kind.endsWith("chance") && kind !== "count" && random() < 0.75) at = Math.round(at + s * v) + to - s * v;
      else if (exact) at = Math.round(at * 8) / 8;
      return short((at - outer[d + 1]) / outer[0]);
    });
    const all = kind === "nested" ? [outer, [scale, ...move]] : [[scale, ...move]];
    cases.push({ kind, all, place, size, offset, blur, spread, radius: kind.startsWith("round") ? pick([1, 2, 4, 6]) : 0, opaque: whole(0, 1) });
  }
}

const out = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: ACROSS * CELL, height: DOWN * CELL }, deviceScaleFactor: 1 });
const pages = [];
for (let p = 0; p * EACH < cases.length; p++) {
  const html = cases.slice(p * EACH, p * EACH + EACH).map((c) => {
    const box = `<div style="position:absolute;left:${c.place[0]}px;top:${c.place[1]}px;width:${c.size[0]}px;height:${c.size[1]}px;border-radius:${c.radius}px;box-shadow:${c.offset[0]}px ${c.offset[1]}px ${c.blur}px ${c.spread}px #000${c.opaque ? ";background:#fff" : ""}"></div>`;
    return c.all.reduceRight((inside, [s, x, y]) => `<div style="position:absolute;left:0;top:0;transform-origin:0 0;transform:translate(${x}px,${y}px) scale(${s})">${inside}</div>`, box);
  });
  await page.setContent(`<style>body{margin:0;background:#fff}</style>${html.join("")}`);
  pages.push(PNG.sync.read(await page.screenshot()));
}
const all = new PNG({ width: ACROSS * CELL, height: DOWN * CELL * pages.length });
pages.forEach((one, i) => PNG.bitblt(one, all, 0, 0, one.width, one.height, 0, i * one.height));
writeFileSync(`${out}/shadow-sides.png`, PNG.sync.write(all, { colorType: 0 }));
writeFileSync(`${out}/shadow-sides.tsv`, cases.map((c) => [c.kind, c.all.map((t) => t.join(",")).join(" "), ...c.place, ...c.size, ...c.offset, c.blur, c.spread, c.radius, c.opaque].join("\t")).join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, cases.length);
await browser.close();

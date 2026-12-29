// Shadows of boxes with round corners, as cards in videos have them.
//
//   node pkg/draw/testdata/capture_shadow_corners.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Writes shadow-corners.png, with one page
// of 1600 by 1440 px for each kind below the other. Each has 8 by 8 cells of 200 by 180 px on a grey of 128.
// shadow-corners.tsv has one line for each cell:
//   kind, scale, the place on the page, width and height of the box, radius, offset x and y, blur, spread, alpha of the
//   black shadow, and 1 if the box is filled with an opaque white.
// "box": no shadow. "card": a common shadow, on whole pixels. "dark": the same in full black. "bare": the same as "dark"
// without the box. "half": as "card", with the box half way between two pixels. "scaled": as "card", with a scale.
//
// The files are not stored. The numbers in docs/drawing.md are from Linux x86-64, with SEED=61 and SEED=62.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const [WIDE, HIGH, COUNT] = [200, 180, 8], EACH = COUNT * COUNT;
// Offset y, blur, spread and alpha.
const SHADOWS = [[1, 2, 0, 0.05], [1, 3, 0, 0.1], [2, 8, 0, 0.15], [4, 6, -1, 0.1], [4, 12, 0, 0.25], [10, 15, -3, 0.1], [20, 25, -5, 0.25], [8, 32, 0, 0.3]];
const RADII = [4, 8, 16, 24];

let seed = +(process.env.SEED ?? 61);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const whole = (a, b) => a + Math.floor(random() * (b - a + 1));
const pick = (list) => list[whole(0, list.length - 1)];

const cases = [];
for (const kind of ["box", "card", "dark", "bare", "half", "scaled"]) {
  for (let i = 0; i < EACH; i++) {
    const [y, blur, spread, faint] = SHADOWS[i % 8], alpha = kind === "box" ? 0 : kind === "dark" || kind === "bare" ? 1 : faint;
    const scale = kind === "scaled" ? pick([0.6, 0.75, 0.9, 1.1, 1.25, 1.4]) : 1, part = () => (kind === "half" ? 0.5 : 0);
    const size = [whole(56, 90), whole(50, 76)].map((v) => Math.round(v / scale));
    const at = [(i % COUNT) * WIDE + 55 + part(), Math.floor(i / COUNT) * HIGH + 50 + part()];
    cases.push({ kind, scale, at, size, radius: RADII[Math.floor(i / COUNT) % 4], offset: [0, y], blur, spread, alpha, filled: kind === "bare" ? 0 : 1 });
  }
}

const out = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: WIDE * COUNT, height: HIGH * COUNT }, deviceScaleFactor: 1 });
const pages = [];
for (let p = 0; p * EACH < cases.length; p++) {
  const html = cases.slice(p * EACH, p * EACH + EACH).map((c) => {
    const shadow = c.alpha ? `;box-shadow:${c.offset[0]}px ${c.offset[1]}px ${c.blur}px ${c.spread}px rgba(0,0,0,${c.alpha})` : "";
    return `<div style="position:absolute;left:0;top:0;transform-origin:0 0;transform:translate(${c.at[0]}px,${c.at[1]}px)${c.scale === 1 ? "" : ` scale(${c.scale})`};width:${c.size[0]}px;height:${c.size[1]}px;border-radius:${c.radius}px${shadow}${c.filled ? ";background:#fff" : ""}"></div>`;
  });
  await page.setContent(`<style>body{margin:0;background:#808080}</style>${html.join("")}`);
  pages.push(PNG.sync.read(await page.screenshot()));
}
const all = new PNG({ width: WIDE * COUNT, height: HIGH * COUNT * pages.length });
pages.forEach((one, i) => PNG.bitblt(one, all, 0, 0, one.width, one.height, 0, i * one.height));
writeFileSync(`${out}/shadow-corners.png`, PNG.sync.write(all, { colorType: 0 }));
writeFileSync(`${out}/shadow-corners.tsv`, cases.map((c) => [c.kind, c.scale, ...c.at, ...c.size, c.radius, ...c.offset, c.blur, c.spread, c.alpha, c.filled].join("\t")).join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, cases.length);
await browser.close();

// Blurred shadows of boxes that a transform stretches, by up to 50 to 1.
//
//   node pkg/draw/testdata/capture_shadow_stretches.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Writes shadow-stretches.png, a page of 1920 by
// 1920 px with 12 by 16 cells of 160 by 120 px. shadow-stretches.tsv has one line for each cell:
//   kind, how much it stretches, scale x and y, the place on the page, width and height of the box, blur, radius, and 1
//   if the box is filled with an opaque white.
// "pure": the element is only scaled. "moved": it is moved by 3, 2 too, so it is no group. "opacity": the same in an
// element with an opacity of 0.5. The place in the file has the move in it.
//
// The stored files are from Linux x86-64.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const [WIDE, HIGH, ACROSS, DOWN] = [160, 120, 12, 16];

let seed = +(process.env.SEED ?? 51);
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const whole = (a, b) => a + Math.floor(random() * (b - a + 1));
const pick = (list) => list[whole(0, list.length - 1)];

const cases = [];
for (let i = 0; i < ACROSS * DOWN; i++) {
  const kind = ["pure", "moved", "opacity"][i % 3], ratio = pick([2, 3, 4, 6, 10, 20, 50]), mean = pick([0.5, 0.8, 1, 1.3]), root = Math.sqrt(ratio);
  const pair = [mean * root, mean / root].map((v) => +v.toFixed(3)), scale = random() < 0.5 ? pair : pair.reverse();
  const size = [Math.max(2, Math.round(whole(20, 70) / scale[0])), Math.max(2, Math.round(whole(16, 50) / scale[1]))];
  // The blur reaches at most 30 px on the page.
  const blur = Math.max(1, Math.round(pick([4, 8, 14, 20]) / mean)), radius = i % 4 === 3 ? pick([2, 4, 8]) : 0;
  const by = kind === "pure" ? [0, 0] : [3, 2], at = [(i % ACROSS) * WIDE + 40 + by[0], Math.floor(i / ACROSS) * HIGH + 35 + by[1]];
  cases.push({ kind, ratio, scale, by, at, size, blur, radius, opaque: whole(0, 1) });
}

const out = process.env.OUT ?? "pkg/draw/testdata";
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: WIDE * ACROSS, height: HIGH * DOWN }, deviceScaleFactor: 1 });
const html = cases.map((c) => {
  const transform = `${c.kind === "pure" ? "" : `translate(${c.by[0]}px,${c.by[1]}px) `}scale(${c.scale.join(",")})`;
  const box = `<div style="position:absolute;left:0;top:0;transform-origin:0 0;transform:${transform};width:${c.size[0]}px;height:${c.size[1]}px;border-radius:${c.radius}px;box-shadow:0 0 ${c.blur}px #000${c.opaque ? ";background:#fff" : ""}"></div>`;
  return `<div style="position:absolute;left:${c.at[0] - c.by[0]}px;top:${c.at[1] - c.by[1]}px${c.kind === "opacity" ? ";opacity:0.5" : ""}">${box}</div>`;
});
await page.setContent(`<style>body{margin:0;background:#fff}</style>${html.join("")}`);
const shot = PNG.sync.read(await page.screenshot());
writeFileSync(`${out}/shadow-stretches.png`, PNG.sync.write(shot, { colorType: 0 }));
writeFileSync(`${out}/shadow-stretches.tsv`, cases.map((c) => [c.kind, c.ratio, ...c.scale, ...c.at, ...c.size, c.blur, c.radius, c.opaque].join("\t")).join("\n") + "\n");
console.log(browser.version(), process.platform, process.arch, cases.length);
await browser.close();

// Records rounded borders that are at most 1 px wide on the surface, for one test: does the rule for thin lines draw them better than
// a ring does? Boxes by chance, made from one number.
//
//   node pkg/draw/testdata/capture_thin_rings.mjs SEED COUNT
//
// It writes thin-rings.png, one box in each cell of 240 px, and thin-rings.tsv with the columns of rings.tsv: x, y, width and height, the
// width of the border on each side, the radius, the opacity of the border, the matrix (its middle is that of the box), and the opacity of the
// background. The last column names the kind.
//
// What was compared: until then a border was a ring, and the other way is a StrokePath along its middle, with the thin lines as they are, no new
// rule and no new number. The path is four sides and four arcs of a quarter, closed, in the colour of the border.
//
// The line, written before the set was recorded. It is judged once, on Linux x86-64. The other way counts only if all of this holds:
//
// - Over the boxes of rings.tsv with a border of 1 px on all sides, the sum of all differences to Chromium is smaller than with a ring, and the
//   mean SSIM is higher. The box of a cell is the upright box around the border box after the transform, on whole pixels and 2 px more on each
//   side, and at least 11 px wide and high.
// - The same over the boxes of the new set, all kinds together.
// - No box of either has an SSIM below 0.95 with the other way.
//
// The kinds are listed one by one too, but do not count by themselves. If it fails, the numbers are reported, and nothing is tried after it.
//
// It held, and FillRing draws that line now. The stored files are from `capture_thin_rings.mjs 9101 480`; docs/drawing.md has the numbers.
import { writeFileSync } from "node:fs"; import { createRequire } from "node:module"; import { resolve } from "node:path";
const require = createRequire(resolve("tools/reference/package.json")), { chromium } = require("playwright");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"], [CELL, COLUMNS] = [240, 8];
const [seed, count] = process.argv.slice(2).map(Number);
let state = seed; const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) rnd();
const pick = (l) => l[Math.floor(rnd() * l.length)], num = (a, b, d = 0) => +(a + rnd() * (b - a)).toFixed(d);
const lines = []; let html = `<style>body{margin:0;background:#0b1f24}div{position:absolute;box-sizing:border-box;border:0 solid}</style>`;
for (let i = 0; i < count; i++) {
  // Half stand still, and the others are moved by part of a pixel, made smaller or turned.
  const kind = ["still", "still", "still", "moved", "smaller", "turned"][i % 6];
  let [w, h] = [num(16, 150), num(16, 150)], width = 1, m = [1, 0, 0, 1, 0, 0];
  const shape = pick(["corner", "corner", "corner", "pill", "circle"]);
  if (shape === "circle") h = w;
  const most = Math.min(w, h) / 2, r = shape === "corner" ? Math.min(pick([2, 4, 6, 8, 10, 12, 16, 20, 24, 32]), most) : most;
  if (kind === "moved") m = [1, 0, 0, 1, num(-1, 1, 2), num(-1, 1, 2)];
  if (kind === "smaller") { width = pick([1, 1, 2]); const s = width === 2 ? num(0.25, 0.5, 2) : num(0.4, 0.98, 2); m = [s, 0, 0, s, 0, 0]; }
  if (kind === "turned") { const a = num(-180, 180, 1) * Math.PI / 180; m = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0]; }
  m = m.map(Math.fround);
  const alpha = pick([1, 1, 0.5, 0.2]), back = pick([0, 0, 1, 0.5]), x = (i % COLUMNS) * CELL + Math.floor((CELL - w) / 2), y = Math.floor(i / COLUMNS) * CELL + Math.floor((CELL - h) / 2);
  html += `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-width:${width}px;border-radius:${r}px;border-color:rgba(244,234,216,${alpha});background:rgba(192,86,106,${back});transform:matrix(${m})"></div>`;
  lines.push([[x, y, w, h].join(" "), [width, width, width, width].join(" "), r, alpha, m.join(" "), back, kind].join("\t"));
}
const browser = await chromium.launch({ headless: true, args: FLAGS }), page = await browser.newPage({ viewport: { width: CELL * COLUMNS, height: CELL * Math.ceil(count / COLUMNS) }, deviceScaleFactor: 1 });
await page.setContent(html);
writeFileSync("pkg/draw/testdata/thin-rings.png", await page.screenshot({ animations: "disabled" })); writeFileSync("pkg/draw/testdata/thin-rings.tsv", `${lines.join("\n")}\n`);
await browser.close();

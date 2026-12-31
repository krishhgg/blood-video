// Records plain gradients with a hard edge exactly on the centre of a pixel, on whole boxes.
//
//   OUT=folder SEED=6161 COUNT=1200 node pkg/draw/testdata/capture_gradient_edges.mjs
//
// It writes edges.png with cells of 160 by 160 px, ten in a row, and edges.tsv: the form, the angle, the width and the height of the gradient,
// the stop, and the colour of the pixel on the edge: 1 or 2. In the last form the edge is between two pixels, and there it is the first colour
// before it and the second one after it, or `wrong`.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata", [C, N, PER] = [160, 10, 5];
let seed = Number(process.env.SEED ?? 6161);
const below = (n) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n), int = (a, b) => a + below(b - a + 1), pick = (l) => l[below(l.length)];
const FORMS = ["half px", "middle", "size", "share", "whole"], ANGLES = [0, 90, 180, 270];
const cells = Array.from({ length: Number(process.env.COUNT ?? 1200) }, (_, i) => {
  const form = FORMS[i % 5], angle = ANGLES[Math.floor(i / 5) % 4];
  // `at` is how far the edge is from the start of the gradient, and `long` its length.
  let long = int(8, 140), stop, at;
  if (form === "half px") { at = int(1, long - 2) + 0.5; stop = `${at}px`; }
  if (form === "middle") { long = long | 1; at = long / 2; stop = "50%"; }
  if (form === "size") {
    long += 0.5;
    // The copy starts on a whole pixel at the left or on top. From there an edge has to be on a centre.
    at = angle === 90 || angle === 180 ? int(1, Math.floor(long) - 1) + 0.5 : int(1, Math.floor(long) - 1);
    stop = `${at}px`;
  }
  if (form === "share") { const [share, whole, rest] = pick([[25, 4, 2], [75, 4, 2], [10, 10, 5], [30, 10, 5], [70, 10, 5], [90, 10, 5], [20, 5, 2.5], [12.5, 8, 4]]); long = whole * int(1, Math.floor(130 / whole)) + rest; if (long % 1) long = whole * int(1, 12) * 2 + 5; at = (long * share) / 100; stop = `${share}%`; }
  if (form === "whole") { at = int(1, long - 1); stop = `${at}px`; }
  const other = int(4, 140), [w, h] = angle % 180 ? [long, other] : [other, long];
  return { form, angle, w, h, at, long, stop };
});
const browser = await chromium.launch({ headless: true, args: ["--force-device-scale-factor=1", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: C * N, height: C * PER }, deviceScaleFactor: 1 });
const sheet = new PNG({ width: C * N, height: C * Math.ceil(cells.length / N) }), lines = [];
mkdirSync(OUT, { recursive: true });
for (let from = 0; from < cells.length; from += N * PER) {
  const part = cells.slice(from, from + N * PER);
  await page.setContent(`<style>body{margin:0;background:#fff}section{position:absolute;width:${C}px;height:${C}px}div{position:absolute;left:8px;top:8px}</style>${part.map((c, i) => `<section style="left:${(i % N) * C}px;top:${Math.floor(i / N) * C}px"><div style="width:${Math.ceil(c.w)}px;height:${Math.ceil(c.h)}px;background:linear-gradient(${c.angle}deg,#f00 ${c.stop},#00f ${c.stop}) 0 0/${c.form === "size" ? `${c.w}px ${c.h}px` : "auto"} no-repeat"></div></section>`).join("")}`);
  const shot = PNG.sync.read(await page.screenshot());
  PNG.bitblt(shot, sheet, 0, 0, C * N, Math.min(shot.height, sheet.height - (from / N) * C), 0, (from / N) * C);
  part.forEach((c, i) => {
    const [x0, y0] = [(i % N) * C + 8, Math.floor(i / N) * C + 8];
    const colour = (k) => { const [x, y] = c.angle % 180 ? [k, 1] : [1, k], q = ((y0 + y) * shot.width + x0 + x) * 4, [r, g, b] = shot.data.slice(q, q + 3); return r === 255 && !g && !b ? 1 : b === 255 && !g && !r ? 2 : 0; };
    // From the left or the top.
    const forward = c.angle === 90 || c.angle === 180, edge = forward ? c.at : c.long - c.at;
    const [before, after] = [colour(Math.ceil(edge) - (edge % 1 ? 2 : 1)), colour(Math.floor(edge) + (edge % 1 ? 1 : 0))];
    const right = (edge < 1.5 && edge % 1 ? true : before === (forward ? 1 : 2)) && (edge % 1 && Math.floor(edge) + 1 >= Math.floor(c.long) ? true : after === (forward ? 2 : 1));
    lines.push([c.form, c.angle, c.w, c.h, c.stop, !right ? "wrong" : edge % 1 ? colour(Math.floor(edge)) : "right"].join("\t") + "\n");
  });
}
writeFileSync(`${OUT}/edges.png`, PNG.sync.write(sheet, { colorType: 2 }));
writeFileSync(`${OUT}/edges.tsv`, lines.join(""));
console.log(browser.version(), process.platform, process.arch, cells.length);
await browser.close();
const sum = {}; for (const l of lines) { const p = l.trim().split("\t"), k = `${p[0]} ${p[1]} -> ${p[5]}`; sum[k] = (sum[k] ?? 0) + 1; } console.log(sum);

// Records straight lines of at most 1 px, each in a cell of 32 by 32 px.
//
//   node pkg/draw/testdata/capture_thin_ends.mjs
//
// It writes thin_ends.png and thin_ends.tsv: the cap, the size on the page of a drawing of 24 by 24, the width in the drawing,
// and the two ends. DIAGONAL=1 records lines at exactly 45 degrees instead, as thin_diagonals.
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata";
const DIAGONAL = !!process.env.DIAGONAL;
const COUNT = +(process.env.COUNT ?? 2000);
const NAME = DIAGONAL ? "thin_diagonals" : "thin_ends";
mkdirSync(OUT, { recursive: true });

let seed = +(process.env.SEED ?? 31200);
const random = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
const cells = [];
while (cells.length < COUNT) {
  const i = cells.length;
  const size = [24, 16, 12, 20][i % 4], scale = size / 24;
  const place = () => +(3 + random() * 18).toFixed(3);
  const [x, y, u] = [place(), place(), place()];
  const v = DIAGONAL ? +(y + (random() < 0.5 ? 1 : -1) * (u - x)).toFixed(3) : place();
  const [across, down] = [Math.abs(u - x), Math.abs(v - y)];
  const length = Math.hypot(across, down);
  if (length < 3 || length > 13 || v < 3 || v > 21) continue;
  if (!DIAGONAL && Math.abs(across - down) * scale < 0.125) continue;
  const cap = ["butt", "round", "square"][Math.floor(random() * 3)];
  // A little below 1 px, so that no rounding makes it wider than that.
  const width = +((random() < 0.75 ? 0.9999 : 0.6) / scale).toFixed(5);
  cells.push({ cap, size, width, ends: [x, y, u, v] });
}

const flags = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const browser = await chromium.launch({ headless: true, args: flags });
const sheet = new PNG({ width: 32 * 40, height: 32 * Math.ceil(cells.length / 40) });
await Promise.all([0, 1, 2, 3].map(async (first) => {
  const page = await browser.newPage({ viewport: { width: 32, height: 32 }, deviceScaleFactor: 1 });
  for (let i = first; i < cells.length; i += 4) {
    const { cap, size, width, ends: [x, y, u, v] } = cells[i];
    await page.setContent(`<!doctype html><style>body{margin:0;background:#fff;overflow:hidden}</style><svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="#000" stroke-width="${width}" stroke-linecap="${cap}" style="position:absolute;left:4px;top:4px"><path d="M${x} ${y}L${u} ${v}"/></svg>`);
    PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, 32, 32, (i % 40) * 32, Math.floor(i / 40) * 32);
  }
}));
await browser.close();
writeFileSync(`${OUT}/${NAME}.png`, PNG.sync.write(sheet));
writeFileSync(`${OUT}/${NAME}.tsv`, cells.map((c) => [c.cap, c.size, c.width, ...c.ends].join("\t") + "\n").join(""));
console.log(process.arch, cells.length);

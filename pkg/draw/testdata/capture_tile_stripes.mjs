// Records small tiles with slanted stripes, as in the usual striped progress bar.
//
//   OUT=folder node pkg/draw/testdata/capture_tile_stripes.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Each row of tile_stripes.tsv has the class, the width and height of
// the tile, the angle, the colours, how far the tiles are moved in both directions, the scale of the element, and the size of the picture. The
// pictures stand below each other in tile_stripes-0.png and so on, 50 in each. Each shows about two tiles in both directions. All have four
// stripes with edges at 25%, 50% and 75%. The classes: `square` and `any` have tiles of whole sizes, `scaled` has them after a scale, `mixed`
// has not. `size` and `apart` are two ways to avoid edges on pixels: 0.28 px more on both sides, and stops 0.4% apart.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata";
const COLOURS = {
  strong: ["rgb(240,40,20)", "rgb(20,60,230)"],
  close: ["rgb(59,130,246)", "rgb(83,146,248)"],
  translucent: ["rgba(255,255,255,0.15)", "transparent"],
};
const names = Object.keys(COLOURS);
let s = Number(process.env.SEED ?? 7412) >>> 0;
const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
const rows = [];
const add = (kind, width, height, angle, moveX = 0, moveY = 0, scale = 1) => rows.push([kind, width, height, angle, names[rows.length % 3], moveX, moveY, scale]);
for (let size = 8; size <= 100; size++) for (const angle of [45, -45, 135]) add("square", size, size, angle);
for (let i = 0; i < 150; i++) add("any", 8 + below(93), 8 + below(93), 20 + below(51) + 90 * below(4), below(100), below(100));
for (let i = 0; i < 60; i++) { const size = 4 * (3 + below(23)); add("scaled", size, size, [45, -45, 135][i % 3], 0, 0, [0.75, 1.25, 1.5, 2][below(4)]); }
for (let i = 0; i < 60; i++) { const size = 12 + below(89) + 0.28; add("size", size, size, [45, -45, 135][i % 3]); }
for (let i = 0; i < 60; i++) { const size = 12 + below(89); add("apart", size, size, [45, -45, 135][i % 3]); }
for (let i = 0; i < 60; i++) { const size = 13 + 2 * below(44); add("mixed", size, size, [45, -45, 135][i % 3], 0, 0, [0.9, 1.1, 1.25, 1.5][below(4)]); }

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--force-device-scale-factor=1", "--force-color-profile=srgb"] });
const page = await browser.newPage();
for (let from = 0; from < rows.length; from += 50) {
  const pictures = [];
  for (const row of rows.slice(from, from + 50)) {
    const [kind, width, height, angle, colours, moveX, moveY, scale] = row, [a, b] = COLOURS[colours], gap = kind === "apart" ? 0.2 : 0;
    const [wide, high] = [Math.ceil(width * 2 * scale), Math.ceil(height * 2 * scale)];
    const image = `linear-gradient(${angle}deg,${a} ${25 - gap}%,${b} ${25 + gap}%,${b} ${50 - gap}%,${a} ${50 + gap}%,${a} ${75 - gap}%,${b} ${75 + gap}%)`;
    await page.setViewportSize({ width: wide, height: high });
    await page.setContent(`<body style="margin:0;background:#fff;overflow:hidden"><div style="width:400px;height:400px;background:${image} ${moveX}px ${moveY}px / ${width}px ${height}px rgb(59,130,246);transform-origin:0 0;transform:${scale === 1 ? "none" : `scale(${scale})`}">`);
    pictures.push(PNG.sync.read(await page.screenshot()));
    row.push(wide, high);
  }
  const sheet = new PNG({ width: Math.max(...pictures.map((p) => p.width)), height: pictures.reduce((sum, p) => sum + p.height, 0) });
  let y = 0;
  for (const p of pictures) { PNG.bitblt(p, sheet, 0, 0, p.width, p.height, 0, y); y += p.height; }
  writeFileSync(`${OUT}/tile_stripes-${from / 50}.png`, PNG.sync.write(sheet));
}
writeFileSync(`${OUT}/tile_stripes.tsv`, `${rows.map((r) => r.join("\t")).join("\n")}\n`);
console.log(browser.version(), process.platform, process.arch, rows.length, "rows");
await browser.close();

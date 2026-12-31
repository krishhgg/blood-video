// Records slanted gradients with hard edges in tiles as long as a progress bar, and in small square ones.
//
//   OUT=folder node pkg/draw/testdata/capture_tile_bars.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Each row of tile_bars.tsv has the kind, the width and height of the
// tile, the angle, the width of a stripe along the gradient, whether the gradient repeats, and how far the tiles are moved. The pictures
// stand below each other in tile_bars-0.png and so on, 50 in each: a bar shows one tile, cut in two by the move, and a pole three by three.
// The repository has the first 50 of 400 bars.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata";
const [A, B] = ["rgb(240,40,20)", "rgb(20,60,230)"];
let s = Number(process.env.SEED ?? 20261) >>> 0;
const below = (n) => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return Math.floor((s / 4294967296) * n); };
const ANGLES = [45, 135, 30, 60, 20, 110, -45];
const rows = [];
for (let i = 0; i < Number(process.env.BARS ?? 400); i++) {
  const [width, height] = [i % 2 ? 900 + below(2901) : 20 + below(880), 8 + below(73)];
  rows.push(["bar", width, height, ANGLES[i % 7], 4 + below(57), below(2), 1 + below(width - 1)]);
}
for (const size of [8, 10, 12, 16, 20, 24, 30, 32, 40, 48, 50, 60, 64]) for (const angle of [45, -45]) rows.push(["pole", size, size, angle, 0, 0, 0]);

const image = ([kind, width, height, angle, stripe, repeats]) => {
  if (kind === "pole") return `linear-gradient(${angle}deg,${A} 25%,${B} 25% 50%,${A} 50% 75%,${B} 75%)`;
  if (repeats) return `repeating-linear-gradient(${angle}deg,${A} 0 ${stripe}px,${B} ${stripe}px ${stripe * 2}px)`;
  const turn = (angle * Math.PI) / 180, long = Math.abs(width * Math.sin(turn)) + Math.abs(height * Math.cos(turn)), stops = [];
  for (let at = 0; at < long; at += stripe * 2) stops.push(`${A} ${at}px ${at + stripe}px`, `${B} ${at + stripe}px ${at + stripe * 2}px`);
  return `linear-gradient(${angle}deg,${stops.join(",")})`;
};
mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ headless: true, args: ["--force-device-scale-factor=1", "--force-color-profile=srgb"] });
const page = await browser.newPage();
for (let from = 0; from < rows.length; from += 50) {
  const pictures = [];
  for (const row of rows.slice(from, from + 50)) {
    const [kind, width, height, , , , move] = row, copies = kind === "pole" ? 3 : 1;
    await page.setViewportSize({ width: width * copies, height: height * copies });
    await page.setContent(`<body style="margin:0;background:#fff"><div style="width:${width * copies}px;height:${height * copies}px;background-image:${image(row)};background-size:${width}px ${height}px;background-position:${move}px 0">`);
    pictures.push(PNG.sync.read(await page.screenshot()));
  }
  const sheet = new PNG({ width: Math.max(...pictures.map((p) => p.width)), height: pictures.reduce((sum, p) => sum + p.height, 0) });
  let y = 0;
  for (const p of pictures) { PNG.bitblt(p, sheet, 0, 0, p.width, p.height, 0, y); y += p.height; }
  writeFileSync(`${OUT}/tile_bars-${from / 50}.png`, PNG.sync.write(sheet));
}
writeFileSync(`${OUT}/tile_bars.tsv`, `${rows.map((r) => r.join("\t")).join("\n")}\n`);
console.log(browser.version(), process.platform, process.arch, rows.length, "rows");
await browser.close();

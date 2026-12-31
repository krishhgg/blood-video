// Records which colour Chromium gives to a pixel of the picture of a tile if a hard edge lies exactly on it, for tile_edges.tsv.
//
//   OUT=folder node pkg/draw/testdata/capture_tile_edges.mjs
//
// Run it from the repository root after `npm --prefix tools/reference ci`. The tiles have an even size from 8 to 64 px, and lines
// that end at 1, 2 or 4 px, to the right or to the bottom. Every scale is taken at which that edge lies on a pixel and the
// picture has 1/4 to 3 times as many pixels as the tile has px: the exact one, and one where the size is rounded up to it.
// A row has the direction, the size of the tile, the edge, the pixels of the picture, how the colours are mixed, and for each
// scale the colour that all copies have on the edge: that `before` it or that `after` it, or `none` if neither fits within 3
// steps of 255 everywhere. The stored file is from Linux x86-64.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve(process.env.LAB ?? "tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata";
const mod = (a, n) => a - Math.floor(a / n) * n;
const browser = await chromium.launch({ headless: true, args: ["--force-device-scale-factor=1", "--force-color-profile=srgb"] });
const page = await browser.newPage({ viewport: { width: 220, height: 220 } });
let seed = 7;
const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const rows = [], count = {};

for (const mix of ["srgb", "oklab"]) for (let size = 8; size <= 64; size += 2) for (const edge of [1, 2, 4]) for (const axis of ["right", "bottom"]) {
  for (let pixels = Math.ceil(size / 4); pixels <= size * 3; pixels++) {
    if (Math.abs(((pixels * edge) / size) % 1 - 0.5) > 1e-9) continue;
    const found = [];
    for (const exact of [true, false]) {
      const scale = exact ? pixels / size : +((pixels - random()) / size).toFixed(4);
      if (scale < 0.2 || Math.ceil(Math.fround(size * Math.fround(scale))) !== pixels) continue;
      const box = Math.floor(200 / scale), alpha = random() < 0.5 ? 1 : 0.3, move = random() < 0.5 ? 0 : Math.floor(random() * size);
      const ink = mix === "srgb" ? `rgba(0,0,0,${alpha})` : `oklab(0 0 0 / ${alpha})`;
      await page.setContent(`<body style="margin:0;background:#fff"><div style="position:absolute;left:0;top:0;width:10px;height:10px;transform-origin:0 0;transform:scale(${scale})"><div style="position:absolute;left:0;top:0;width:${box}px;height:${box}px;background:linear-gradient(to ${axis},${ink} ${edge}px,transparent ${edge}px) ${move}px ${move}px/${size}px ${size}px"></div></div>`);
      const data = PNG.sync.read(await page.screenshot()).data, fits = {};
      for (const side of ["before", "after"]) {
        // How much of the line each pixel of the picture has, and then the mix of the two around each place.
        const inked = (i) => { const past = mod(i, pixels) + 0.5 - (pixels * edge) / size; return (Math.abs(past) < 1e-6 ? side === "before" : past < 0) ? 1 : 0; };
        fits[side] = true;
        for (let at = 2; at < 190; at++) {
          const place = (mod((at + 0.5) / scale - move, size) * pixels) / size - 0.5, i = Math.floor(place);
          const want = 255 - 255 * alpha * (inked(i) * (1 - place + i) + inked(i + 1) * (place - i));
          if (Math.abs(want - data[(axis === "right" ? 90 * 220 + at : at * 220 + 90) * 4]) > 3) fits[side] = false;
        }
      }
      found.push(fits.before === fits.after ? (fits.after ? "both" : "none") : fits.after ? "after" : "before");
    }
    for (const side of found) count[`${mix} ${side}`] = (count[`${mix} ${side}`] ?? 0) + 1;
    rows.push([axis, size, edge, pixels, mix, found.join(" ")].join("\t"));
  }
}
mkdirSync(OUT, { recursive: true });
writeFileSync(`${OUT}/tile_edges.tsv`, `${rows.join("\n")}\n`);
console.log(browser.version(), process.platform, process.arch, rows.length, "rows", count);
await browser.close();

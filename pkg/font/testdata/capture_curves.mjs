// Records how Chromium draws the curves of curves.ttf, for curve_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_curves.mjs      (from the repository root)
//
// Writes curves.bin, all in black at 64 px. For each curve: left, top, width and height of the drawn
// box from the origin (i32, little endian), then its pixels.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const COUNT = 111;
const CELL = 200;
// The origin in each picture.
const [LEFT, BASE] = [8, 192];
const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--disable-lcd-text', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: CELL, height: CELL }, deviceScaleFactor: 1 });
await page.setContent(`<style>@font-face{font-family:C;src:url(data:font/ttf;base64,${readFileSync('pkg/font/testdata/curves.ttf', 'base64')})}
body{margin:0}p{position:absolute;margin:0;left:${LEFT}px;top:${BASE - 64}px;font:64px/64px C;color:#000}</style><p></p>`);
await page.evaluate(() => document.fonts.load('64px C', '\uE000'));

const parts = [];
for (let i = 0; i < COUNT; i++) {
  await page.evaluate((c) => { document.querySelector('p').textContent = c; }, String.fromCharCode(0xe000 + i));
  const png = PNG.sync.read(await page.screenshot({ omitBackground: true }));
  const at = (x, y) => png.data[(y * CELL + x) * 4 + 3];
  let [x0, y0, x1, y1] = [CELL, CELL, 0, 0];
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      if (at(x, y) > 0) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
    }
  }
  if (x0 === 0 || y0 === 0 || x1 <= x0 || x1 === CELL || y1 === CELL) throw new Error(`curve ${i} is empty or cut off`);
  const head = Buffer.alloc(16);
  [x0 - LEFT, y0 - BASE, x1 - x0, y1 - y0].forEach((v, k) => head.writeInt32LE(v, k * 4));
  parts.push(head, Buffer.from(Array.from({ length: (x1 - x0) * (y1 - y0) }, (_, k) => at(x0 + (k % (x1 - x0)), y0 + Math.floor(k / (x1 - x0))))));
}
writeFileSync('pkg/font/testdata/curves.bin', Buffer.concat(parts));
console.log(browser.version(), process.platform, process.arch, COUNT, 'curves');
await browser.close();

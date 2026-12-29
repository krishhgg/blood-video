// Records how Chromium draws the curves of curves.ttf, for curve_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_curves.mjs      (from the repository root)
//
// Writes curves.bin, all in black at 64 px. For each glyph: left, top, width and height of the drawn
// box from the origin (i32, little endian), then its pixels. The last 40 pictures show glyphs 111 to 150
// again, turned by a matrix.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const COUNT = 251;
const CELL = 200;
// The glyph, the origin in its picture and the transform.
const jobs = Array.from({ length: COUNT }, (_, i) => [i, 8, 192, 'none']);
for (let i = 111; i < 151; i++) jobs.push([i, 100, 100, 'matrix(0.8,0.6,-0.6,0.8,0,0)']);
const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--disable-lcd-text', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: CELL, height: CELL }, deviceScaleFactor: 1 });
await page.setContent(`<style>@font-face{font-family:C;src:url(data:font/ttf;base64,${readFileSync('pkg/font/testdata/curves.ttf', 'base64')})}
body{margin:0}p{position:absolute;margin:0;font:64px/64px C;color:#000;transform-origin:0 64px}</style><p></p>`);
await page.evaluate(() => document.fonts.load('64px C', '\uE000'));

const parts = [];
for (const [i, left, base, transform] of jobs) {
  await page.evaluate(([c, x, y, t]) => {
    const p = document.querySelector('p');
    p.textContent = c;
    Object.assign(p.style, { left: `${x}px`, top: `${y - 64}px`, transform: t });
  }, [String.fromCharCode(0xe000 + i), left, base, transform]);
  const png = PNG.sync.read(await page.screenshot({ omitBackground: true }));
  const at = (x, y) => png.data[(y * CELL + x) * 4 + 3];
  let [x0, y0, x1, y1] = [CELL, CELL, 0, 0];
  for (let y = 0; y < CELL; y++) {
    for (let x = 0; x < CELL; x++) {
      if (at(x, y) > 0) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
    }
  }
  if (x0 === 0 || y0 === 0 || x1 <= x0 || x1 === CELL || y1 === CELL) throw new Error(`glyph ${i} is empty or cut off`);
  const head = Buffer.alloc(16);
  [x0 - left, y0 - base, x1 - x0, y1 - y0].forEach((v, k) => head.writeInt32LE(v, k * 4));
  parts.push(head, Buffer.from(Array.from({ length: (x1 - x0) * (y1 - y0) }, (_, k) => at(x0 + (k % (x1 - x0)), y0 + Math.floor(k / (x1 - x0))))));
}
writeFileSync('pkg/font/testdata/curves.bin', Buffer.concat(parts));
console.log(browser.version(), process.platform, process.arch, jobs.length, 'pictures');
await browser.close();

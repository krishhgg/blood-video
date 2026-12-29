// Records how Chromium draws the shapes of look.ttf, for look_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_look.mjs      (from the repository root)
//
// Writes colours.txt and look.bin. colours.txt gives the number of the contrast curve for each
// colour. look.bin has the 8 curves, each with the result for k/256 coverage, k from 0 to 256, then
// the 240 random shapes (16 by 16 pixels) and the 54 rectangles (40 by 16 pixels). Their origin is 2
// pixels from the left and 14 from the top.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--disable-lcd-text', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.setContent(`<style>@font-face{font-family:L;src:url(data:font/ttf;base64,${readFileSync('pkg/font/testdata/look.ttf', 'base64')})}
body{margin:0}p{position:absolute;margin:0;font:64px/64px L;white-space:pre}</style>`);
await page.evaluate(() => document.fonts.load('64px L', '\uE000'));

// Draws items on a transparent page. The font's ascent is its line height, so baseline = top + 64.
const draw = async (items) => {
  await page.evaluate((all) => {
    document.body.innerHTML = '';
    for (const { x, y, text, colour } of all) {
      const p = document.createElement('p');
      p.style.cssText = `left:${x}px;top:${y - 64}px;color:${colour}`;
      p.textContent = text;
      document.body.append(p);
    }
  }, items);
  const png = PNG.sync.read(await page.screenshot({ omitBackground: true }));
  return (x, y) => png.data[(y * png.width + x) * 4 + 3];
};

// All combinations of the top three bits of each channel, with the lower bits varied, and greys.
const colours = [];
for (let i = 0; i < 512; i++) colours.push([i >> 6, (i >> 3) & 7, i & 7].map((v, k) => v * 32 + ((i * 7 + k * 13) % 32)));
for (let v = 0; v < 256; v += 5) colours.push([v, v, v]);
for (const c of ['f4ead8', 'a9c5c4', 'd5dfdb', '8fb0b0', '0b1f24']) colours.push([0, 2, 4].map((i) => parseInt(c.slice(i, i + 2), 16)));
const ramp = String.fromCharCode(...Array.from({ length: 257 }, (_, k) => 0xe000 + k));
const measured = [];
for (let from = 0; from < colours.length; from += 85) {
  const part = colours.slice(from, from + 85);
  const at = await draw(part.map((c, i) => ({ x: 0, y: i * 8 + 5, text: ramp, colour: `rgb(${c})` })));
  part.forEach((_, i) => measured.push(Array.from({ length: 257 }, (_, k) => at(k * 4, i * 8 + 2))));
}
// Curves are numbered from black to white, by how much they add in the middle.
const curves = [...new Set(measured.map((m) => m.join()))].sort((a, b) => a.split(',')[128] - b.split(',')[128]);
writeFileSync('pkg/font/testdata/colours.txt', colours.map((c, i) => `${c.join(' ')} ${curves.indexOf(measured[i].join())}\n`).join(''));

const parts = curves.map((c) => Buffer.from(c.split(',').map(Number)));
for (const [first, count, width] of [[0xe200, 240, 16], [0xe400, 54, 40]]) {
  const cell = (i) => [(i % 30) * 42, Math.floor(i / 30) * 20];
  const at = await draw(Array.from({ length: count }, (_, i) => ({ x: cell(i)[0] + 2, y: cell(i)[1] + 14, text: String.fromCharCode(first + i), colour: '#000' })));
  for (let i = 0; i < count; i++) {
    const [x, y] = cell(i);
    parts.push(Buffer.from(Array.from({ length: width * 16 }, (_, k) => at(x + (k % width), y + Math.floor(k / width)))));
  }
}
writeFileSync('pkg/font/testdata/look.bin', Buffer.concat(parts));
console.log(browser.version(), curves.length, 'curves', colours.length, 'colours');
await browser.close();

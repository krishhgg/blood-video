// Records how high Chromium draws straight edges under a scale and a turn, for edge_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_edges.mjs      (from the repository root)
//
// Writes edges.tsv: font, font size, scale, and how high each step of the font is drawn, in quarters of a pixel.
// The scales were chosen from about 500 so that each form of the rule that lost is wrong for some of them.
//
// Then edges.bin, letters of Poppins Regular in black at 44 px under a matrix, each with its origin on a whole
// pixel. For each: the four numbers of the matrix in 1/100000000, the character, and left, top, width and height
// of the drawn box from the origin (i32, little endian), then its pixels.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

// How many glyphs each font has, from U+E000 on.
const GLYPHS = { edges: 118, edges_2048: 120 };
const SETUPS = [
  ['edges', 44, [1, 1.0138, 1.0874, 1.1748]],
  ['edges', 45.9228, [1]],
  ['edges', 47.036, [1]],
  ['edges', 48.4528, [1]],
  ['edges', 50.072, [1]],
  ['edges_2048', 44, [1, 1.069, 1.138]],
  ['edges', 22, [2, 2.138, 2.276]],
  ['edges', 13.3, [2]],
  ['edges', 16.55, [2.1574, 2.3148, 2.5509]],
  ['edges', 23.37, [2.3935]],
  ['edges', 100, [0.31]],
  ['edges', 128, [0.3592]],
  ['edges', 156, [0.4084]],
  ['edges', 170, [0.433]],
  ['edges', 184, [0.4576]],
  ['edges', 191, [0.4699]],
  ['edges', 800, [0.05, 0.05137, 0.05274, 0.05411, 0.05548, 0.05685, 0.05822]],
  ['edges', 60, [0.99169921875, 0.99755859375, 1.00341796875]],
  ['edges', 12, [3.1]],
  ['edges', 13, [5.5708]],
  ['edges', 14, [8.0416]],
  ['edges_2048', 31, [1, 1.0548]],
  ['edges_2048', 57, [1.0274]],
  ['edges', 200, [1.31, 1.3511, 1.3922]],
  ['edges', 267.13, [1]],
  ['edges', 288.52, [1]],
  ['edges', 309.91, [1]],
];
// Scaled only, turned, skewed, stretched and turned, mirrored, and a quarter turn.
const MATRICES = [
  [1.0123, 0, 0, 1.0123], [1.0138, 0, 0, 1.0138], [1.0492, 0, 0, 1.0492],
  [0.99862953, 0.05233596, -0.05233596, 0.99862953], [0.61135182, 0.84454941, -0.84454941, 0.61135182], [-0.2845277, 1.0472359, -1.0472359, -0.2845277],
  [1, 0, -0.36397023, 1], [1, 0, 0.20891088, 1], [1, 0.30764017, 0, 1],
  [1.04621252, 0.78837768, -0.46339757, 0.61494934], [-0.27236431, 1.28137336, -0.75317365, -0.160092],
  [-1.0123, 0, 0, 1.0123], [1.0123, 0, 0, -1.0123], [0, 1.0123, -1.0123, 0],
];
const [WIDTH, HEIGHT] = [1600, 1200];
const CELL = 160;

const data = (file) => readFileSync(file, 'base64');
const fonts = Object.keys(GLYPHS);
const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--disable-lcd-text', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT }, deviceScaleFactor: 1 });
await page.setContent(`<style>${fonts.map((f) => `@font-face{font-family:${f};src:url(data:font/ttf;base64,${data(`pkg/font/testdata/${f}.ttf`)})}`).join('')}
@font-face{font-family:Letters;src:url(data:font/ttf;base64,${data('fixtures/fonts/poppins/Poppins-Regular.ttf')})}
body{margin:0;background:#fff}p{position:absolute;left:0;top:0;margin:0;line-height:1.25;white-space:pre;color:#000;transform-origin:0 0}</style>`);
await page.evaluate((names) => Promise.all([...names.map((f) => document.fonts.load(`20px ${f}`, '\uE000')), document.fonts.load('20px Letters', 'E')]), fonts);
const shot = async () => {
  const { data } = PNG.sync.read(await page.screenshot());
  return (x, y) => 255 - data[(y * WIDTH + x) * 4];
};

const rows = [];
for (const [font, size, scales] of SETUPS) for (const scale of scales) {
  const glyphs = GLYPHS[font];
  const [w, h] = [Math.ceil(size * scale * 1.28 + 12), Math.ceil(size * scale * 1.5 + 24)];
  const [across, down] = [Math.floor((WIDTH - 20) / w), Math.floor((HEIGHT - 10) / h)];
  const heights = [];
  for (let from = 0; from < glyphs; from += across * down) {
    const count = Math.min(across * down, glyphs - from);
    await page.evaluate(([font, size, scale, from, count, across, w, h]) => {
      document.body.replaceChildren(...Array.from({ length: count }, (_, i) => {
        const p = document.createElement('p');
        p.style.cssText = `left:${(i % across) * w + 4}px;top:${Math.floor(i / across) * h + 16}px;font-family:${font};font-size:${size}px;${scale === 1 ? '' : `transform:scale(${scale})`}`;
        p.textContent = String.fromCharCode(0xe000 + from + i);
        return p;
      }));
    }, [font, size, scale, from, count, across, w, h]);
    const at = await shot();
    for (let i = 0; i < count; i++) for (let k = 0; k < 8; k++) {
      const x = Math.floor((i % across) * w + 4 + (k + 0.5) * 0.16 * size * scale);
      let quarters = 0;
      // A row that is covered by a quarter, a half or three quarters shows about 64, 125 or 188.
      for (let y = Math.floor(i / across) * h, end = y + h; y < end; y++) quarters += Math.round((at(x, y) * 4) / 255);
      heights.push(quarters);
    }
  }
  rows.push([font, size, scale, heights.join(' ')].join('\t'));
}
writeFileSync('pkg/font/testdata/edges.tsv', rows.join('\n') + '\n');

const parts = [];
for (const m of MATRICES) {
  await page.evaluate(([m, cell]) => {
    document.body.replaceChildren();
    [...'EHTZK'].forEach((c, i) => {
      const p = document.createElement('p');
      p.style.cssText = 'font-family:Letters;font-size:44px;line-height:2';
      p.innerHTML = `${c}<span style="display:inline-block"></span>`;
      document.body.append(p);
      const base = p.lastChild.getBoundingClientRect().bottom;
      p.style.transform = `matrix(${m},${i * cell + cell / 2 - m[2] * base},${cell / 2 - m[3] * base})`;
    });
  }, [m, CELL]);
  const at = await shot();
  [...'EHTZK'].forEach((c, i) => {
    let [x0, y0, x1, y1] = [CELL, CELL, 0, 0];
    for (let y = 0; y < CELL; y++) for (let x = 0; x < CELL; x++) if (at(i * CELL + x, y)) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
    const head = Buffer.alloc(36);
    [...m.map((v) => Math.round(v * 1e8)), c.charCodeAt(0), x0 - CELL / 2, y0 - CELL / 2, x1 - x0, y1 - y0].forEach((v, k) => head.writeInt32LE(v, k * 4));
    parts.push(head, Buffer.from(Array.from({ length: (x1 - x0) * (y1 - y0) }, (_, k) => at(i * CELL + x0 + (k % (x1 - x0)), y0 + Math.floor(k / (x1 - x0))))));
  });
}
writeFileSync('pkg/font/testdata/edges.bin', Buffer.concat(parts));
console.log(browser.version(), process.arch, rows.length, 'setups', parts.length / 2, 'letters');
await browser.close();

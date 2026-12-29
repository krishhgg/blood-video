// Records how Chromium places and draws text, for reference_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture.mjs      (from the repository root)
//
// Writes lines.tsv (glyph ids, positions and metrics) and glyphs.bin (drawn glyphs).
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const FONTS = ['poppins/Poppins-Regular', 'poppins/Poppins-Bold', 'ptserif/PT_Serif-Web-Regular', 'ptserif/PT_Serif-Web-Bold'];
const LATIN = ['The quick brown fox jumps over the lazy dog.', 'AVATAR Tomato, "Wave" Yes. To P. 1,234.56', 'Ünïcödé façade naïve — “quoted”', 'A V A T A “A” (T) [V] A', 'WA. LT LY Ty Te. r, y. 11/7'];
const CYRILLIC = ['Привет, Мир! Гдуша ТА', '(Aб) A)Б V. Б. V'];
const SIZES = [12, 16, 48, 160];
const GLYPHS = [...'AegRS&8.=—'];

const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--force-color-profile=srgb', '--disable-lcd-text'] });
const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: 1 });
const faces = FONTS.map((f, i) => `@font-face{font-family:F${i};src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${f}.ttf`, 'base64')})}`);
const start = async () => {
  await page.setContent(`<meta charset=utf8><style>${faces.join('')}body{margin:0}p{position:absolute;margin:0;left:0;top:0;white-space:pre}</style>`);
  await page.evaluate((n) => Promise.all([...Array(n).keys()].map((i) => document.fonts.load(`16px F${i}`))), FONTS.length);
};

// PDF output names glyphs by their id in the font.
const glyphIds = async (font, text) => {
  await start();
  await page.evaluate(([f, t]) => {
    const p = document.createElement('p');
    p.style.font = `16px F${f}`;
    p.textContent = t;
    document.body.append(p);
  }, [font, text]);
  const pdf = await page.pdf();
  const raw = pdf.toString('latin1');
  for (const m of raw.matchAll(/stream\r?\n/g)) {
    const from = m.index + m[0].length;
    let body;
    try { body = inflateSync(pdf.subarray(from, raw.indexOf('endstream', from))).toString('latin1'); } catch { continue; }
    const ids = [...body.matchAll(/<([0-9A-F]+)> Tj/gi)].flatMap((t) => t[1].match(/..../g).map((h) => parseInt(h, 16)));
    if (ids.length > 0) return ids;
  }
  throw new Error(`no glyphs in the PDF for ${text}`);
};

const rows = [];
for (let font = 0; font < FONTS.length; font++) {
  for (const text of font < 2 ? LATIN : LATIN.concat(CYRILLIC)) {
    const ids = await glyphIds(font, text);
    await start();
    for (const size of SIZES) {
      const r = await page.evaluate(([f, s, t]) => {
        const p = document.createElement('p');
        p.style.cssText = `font:${s}px F${f};line-height:normal`;
        const span = document.createElement('span');
        const mark = document.createElement('i');
        mark.style.cssText = 'display:inline-block;width:0;height:0';
        p.append(span, mark);
        span.textContent = t;
        document.body.append(p);
        const range = document.createRange();
        const x = [...t].map((_, k) => {
          range.setStart(span.firstChild, k);
          range.setEnd(span.firstChild, k + 1);
          return range.getBoundingClientRect().left;
        });
        const box = span.getBoundingClientRect();
        const out = { x, width: box.width, content: box.height, line: p.getBoundingClientRect().height, baseline: mark.getBoundingClientRect().bottom };
        p.remove();
        return out;
      }, [font, size, text]);
      // Positions are multiples of 1/64 px.
      const x64 = (v) => Math.round(v * 64);
      rows.push([font, size, x64(r.width), x64(r.content), x64(r.line), x64(r.baseline), ids.join(' '), r.x.map(x64).join(' '), text].join('\t'));
    }
  }
}
writeFileSync('pkg/font/testdata/lines.tsv', rows.join('\n') + '\n');

// Text and background colours. The last six are from the title card.
const PAIRS = [['#000000', '#ffffff'], ['#ffffff', '#000000'], ['#f4ead8', '#0b1f24'], ['#a9c5c4', '#0b1f24'], ['#d5dfdb', '#0b1f24'], ['#8fb0b0', '#0b1f24'], ['#0b1f24', '#e8a35c']];
const channels = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));

// Each record: colour pair, font, size, character, quarter-pixel offset (u32), then left, top,
// width and height of the drawn box from the origin pixel (i32) and how far each pixel is from the
// background to the text colour, 0 to 255. Little endian.
await start();
const records = [];
for (let pair = 0; pair < PAIRS.length; pair++) {
  const [fg, bg] = PAIRS[pair].map(channels);
  const spread = fg.map((v, i) => Math.abs(v - bg[i]));
  const channel = spread.indexOf(Math.max(...spread));
  for (let font = 0; font < FONTS.length; font++) {
    for (const size of pair === 0 ? [12, 16, 48, 96, 160] : [12, 16, 24, 96]) {
      // One cell for each drawing, 8 to a row.
      const cell = size * 2 + 4;
      // Large drawings take most of the file, so only a few are kept.
      const chars = size === 160 ? [...'Aeg'] : size === 96 && pair > 0 ? [...'A.=—'] : GLYPHS;
      const items = chars.flatMap((c) => (size < 48 ? [0, 1, 2, 3] : [0, 1]).map((quarter) => ({ c, quarter })));
      items.forEach((item, i) => {
        item.x = (i % 8) * cell + Math.ceil(size / 2);
        item.y = Math.floor(i / 8) * cell + Math.ceil(size * 1.5);
      });
      const clip = { x: 0, y: 0, width: 8 * cell, height: Math.ceil(items.length / 8) * cell };
      await page.setViewportSize({ width: Math.max(clip.width, 100), height: clip.height });
      await page.evaluate(([f, s, all, [text, back]]) => {
        document.body.innerHTML = '';
        document.body.style.cssText = `color:${text};background:${back}`;
        for (const { c, quarter, x, y } of all) {
          const p = document.createElement('p');
          p.style.cssText = `font:${s}px F${f};line-height:normal;left:${x + quarter / 4}px`;
          p.textContent = c;
          const mark = document.createElement('i');
          mark.style.cssText = 'display:inline-block;width:0;height:0';
          p.append(mark);
          document.body.append(p);
          p.style.top = `${y - mark.getBoundingClientRect().bottom}px`;
        }
      }, [font, size, items, PAIRS[pair]]);
      const png = PNG.sync.read(await page.screenshot({ clip }));
      const ink = (x, y) => Math.round((255 * (png.data[(y * png.width + x) * 4 + channel] - bg[channel])) / (fg[channel] - bg[channel]));
      items.forEach(({ c, quarter, x: ox, y: oy }) => {
        const [cx, cy] = [ox - Math.ceil(size / 2), oy - Math.ceil(size * 1.5)];
        let [x0, y0, x1, y1] = [Infinity, Infinity, 0, 0];
        for (let y = cy; y < cy + cell; y++) {
          for (let x = cx; x < cx + cell; x++) {
            if (ink(x, y) === 0) continue;
            [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
          }
        }
        const head = Buffer.alloc(36);
        [pair, font, size, c.codePointAt(0), quarter].forEach((v, i) => head.writeUInt32LE(v, i * 4));
        [x0 - ox, y0 - oy, x1 - x0, y1 - y0].forEach((v, i) => head.writeInt32LE(v, 20 + i * 4));
        const body = Buffer.alloc((x1 - x0) * (y1 - y0));
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) body[(y - y0) * (x1 - x0) + x - x0] = ink(x, y);
        records.push(head, body);
      });
    }
  }
}
writeFileSync('pkg/font/testdata/glyphs.bin', Buffer.concat(records));
console.log(browser.version(), rows.length, 'lines', records.length / 2, 'glyphs');
await browser.close();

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
  await page.setContent(`<meta charset=utf8><style>${faces.join('')}body{margin:0;background:#fff;color:#000}p{position:absolute;margin:0;left:0;top:0;white-space:pre}</style>`);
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

// Each record: font, size, character (u32), quarter-pixel offset, then left, top, width and height
// of the drawn box from the origin pixel (i32) and its ink, 0 to 255. Little endian.
await start();
const records = [];
for (let font = 0; font < FONTS.length; font++) {
  for (const size of SIZES) {
    for (const c of size < 160 ? GLYPHS : GLYPHS.slice(0, 3)) {
      for (const quarter of size < 48 ? [0, 1, 2, 3] : [0, 1]) {
        const origin = [Math.ceil(size / 2), Math.ceil(size * 1.5)];
        const clip = { x: 0, y: 0, width: size * 2 + 4, height: size * 2 + 4 };
        await page.evaluate(([f, s, t, x, y]) => {
          document.body.innerHTML = '';
          const p = document.createElement('p');
          p.style.cssText = `font:${s}px F${f};line-height:normal;left:${x}px`;
          p.textContent = t;
          const mark = document.createElement('i');
          mark.style.cssText = 'display:inline-block;width:0;height:0';
          p.append(mark);
          document.body.append(p);
          p.style.top = `${y - mark.getBoundingClientRect().bottom}px`;
        }, [font, size, c, origin[0] + quarter / 4, origin[1]]);
        const png = PNG.sync.read(await page.screenshot({ clip }));
        const ink = (x, y) => 255 - png.data[(y * png.width + x) * 4];
        let [x0, y0, x1, y1] = [png.width, png.height, 0, 0];
        for (let y = 0; y < png.height; y++) {
          for (let x = 0; x < png.width; x++) {
            if (ink(x, y) === 0) continue;
            [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
          }
        }
        const head = Buffer.alloc(32);
        [font, size, c.codePointAt(0), quarter].forEach((v, i) => head.writeUInt32LE(v, i * 4));
        [x0 - origin[0], y0 - origin[1], x1 - x0, y1 - y0].forEach((v, i) => head.writeInt32LE(v, 16 + i * 4));
        const body = Buffer.alloc((x1 - x0) * (y1 - y0));
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) body[(y - y0) * (x1 - x0) + x - x0] = ink(x, y);
        records.push(head, body);
      }
    }
  }
}
writeFileSync('pkg/font/testdata/glyphs.bin', Buffer.concat(records));
console.log(browser.version(), rows.length, 'lines', records.length / 2, 'glyphs');
await browser.close();

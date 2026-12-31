// Records ligatures in Chromium, for reference_tests.blood and ligature_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_ligatures.mjs fonts.json      (see ligature_fonts.py, from the repository root)
//
// Prints what the fonts of fonts.json show, and writes ligatures.tsv: PT Serif, 400 or 700, the font
// size, the language, the width and then the start of each letter in 1/64 px, the glyph ids and the text.
// Chromium gives the letters of a ligature equal parts of it, or all of it to the first one.
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');
const { harfbuzz, fonts } = JSON.parse(readFileSync(process.argv[2]));
const TEXTS = ['office fi fl ffi ffl ff fj', 'Tfi fi. fi” fi, (fi) fi-n fiT Afla', 'find first: flow, waffle, shuffle', 'fifififlfi', 'f i of fice FI', 'ﬁ fi', 'о fi Б fl'];

const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1'] });
const page = await browser.newPage();
await page.setContent('<html lang="en"><body>');
const widths = await page.evaluate(async (fonts) => {
  for (const [i, f] of fonts.entries()) document.fonts.add(await new FontFace(`f${i}`, `url(data:font/ttf;base64,${f.font})`).load());
  return fonts.map((f, i) => {
    const span = document.createElement('span');
    span.style.cssText = `position:absolute;white-space:pre;font:100px f${i}`;
    span.textContent = f.text;
    document.body.append(span);
    const width = Math.round(span.getBoundingClientRect().width * 10);
    span.remove();
    return width;
  });
}, fonts);
console.log(`Chromium ${browser.version()}, HarfBuzz ${harfbuzz}, ${fonts.length} fonts`);
const pairs = fonts.filter((f) => f.text === 'ab');
console.log(`${pairs.length} pairs of features. Lookup 1 goes first in: ${pairs.filter((f, i) => widths[i] !== pairs[0].harfbuzz).map((f) => f.name).join(', ')}`);
for (const [i, f] of fonts.entries()) {
  if (widths[i] !== f.harfbuzz) console.log(`${f.name}: ${widths[i]}, in HarfBuzz ${f.harfbuzz}`);
  else if (f.text !== 'ab') console.log(`${f.name}: ${f.text} gives ${f.glyphs}, ${widths[i]}`);
}

const start = (font, lang) => page.setContent(`<html lang="${lang}"><meta charset=utf8><style>@font-face{font-family:F;src:url(data:font/ttf;base64,${font})}p{position:absolute;margin:0;left:0;top:0;white-space:pre}</style><body>`);
// PDF output names glyphs by their id in the font.
async function glyphIds(text) {
  await page.evaluate((t) => {
    const p = document.createElement('p');
    p.style.font = '16px F';
    p.textContent = t;
    document.body.replaceChildren(p);
    return document.fonts.load('16px F');
  }, text);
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
}
const rows = [];
for (const [weight, file] of [[400, 'Regular'], [700, 'Bold']]) {
  const font = readFileSync(`fixtures/fonts/ptserif/PT_Serif-Web-${file}.ttf`, 'base64');
  for (const lang of ['en', 'tr', 'ro']) {
    await start(font, lang);
    for (const text of lang === 'en' ? TEXTS : ['fikir filiz office']) {
      const ids = await glyphIds(text);
      for (const size of [13, 16, 60, 300]) {
        const x = await page.evaluate(([t, s]) => {
          const p = document.createElement('p');
          p.style.font = `${s}px F`;
          p.textContent = t;
          document.body.replaceChildren(p);
          const range = document.createRange();
          return [p.getBoundingClientRect().width, ...[...t].map((_, k) => {
            range.setStart(p.firstChild, k);
            range.setEnd(p.firstChild, k + 1);
            return range.getBoundingClientRect().left;
          })].map((v) => Math.round(v * 64));
        }, [text, size]);
        rows.push([weight, size, lang, x[0], x.slice(1).join(' '), ids.join(' '), text].join('\t'));
      }
    }
  }
}
writeFileSync('pkg/font/testdata/ligatures.tsv', rows.join('\n') + '\n');
await browser.close();

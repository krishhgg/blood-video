// Asks Chromium which OpenType features change text by default, and which CSS turns them off.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_features.mjs fonts.json      (see feature_fonts.py)
//
// Prints the lists that layout_table.blood holds.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');
const { harfbuzz, texts, fonts } = JSON.parse(readFileSync(process.argv[2]));
const STYLES = {
  'default': '',
  'font-kerning: none': 'font-kerning:none',
  'font-variant-ligatures: none': 'font-variant-ligatures:none',
  'font-variant-ligatures: no-common-ligatures': 'font-variant-ligatures:no-common-ligatures',
  'letter-spacing: 1px': 'letter-spacing:1px',
};

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<body>');
// widths[style][font][text], without the letter spacing.
const widths = await page.evaluate(async ([fonts, styles, texts]) => {
  for (const [i, f] of fonts.entries()) document.fonts.add(await new FontFace(`f${i}`, `url(data:font/ttf;base64,${f.font})`).load());
  return styles.map((style) => fonts.map((_, i) => texts.map((text) => {
    const span = document.createElement('span');
    span.style.cssText = `position:absolute;white-space:pre;font:1000px f${i};${style}`;
    span.textContent = text;
    document.body.append(span);
    const width = Math.round(span.getBoundingClientRect().width);
    span.remove();
    return width - (style.startsWith('letter') ? text.length : 0);
  })));
}, [fonts, Object.values(STYLES), [...texts, 'БB', 'ΑB']]);
console.log(`Chromium ${browser.version()}, HarfBuzz ${harfbuzz}`);
await browser.close();

const [normal, ...styled] = widths;
const say = (what, test) => {
  for (const table of ['GSUB', 'GPOS']) {
    const tags = fonts.flatMap((f, i) => (f.table === table && test(f, i) ? [f.tag] : []));
    console.log(`${what}, ${table}: ${tags.join(' ') || 'none'}`);
  }
};
say('on', (_, i) => normal[i][0] !== 200);
say('on only at a fraction slash', (_, i) => normal[i][0] === 200 && normal[i][2] !== 300);
say('other in Cyrillic or Greek', (_, i) => normal[i][3] !== normal[i][0] || normal[i][4] !== normal[i][0]);
say('other in HarfBuzz', (f, i) => f.harfbuzz.some((w, k) => w !== normal[i][k]));
Object.keys(STYLES).slice(1).forEach((name, s) => say(`off with ${name}`, (_, i) => styled[s][i].some((w, k) => w !== normal[i][k])));

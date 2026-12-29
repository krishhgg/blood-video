// Finds which OpenType language systems Chromium looks for, for each language tag. The result is
// the table in language.blood.
//
//   curl -sLo tags.html https://learn.microsoft.com/en-us/typography/opentype/spec/languagetags
//   pip install fonttools==4.63.0
//   python3 pkg/font/testdata/languages_font.py tags.html fonts.json
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_languages.mjs fonts.json
//
// Run it with LANG=C. A tag that is empty stands for no `lang` attribute, and there Chromium uses the
// language it runs in.
//
// Prints one entry per tag, such as mo=MOL/ROM: the system that wins, then the others that count
// if the font lacks it. For three systems it does not tell the order of the last two.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { systems, all, single } = JSON.parse(readFileSync(process.argv[2]));

const letters = [...'abcdefghijklmnopqrstuvwxyz'];
const tags = letters.flatMap((a) => letters.map((b) => a + b));
tags.push('', 'und', 'ron', 'ro-RO', 'ro-MD', 'ro-Latn-MD', 'mo-MD', 'ga-Latg', 'sr-Latn', 'sr-Cyrl', 'pt-BR', 'en-US', 'el-polyton', 'en-fonipa');

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><style>span{position:absolute;font:100px/1 all}</style><body>');
// Each system turns "A" into a glyph with a width of its own.
const found = await page.evaluate(async ([list, every, one]) => {
  const add = async (name, data) => document.fonts.add(await new FontFace(name, `url(data:font/ttf;base64,${data})`).load());
  await add('all', every);
  const spans = list.map((lang) => {
    const e = document.createElement('span');
    e.lang = lang;
    e.textContent = 'A';
    document.body.append(e);
    return e;
  });
  const width = (e) => Math.round(e.getBoundingClientRect().width);
  const out = spans.map((e) => (width(e) > 1 ? [width(e) - 2] : []));
  for (let i = 0; i < one.length; i++) {
    await add(`one${i}`, one[i]);
    for (const e of spans) e.style.fontFamily = `one${i}`;
    spans.forEach((e, k) => { if (width(e) > 1 && !out[k].includes(i)) out[k].push(i); });
  }
  return out;
}, [tags, all, single]);
console.log(browser.version());
tags.forEach((tag, i) => { if (found[i].length > 0 || tag.length !== 2) console.log(`${tag}=${found[i].map((k) => systems[k]).join('/')}`); });
await browser.close();

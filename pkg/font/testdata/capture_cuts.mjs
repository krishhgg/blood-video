// Records where Chromium cuts texts with `·`, U+202F, U+02CD and U+0375, and which rules it takes, for cut_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_cuts.mjs      (from the repository root)
//
// Writes cuts.tsv: the characters of the text in hex, then for each font of cuts_font.py the kerning after
// each character in 1/1000 em, where 0 is a cut or the end.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');

const [DOT, NARROW, MACRON, NUMERAL, EURO, RUBLE, DASH] = ['\u00b7', '\u202f', '\u02cd', '\u0375', '\u20ac', '\u20bd', '\u2013'];
const LETTERS = ['a', '\u0430', '\u03b1'];
const texts = new Set(['\u0430 1\u202f000 \u20bd', '\u0430 1\u202f000\u202f000 \u20bd \u0430', '1\u202f000 \u20bd \u0430', '\u0430 \u00b7 \u0430', '1\u00b7\u202f1', '1\u02cd\u202f1', '\u02cd1', '\u20ac\u02cd', '\u20ac\u00b71', '\u202f(\u0430)a', '\u00b7(\u0430)a', '\u00b7(\u0430)\u03b1', '\u02cd(\u0430)a']);
// All texts of up to three characters.
let last = [''];
for (let n = 0; n < 3; n++) {
  last = last.flatMap((t) => [...LETTERS, '1', DOT, NARROW, MACRON, NUMERAL].map((c) => t + c));
  for (const t of last) texts.add(t);
}
// Longer ones by chance, the same in each run.
let seed = 7;
const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length];
while (texts.size < 1204) {
  let t = '';
  for (let n = 4 + pick([0, 1, 2, 3, 4, 5, 6]); n > 0; n--) t += pick([...LETTERS, '\u0430', '1', '0', ' ', '(', ')', ',', EURO, RUBLE, DASH, DOT, DOT, NARROW, NARROW, MACRON, NUMERAL, '(', ')']);
  if (t === t.trim()) texts.add(t);
}
const list = [...texts];

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const columns = [];
for (const name of ['usual', 'latin', 'mong', 'copt', 'lisu']) {
  const page = await browser.newPage();
  const file = readFileSync(`pkg/font/testdata/cuts_${name}.ttf`).toString('base64');
  await page.setContent(`<style>@font-face{font-family:T;src:url(data:font/ttf;base64,${file})}div{font:100px/1 T;white-space:pre;position:absolute}</style><body></body>`);
  if ((await page.evaluate(() => document.fonts.load('20px T'))).length !== 1) throw new Error(name);
  columns.push(await page.evaluate((texts) => texts.map((text) => {
    const div = document.createElement('div');
    div.textContent = text;
    document.body.append(div);
    const range = document.createRange();
    const out = [...text].map((_, i) => {
      range.setStart(div.firstChild, i);
      range.setEnd(div.firstChild, i + 1);
      return Math.round((100 - range.getBoundingClientRect().width) * 10);
    });
    div.remove();
    return out.join();
  }), list));
  await page.close();
}
const rows = list.map((t, i) => [[...t].map((c) => c.codePointAt(0).toString(16)).join(' '), ...columns.map((c) => c[i])].join('\t'));
writeFileSync('pkg/font/testdata/cuts.tsv', `${rows.join('\n')}\n`);
console.log(browser.version(), process.arch, rows.length, 'rows');
await browser.close();

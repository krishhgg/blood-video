// Records how many open brackets Chromium remembers, for cut_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_brackets.mjs      (from the repository root)
//
// Writes brackets.tsv: a text, and a letter for each of its characters: L, C or G if the kerning after it is that
// for Latin, Cyrillic or Greek, D for the default rules, and - for none, at a cut or at the end.
// The font is cuts_brackets.ttf of cuts_font.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');

const LETTERS = ['a', '\u0430', '\u03b1'];
const PAIRS = ['()', '[]', '{}', '\u2045\u2046', '\u207d\u207e', '\u208d\u208e'];
const texts = new Set();
// A bracket after a Latin letter, then n other ones, a Cyrillic letter, and the closing one of the first.
// Without other brackets, the first and the third text are the same, so these are 212 texts and not 213.
for (let n = 0; n <= 70; n++) {
  texts.add(`a[${'('.repeat(n)}\u0430],`);
  texts.add(`a(${'[{'.repeat(n).slice(0, n)}\u0430),`);
  // Pairs that are closed again.
  texts.add(`a[${'()'.repeat(n)}\u0430],`);
}
// By chance, the same in each run.
let seed = 32;
const pick = (list) => list[(seed = (seed * 48271) % 2147483647) % list.length];
const some = (from, to) => pick(Array.from({ length: to - from + 1 }, (_, i) => from + i));
while (texts.size < 513) {
  // One kind of bracket is rare, and 20 to 45 others follow each. Only few of those are closed.
  const rare = pick(PAIRS);
  const others = PAIRS.filter((p) => p !== rare);
  const often = [pick(others), pick(others)];
  let text = '';
  for (let parts = some(1, 2); parts > 0; parts--) {
    text += pick(LETTERS) + rare[0];
    for (let n = some(20, 45); n > 0; n--) text += pick(often)[0] + pick(['', '', '', '', '', '', '', ',', ...LETTERS]);
    if (some(1, 4) === 1) text += pick(often)[1];
  }
  texts.add(`${text}${pick(LETTERS)}${rare[1]},${rare[1]},`);
}
const list = [...texts];

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const page = await browser.newPage();
const file = readFileSync('pkg/font/testdata/cuts_brackets.ttf').toString('base64');
await page.setContent(`<style>@font-face{font-family:T;src:url(data:font/ttf;base64,${file})}div{font:100px/1 T;white-space:pre;position:absolute}</style><body></body>`);
if ((await page.evaluate(() => document.fonts.load('20px T'))).length !== 1) throw new Error('the font did not load');
const rows = await page.evaluate((texts) => texts.map((text) => {
  const div = document.createElement('div');
  div.textContent = text;
  document.body.append(div);
  const range = document.createRange();
  const out = [...text].map((_, i) => {
    range.setStart(div.firstChild, i);
    range.setEnd(div.firstChild, i + 1);
    const kerning = Math.round((100 - range.getBoundingClientRect().width) * 10);
    return { 0: '-', 10: 'D', 20: 'L', 40: 'C', 80: 'G' }[kerning] ?? '?';
  });
  div.remove();
  return `${text}\t${out.join('')}`;
}), list);
writeFileSync('pkg/font/testdata/brackets.tsv', `${rows.join('\n')}\n`);
console.log(browser.version(), process.arch, rows.length, 'rows');
await browser.close();

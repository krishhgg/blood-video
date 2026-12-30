// Records where Chromium cuts texts with `·`, U+202F, U+02CD and U+0375, and which rules it takes, for cut_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_cuts.mjs      (from the repository root)
//
// Writes cuts.tsv: the characters of the text in hex, then for each font of cuts_font.py the kerning after
// each character in 1/1000 em, where 0 is a cut or the end.
// Writes accents.tsv: the same for texts with marks and the accents_*.ttf, with the sum for each character and
// its marks. The width of a line break is not counted.
// Writes ranges.tsv: the letters of ranges.ttf, each with the kerning between it and 'z' in 1/1000 em.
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

const MARKS = ['\u0300', '\u0301', '\u0302', '\u0304', '\u0308', '\u030b'];
const accents = new Set(MARKS.flatMap((m) => ['1', '(', EURO, DOT, NARROW, ' ', ''].map((c) => `${c}${m}`)));
for (const m of MARKS) for (const l of LETTERS) for (const c of [' ', '1', '(', DOT]) for (const t of [`${l}${c}${m}`, `${c}${m}${l}`, `${l}${c}${m}1`, `${l}${c}${m}${l}`, `${l}${m}${c}`, `${l}1${c}${m}`]) accents.add(t);
for (const m of MARKS) for (const n of [...MARKS, '\u0327']) for (const t of [`1${m}${n}`, `1${m}1${n}`, `1${m}1${n}1`, `\u03b1 ${m} ${n}`, `\u0430 ${m} ${n}`, `a ${m} ${n}`]) accents.add(t);
while (accents.size < 1400) {
  let t = '';
  for (let n = 3 + pick([0, 1, 2, 3, 4, 5]); n > 0; n--) t += pick([...LETTERS, '1', '1', ' ', '(', ')', ',', EURO, DOT, NARROW]) + pick(['', '', '', ...MARKS, ...MARKS, '\u0327']);
  if (t === t.trim()) accents.add(t);
}
// Texts that start with a mark.
for (const m of [...MARKS, '\u0327']) for (const a of [...LETTERS, '1', ' ', '(', ')', DOT, NARROW]) {
  for (const t of ['', '1', ...LETTERS, NARROW]) accents.add(`${m}${a}${t}`);
  accents.add(`${m}\u0301${a}`).add(`\u0301${a}${m}\u0430`);
}
// Brackets that close in another stretch than they open in.
for (const a of ['a', '\u03b1', NARROW]) for (const b of ['a', '\u0430', NARROW]) for (const m of ['\u0301', '\u0302', '\u0308']) for (const t of [' a', '1 \u0430']) accents.add(`(${a} ${b} \u03b1)${m}${t}`);
while (accents.size < 2500) {
  let t = '';
  for (let n = 5 + pick([0, 1, 2, 3, 4, 5, 6, 7]); n > 0; n--) t += pick(['(', ')', '(', ')', '[', ']', ...LETTERS, ...LETTERS, ' ', '1', DOT, NARROW]) + pick(['', '', '', ...MARKS]);
  accents.add(t);
}
// Several lines.
while (accents.size < 2800) {
  let t = pick(['', '', ...MARKS]);
  for (let n = 3 + pick([0, 1, 2, 3, 4]); n > 0; n--) t += pick(['\n', '\n', '(', ')', ...LETTERS, ...LETTERS, ' ', ' ', '1', NARROW]) + pick(['', '', ...MARKS]);
  if (t.includes('\n')) accents.add(t);
}
const marked = [...accents];
const sums = [];
for (const name of ['usual', 'latin', 'cher', 'armn', 'copt', 'all']) {
  const page = await browser.newPage();
  const file = readFileSync(`pkg/font/testdata/accents_${name}.ttf`).toString('base64');
  await page.setContent(`<style>@font-face{font-family:T;src:url(data:font/ttf;base64,${file})}div{font:100px/1 T;white-space:pre;position:absolute}</style><body></body>`);
  if ((await page.evaluate(() => document.fonts.load('20px T'))).length !== 1) throw new Error(name);
  sums.push(await page.evaluate((texts) => texts.map((text) => {
    const div = document.createElement('div');
    div.textContent = text;
    document.body.append(div);
    const range = document.createRange();
    let at = 0;
    const out = text.match(/^[\u0300-\u036f]+|[^\u0300-\u036f][\u0300-\u036f]*/g).map((part) => {
      range.setStart(div.firstChild, at);
      range.setEnd(div.firstChild, (at += part.length));
      const width = [...range.getClientRects()].reduce((sum, r) => sum + r.width, 0);
      return Math.round((300 * part.replace('\n', '').length - width) * 10);
    });
    div.remove();
    return out.join();
  }), marked));
  await page.close();
}
const lines = marked.map((t, i) => [[...t].map((c) => c.codePointAt(0).toString(16)).join(' '), ...sums.map((c) => c[i])].join('\t'));
writeFileSync('pkg/font/testdata/accents.tsv', `${lines.join('\n')}\n`);

const page = await browser.newPage();
await page.setContent(`<style>@font-face{font-family:T;src:url(data:font/ttf;base64,${readFileSync('pkg/font/testdata/ranges.ttf').toString('base64')})}span{font:100px/1 T}</style><body></body>`);
if ((await page.evaluate(() => document.fonts.load('20px T'))).length !== 1) throw new Error('ranges');
const ranges = await page.evaluate(() => [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdef'].map((c) => {
  const span = document.createElement('span');
  span.textContent = `${c}z`;
  document.body.append(span);
  return [c, Math.round((200 - span.getBoundingClientRect().width) * 10)].join('\t');
}));
writeFileSync('pkg/font/testdata/ranges.tsv', `${ranges.join('\n')}\n`);
console.log(browser.version(), process.arch, rows.length, 'rows,', lines.length, 'with marks');
await browser.close();

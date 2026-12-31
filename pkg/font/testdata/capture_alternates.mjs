// Records what Chromium does with the rules of alternates_font.py, for alternates_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_alternates.mjs > pkg/font/testdata/alternates.tsv      (from the repository root)
//
// Prints the texts to PDF, which names each glyph and its place. Each line: size, style, the text with `/` where another
// element begins, its width in the page in 1/64 px, and for each glyph its id and place in 1/1000 px from the start of the
// text, y down. The style is `-` or what else the CSS says. Every second element is red.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';

const { chromium } = createRequire(process.cwd() + '/')('playwright');

const [ROWS, CELL_X, CELL_Y, LEFT, TOP] = [63, 1000, 300, 200, 100];
const file = readFileSync('pkg/font/testdata/compose_alternates.ttf');

// The page is the only stream with many places of text.
const content = (pdf) => {
  let best = '';
  for (let at = pdf.indexOf('stream\n'); at >= 0; at = pdf.indexOf('stream\n', at + 7)) {
    if (pdf.toString('latin1', at - 3, at) === 'end') continue;
    try {
      const text = inflateSync(pdf.subarray(at + 7, pdf.indexOf('endstream', at))).toString('latin1');
      if (text.includes('BT') && text.length > best.length) best = text;
    } catch { /* not compressed */ }
  }
  return best;
};
const at = {};
for (let i = 0; i < file.readUInt16BE(4); i++) at[file.toString('latin1', 12 + 16 * i, 16 + 16 * i)] = file.readUInt32BE(20 + 16 * i);
const advance = (id) => file.readUInt16BE(at.hmtx + 4 * id) / file.readUInt16BE(at.head + 18);
const places = (pdf, count, size) => {
  const out = Array.from({ length: count }, () => []);
  let [x, y, pen, base] = [0, 0, 0, null];
  for (const m of content(pdf).matchAll(/1 0 0 -1 (\S+) (\S+) Tm|(\S+) (\S+) Td|<([0-9A-F]+)> Tj|\] ?TJ/g)) {
    if (m[1]) {
      [x, y] = [+m[1], +m[2]];
      base ??= y;
      pen = x;
    } else if (m[3]) {
      x += +m[3];
      y -= +m[4];
      pen = x;
    } else if (m[5]) {
      for (let i = 0; i < m[5].length; i += 4) {
        const id = parseInt(m[5].slice(i, i + 4), 16);
        const [column, row] = [Math.floor((pen - LEFT + 300) / CELL_X), Math.floor((y - base + 200) / CELL_Y)];
        out[column * ROWS + row].push([id, pen - LEFT - column * CELL_X, y - base - row * CELL_Y].map((v, n) => Math.round(n === 0 ? v : v * 1000) || 0).join());
        pen += advance(id) * size;
      }
    } else throw new Error('another way to write text');
  }
  return out;
};

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const record = async (size, texts, style = '-') => {
  // A page has room for 1,197 texts.
  if (texts.length > 1190) {
    await record(size, texts.slice(0, 1190), style);
    return record(size, texts.slice(1190), style);
  }
  const page = await browser.newPage();
  await page.setContent(`<style>@page{margin:0;size:19200px 19200px}@font-face{font-family:T;src:url(data:font/ttf;base64,${file.toString('base64')})}
    body{margin:0}div{position:absolute;white-space:pre;font:${size}px/1 T;font-synthesis:none;${style === '-' ? '' : style}}span:nth-child(2n){color:#f00}</style><body></body>`);
  await page.evaluate(() => document.fonts.load('20px T'));
  const widths = await page.evaluate(([texts, rows, cx, cy, left, top]) => texts.map((text, i) => {
    const div = document.createElement('div');
    div.style.left = `${Math.floor(i / rows) * cx + left}px`;
    div.style.top = `${(i % rows) * cy + top}px`;
    for (const part of text.split('/')) {
      const span = document.createElement('span');
      span.textContent = part;
      div.append(span);
    }
    document.body.append(div);
    return div.getBoundingClientRect().width * 64;
  }), [texts, ROWS, CELL_X, CELL_Y, LEFT, TOP]);
  const found = places(await page.pdf({ width: '19200px', height: '19200px', preferCSSPageSize: true }), texts.length, size);
  texts.forEach((text, i) => console.log([size, style, text, widths[i], found[i].join(' ')].join('\t')));
  await page.close();
};
const all = (letters, most, least = 1) => {
  let [out, last] = [[], ['']];
  for (let n = 1; n <= most; n++) {
    last = last.flatMap((t) => letters.map((c) => t + c));
    if (n >= least) out = [...out, ...last];
  }
  return out;
};
// The same text with an element that begins at each place.
const split = (texts) => texts.flatMap((t) => [...t].slice(1).map((_, i) => [...t.slice(0, i + 1), '/', ...t.slice(i + 1)].join('')));

const STYLES = ['font-variant-ligatures:none', 'font-variant-ligatures:no-common-ligatures', 'font-variant-ligatures:no-contextual', 'font-kerning:none', 'letter-spacing:7px', 'letter-spacing:-7px'];
const NEAR = all(['a', 'b', 'c', 'x', 'y', ' '], 4).filter((t) => t.trim() === t);
const FAR = ['zaaa', 'zaa', 'zaaaa', 'zaabx', 'zzaaa', 'bzaaa', 'zaaa y', 'cd', 'acd', 'cdx', 'yc d', 'ycd', 'x yc', 'bx y', 'bx yc', 'y y y', 'abxc', 'abx y', 'ababx', 'abxabx'];
await record(100, [...NEAR, ...FAR]);
await record(13.3, split([...FAR, 'bx', 'bxc', 'x y', 'y y', 'yc', 'abx']));
for (const style of STYLES) await record(48.7, [...all(['a', 'b', 'c', 'x', 'y'], 2), ...FAR], style);
await browser.close();

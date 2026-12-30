// Records where Chromium puts the marks of marks_font.py, for marks_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_marks.mjs      (from the repository root)
//
// Prints the texts to PDF, which names each glyph and its place. Writes marks.tsv: font, size, weight, the
// characters of the text in hex, its width in the page in 1/64 px, and for each glyph its id and place in
// 1/1000 px from the start of the text, y down.
// Writes marks_damage.tsv: font, weight, its GDEF and GPOS in hex, then the same from the characters on, at
// 100 px. `-` is the font's own table, `none` a font without it, and `refused` one that does not load.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');

const ROWS = 64;
const [CELL_X, CELL_Y, LEFT, TOP] = [800, 300, 200, 100];
const data = (name) => readFileSync(`pkg/font/testdata/marks_${name}.ttf`);

// The advances of a font, at 1 px.
const advances = (file) => {
  const at = {};
  for (let i = 0; i < file.readUInt16BE(4); i++) at[file.toString('latin1', 12 + 16 * i, 16 + 16 * i)] = file.readUInt32BE(20 + 16 * i);
  const count = file.readUInt16BE(at.hhea + 34);
  return (id) => file.readUInt16BE(at.hmtx + 4 * Math.min(id, count - 1)) / file.readUInt16BE(at.head + 18);
};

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

const places = (pdf, count, size, advance, digits) => {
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
      for (let i = 0; i < m[5].length; i += digits) {
        const id = parseInt(m[5].slice(i, i + digits), 16);
        const [column, row] = [Math.floor((pen - LEFT + 300) / CELL_X), Math.floor((y - base + 200) / CELL_Y)];
        const place = [pen - LEFT - column * CELL_X, y - base - row * CELL_Y];
        out[column * ROWS + row].push([id, ...place.map((v) => Math.round(v * 1000) || 0)].join());
        pen += advance(id) * size;
      }
    } else throw new Error('another way to write text');
  }
  return out;
};

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const rows = [];
const record = async (name, size, weight, texts, file = data(name), put = (row) => rows.push([name, size, weight, ...row].join('\t'))) => {
  const page = await browser.newPage();
  await page.setContent(`<style>@page{margin:0;size:19200px 19200px}@font-face{font-family:T;font-weight:1 1000;src:url(data:font/ttf;base64,${file.toString('base64')})}
    body{margin:0}span{position:absolute;white-space:pre;font:${weight} ${size}px/1 T;font-synthesis:none}</style><body></body>`);
  const loads = await page.evaluate(() => document.fonts.load('20px T').then((l) => l.length === 1, () => false));
  if (!loads) {
    put(['refused']);
    await page.close();
    return;
  }
  const widths = await page.evaluate(([texts, rows, cx, cy, left, top]) => texts.map((text, i) => {
    const span = document.createElement('span');
    span.style.left = `${Math.floor(i / rows) * cx + left}px`;
    span.style.top = `${(i % rows) * cy + top}px`;
    span.textContent = text;
    document.body.append(span);
    return span.getBoundingClientRect().width * 64;
  }), [texts, ROWS, CELL_X, CELL_Y, LEFT, TOP]);
  const pdf = await page.pdf({ width: '19200px', height: '19200px', preferCSSPageSize: true });
  // Fonts with an axis are written another way, with one byte for a glyph.
  const found = places(pdf, texts.length, size, advances(file), name === 'weight' ? 2 : 4);
  texts.forEach((text, i) => put([[...text].map((c) => c.codePointAt(0).toString(16)).join(' '), widths[i], found[i].join(' ')]));
  await page.close();
};
const all = (letters, most) => {
  let [out, last] = [[], ['']];
  for (let n = 0; n < most; n++) {
    last = last.flatMap((t) => letters.map((c) => t + c));
    out = [...out, ...last];
  }
  return out;
};

// A text that starts with a letter sets the baseline, so 'a' comes first.
const TEXTS = [...all(['a', 'b', '\u0301', '\u0304', '\u0327'], 3), ...['x\u0301', 'ax\u0301', 'x\u0301b', 'xb\u0301', 'bx\u0304', 'a\u0315', 'a\u0315a', 'a\u0334\u0301',
  'a\u0334b', '\u0192\u0301', '\u0192\u0327', '\u0192\u0301\u0304a', 'a\u0308\u0304b', 'a\u0304\u0301\u0308b', 'a\u0323\u0327\u0301', 'b\u0323a', 'b\u0315\u0304', 'a\u0315\u0308',
  'a \u0301b', 'a\u0301\u0308\u0304', 'b\u0301a\u0304b', '\u0304\u0301a', 'a\u0304\u0334b', 'a\u0301\u0315\u0304', 'x\u0301\u0304']];
for (const name of ['plain', 'skip', 'set', 'class', 'silent', 'mixed', 'odd', 'none', 'old', 'empty']) await record(name, 100, 400, TEXTS);
for (const size of [13.3, 48.7]) await record('plain', size, 400, TEXTS.slice(0, 60));
for (const weight of [144, 200, 271, 400, 401, 617, 755, 912]) await record('weight', 100, weight, TEXTS.slice(5, 60));
const PARTS = ['a', '\u00e4', '\u1ea1', '\u0101', '\u01df', '\u0308', '\u0323', '\u0304', '\u0301'];
await record('all', 100, 400, all(PARTS, 3));
await record('some', 100, 400, all(PARTS, 2));
await record('few', 100, 400, ['a', '\u00e4', '\u01df', '\u00e4\u0304', '\u01df\u0304', '\u00e4\u0304\u0304', 'a\u0304', '\u00e4\u0301', '\u01df\u0301', '\u00e4a\u0304']);
writeFileSync('pkg/font/testdata/marks.tsv', `${rows.join('\n')}\n`);

// Tables made by hand. Glyph 2 is 'a', 3 'b', 6 U+0301 and 7 U+0304.
const w = (...v) => Buffer.from(v.flatMap((x) => [(x >> 8) & 255, x & 255]));
const gpos = (lookups) => {
  const features = lookups.map(([tag]) => tag);
  const script = Buffer.concat([w(1), Buffer.from('DFLT'), w(8), w(4, 0), w(0, 0xffff, features.length, ...features.keys())]);
  const list = Buffer.concat([w(features.length), ...features.map((tag, i) => Buffer.concat([Buffer.from(tag), w(2 + 6 * features.length + 6 * i)])), ...features.map((_, i) => w(0, 1, i))]);
  let at = 2 + 2 * lookups.length;
  const bodies = lookups.map(([, kind, flags, set, sub]) => Buffer.concat([flags & 16 ? w(kind, flags, 1, 10, set) : w(kind, flags, 1, 8), sub]));
  const offsets = bodies.map((b) => (at += b.length) - b.length);
  return Buffer.concat([w(1, 0, 10, 10 + script.length, 10 + script.length + list.length), script, list, w(lookups.length, ...offsets), ...bodies]);
};
const PAIR = w(1, 12, 4, 0, 1, 18, 1, 1, 2, 1, 3, -80);
// U+0301 and U+0304 on one glyph. Its anchor is the last thing in the table, or that of U+0301.
const onto = (base, anchor, isMark = false) => {
  const covers = [w(1, 2, 6, 7), w(1, 1, base)];
  return isMark
    ? Buffer.concat([w(1, 12, 20, 1, 36, 26), ...covers, w(1, 4, 1, 200, 540), w(2, 0, 16, 0, 10, 1, -105, 563), anchor])
    : Buffer.concat([w(1, 12, 20, 1, 26, 48), ...covers, w(2, 0, 10, 0, 16, 1, -100, 560, 1, -105, 563), w(1, 4), anchor]);
};
const rebuild = (file, changes) => {
  const parts = [];
  for (let i = 0; i < file.readUInt16BE(4); i++) {
    const row = 12 + 16 * i;
    const tag = file.toString('latin1', row, row + 4);
    parts.push([tag, tag in changes ? changes[tag] : file.subarray(file.readUInt32BE(row + 8), file.readUInt32BE(row + 8) + file.readUInt32BE(row + 12))]);
  }
  const kept = parts.filter(([, body]) => body);
  let at = 12 + 16 * kept.length;
  const head = [Buffer.concat([file.subarray(0, 4), w(kept.length, 0, 0, 0)])];
  const bodies = [];
  for (const [tag, body] of kept) {
    const row = Buffer.alloc(16);
    row.write(tag, 'latin1');
    row.writeUInt32BE(at, 8);
    row.writeUInt32BE(body.length, 12);
    head.push(row);
    bodies.push(body, Buffer.alloc(-body.length & 3));
    at += body.length + (-body.length & 3);
  }
  return Buffer.concat([...head, ...bodies]);
};
const damage = [];
const hex = (table) => (table === undefined ? '-' : table === null ? 'none' : table.toString('hex'));
const jobs = [];
const attempt = (name, weight, texts, changes) => jobs.push(() => record(name, 100, weight, texts, rebuild(data(name), changes), (row) => damage.push([name, weight, hex(changes.GDEF), hex(changes.GPOS), ...row].join('\t'))));

// Which marks a lookup passes over, for all that GDEF can say about its set.
const kinds = w(2, 2, 2, 3, 1, 6, 7, 3);
const sets = (...set) => Buffer.concat([w(1, 2, 14, 0, 0, 0, 14 + kinds.length), kinds, w(...set)]);
const definitions = [undefined, null, Buffer.concat([w(1, 0, 12, 0, 0, 0), kinds]), Buffer.concat([w(1, 2, 14, 0, 0, 0, 0), kinds]), sets(1, 1, 0, 8, 1, 1, 6), sets(1, 1, 0, 8, 1, 1, 7), sets(1, 1, 0, 0), sets(1, 0), sets(2, 0), sets(2, 1, 0, 8, 1, 1, 6), sets(0, 0),
  Buffer.concat([w(1, 0, 12, 0, 0, 12 + kinds.length), kinds, w(1, 6, 2, 1, 2)])];
for (const GDEF of definitions) {
  for (const [flags, set] of [[0, 0], [8, 0], [16, 0], [16, 1], [16, 0xffff], [0x100, 0], [0x200, 0], [0x110, 0], [0x210, 1]]) {
    const GPOS = gpos([['kern', 2, flags, set, PAIR], ['mkmk', 6, flags, set, onto(6, w(1, -95, 700))], ['mark', 4, 0, 0, onto(2, w(1, 200, 540))]]);
    attempt('plain', 400, ['a\u0301b', 'a\u0304b', 'a\u0301\u0304b', 'a\u0301\u0301b', 'ab'], GDEF === undefined ? { GPOS } : { GDEF, GPOS });
  }
}
// Anchors that end too early, or whose changes by weight lie outside of the table.
const ends = [w(1, 200, 540), w(1, 200, 540).subarray(0, 5), w(2, 200, 540), w(2, 200, 540, 0).subarray(0, 7), w(2, 200, 540, 0), w(2, 200, 540, 500), w(3, 200, 540), w(3, 200, 540, 0), w(3, 200, 540, 0, 0).subarray(0, 9), w(3, 200, 540, 0, 0),
  w(3, 200, 540, 10, 0, 0, 0, 0x8000), w(3, 200, 540, 10, 0, 0, 0, 0x8000).subarray(0, 15), w(3, 200, 540, 10, 0, 0, 0), w(3, 200, 540, 10, 0), w(3, 200, 540, 500, 0), w(3, 200, 540, 0, 500), w(3, 200, 540, 0, 0xfff0),
  w(3, 200, 540, 10, 0, 90, 100, 1, 0), w(3, 200, 540, 10, 0, 90, 100, 1), w(3, 200, 540, 10, 0, 0, 0, 7), w(3, 200, 540, 10, 0, 9, 9, 0x8000), w(4, 200, 540), w(0, 200, 540)];
for (const anchor of ends) {
  for (const isMark of [false, true]) {
    const GPOS = gpos([['kern', 2, 0, 0, PAIR], ['mark', 4, 0, 0, onto(2, anchor, isMark)]]);
    for (const [name, weight] of [['plain', 400], ['weight', 400], ['weight', 617]]) attempt(name, weight, ['a\u0301b', 'a\u0304', 'ab'], { GPOS });
  }
}
await Promise.all([0, 1, 2, 3].map(async () => { while (jobs.length) await jobs.shift()(); }));
writeFileSync('pkg/font/testdata/marks_damage.tsv', `${damage.sort().join('\n')}\n`);
console.log(browser.version(), process.arch, rows.length, 'rows');
await browser.close();

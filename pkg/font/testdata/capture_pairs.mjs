// Records how Chromium sets the fonts of pairs_font.py, for pairs_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_pairs.mjs      (from the repository root)
//
// Writes six files. Widths are in 1/64 px.
// pairs.tsv: font, size, weight and the widths of 'A' with each letter from 'B' to 'P'.
// swaps.tsv: font, weight, and the widths of 'A' and 'B' at 256 px, where a font unit is 1024.
// heights.tsv: font, size, weight, and the ascent and height of a line with `line-height: normal` in px.
// pairs_damage.tsv: a table, one of its bytes and the new value, and the widths at 256 px and weight 617
// of the texts of pairs.tsv, or of 'A' and 'B', or the height of a line of 1000 px. Or `refused`, `healthy`, or `none` as without the table.
// parts_damage.tsv: a font with all parts of GDEF, bytes of GDEF with new values, and the widths as above.
// repeats.tsv: font, size, weight, a pair, and the width of 1024 times this pair.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');

const read = (name) => {
  const file = readFileSync(`pkg/font/testdata/${name}.ttf`);
  const tables = {};
  for (let i = 0; i < file.readUInt16BE(4); i++) {
    const row = 12 + 16 * i;
    const at = file.readUInt32BE(row + 8);
    tables[file.toString('latin1', row, row + 4)] = file.subarray(at, at + file.readUInt32BE(row + 12));
  }
  return tables;
};
// Chromium does not look at the checksums.
const font = (tables) => {
  const names = Object.keys(tables).sort();
  const head = Buffer.alloc(12 + 16 * names.length);
  head.writeUInt32BE(0x10000, 0);
  [names.length, 128, 3, 16 * names.length - 128].forEach((v, i) => head.writeUInt16BE(v, 4 + 2 * i));
  const parts = [head];
  let at = head.length;
  names.forEach((name, i) => {
    head.write(name, 12 + 16 * i, 'latin1');
    head.writeUInt32BE(at, 20 + 16 * i);
    head.writeUInt32BE(tables[name].length, 24 + 16 * i);
    parts.push(tables[name], Buffer.alloc(-tables[name].length & 3));
    at += tables[name].length + (-tables[name].length & 3);
  });
  return Buffer.concat(parts);
};
const changed = (table, at, value) => {
  const out = Buffer.from(table);
  out[at] = value;
  return out;
};

const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--force-color-profile=srgb', '--disable-lcd-text'] });
const page = await browser.newPage();
await page.setContent('<style>body{margin:0;background:#fff}span{position:absolute;white-space:pre;color:#000;font-family:T;font-synthesis:none;line-height:1}</style><body></body>');
const load = (data) => page.evaluate(async (text) => {
  document.fonts.clear();
  const face = new FontFace('T', Uint8Array.from(atob(text), (c) => c.charCodeAt(0)), { weight: '1 1000' });
  try { await face.load(); } catch { return false; }
  document.fonts.add(face);
  return true;
}, data.toString('base64'));
const widths = async (texts, size, weight) => (await page.evaluate(([texts, size, weight]) => {
  document.body.innerHTML = '';
  return texts.map((text) => {
    const span = document.createElement('span');
    span.style.cssText = `font-size:${size}px;font-weight:${weight}`;
    span.textContent = text;
    document.body.append(span);
    return span.getBoundingClientRect().width * 64;
  });
}, [texts, size, weight])).join(',');
const save = (name, rows) => {
  writeFileSync(`pkg/font/testdata/${name}.tsv`, rows.map((r) => r.join('\t')).join('\n') + '\n');
  console.log(name, rows.length, 'rows');
};
const start = async (tables, name) => {
  if (!(await load(font(tables)))) throw new Error(`${name} does not load`);
};

const PAIRS = [...'BCDEFGHIJKLMNOP'].map((c) => `A${c}`);
const pairs = [];
for (const [name, sizes, step] of [['pairs', [256], 7], ['pairs_fine', [250, 48, 16, 13.3], 23]]) {
  await start(read(name), name);
  const weights = new Set([144, 400, 912]);
  for (let w = 130; w < 930; w += step) weights.add(w);
  for (const size of sizes) for (const w of weights) pairs.push([name, size, w, await widths(PAIRS, size, w)]);
}
save('pairs', pairs);

const swaps = [];
const bounds = new Set([100, 144, 145, 300, 399, 400, 401, 450, 527, 528, 529, 591, 592, 593, 617, 655, 656, 657, 755, 912, 1000]);
for (const kind of ['range', 'first', 'both', 'own', 'inverted', 'empty', 'null', 'format', 'axis', 'other', 'removed', 'required', 'version', 'table']) {
  await start(read(`swap_${kind}`), kind);
  for (const w of bounds) swaps.push([kind, w, await widths(['A', 'B'], 256, w)]);
  const { fvar, ...rest } = read(`swap_${kind}`);
  await start(rest, kind);
  swaps.push([kind, 'static', await widths(['A', 'B'], 256, 400)]);
}
save('swaps', swaps);

// How far a line reaches above its baseline, and its height.
const height = async (size, weight) => (await page.evaluate(([size, weight]) => {
  document.body.innerHTML = `<div style="position:absolute;font:${weight} ${size}px T;line-height:normal">A<i style="display:inline-block"></i></div>`;
  const box = document.body.firstChild.getBoundingClientRect();
  return [document.querySelector('i').getBoundingClientRect().bottom - box.top, box.height];
}, [size, weight])).join(',');
const lines = [];
for (const name of ['hhea', 'flag', 'typo', 'win', 'missing']) {
  await start(read(`lines_${name}`), name);
  for (const size of [1000, 4000, 37]) {
    for (const w of [144, 200, 271, 272, 399, 400, 401, 450, 617, 656, 700, 755, 912]) {
      lines.push([name, size, w, await height(size, w)]);
    }
  }
}
save('heights', lines);

const damage = [];
const DAMAGED = [
  ['pairs', 'GDEF', () => widths(PAIRS, 256, 617)],
  ['swap_first', 'GSUB', () => widths(['A', 'B'], 256, 617)],
  ['lines_hhea', 'MVAR', () => height(1000, 617)],
];
for (const [name, tag, measure] of DAMAGED) {
  const whole = read(name);
  await start(whole, name);
  const healthy = await measure();
  const { [tag]: table, ...rest } = whole;
  await start(rest, name);
  const none = await measure();
  const from = tag === 'GSUB' ? table.readUInt32BE(10) : 0;
  for (let at = from; at < table.length; at++) {
    for (const value of new Set([table[at] ^ 0x80, table[at] ^ 0x01, table[at] ^ 0x40, 0xff, 0])) {
      if (value === table[at]) continue;
      const seen = (await load(font({ ...whole, [tag]: changed(table, at, value) }))) ? await measure() : 'refused';
      damage.push([tag, at, value, seen === healthy ? 'healthy' : seen === none ? 'none' : seen]);
    }
  }
}
save('pairs_damage', damage);
// All parts of GDEF.
const parts = [];
for (const name of ['pairs_full', 'pairs_ranges']) {
  const whole = read(name);
  const table = whole.GDEF;
  await start(whole, name);
  const healthy = await widths(PAIRS, 256, 617);
  const { GDEF, ...rest } = whole;
  await start(rest, name);
  const none = await widths(PAIRS, 256, 617);
  const add = async (edits) => {
    const out = Buffer.from(table);
    for (const [at, value] of edits) out[at] = value;
    const seen = (await load(font({ ...whole, GDEF: out }))) ? await widths(PAIRS, 256, 617) : 'refused';
    parts.push([name, edits.map((e) => e.join(':')).join(' '), seen === healthy ? 'healthy' : seen === none ? 'none' : seen]);
  };
  const store = table.readUInt32BE(14);
  for (let at = 0; at < store + 16; at++) {
    for (const value of new Set([table[at] ^ 0x80, table[at] ^ 0x01, table[at] ^ 0x02, table[at] ^ 0x10, 0xff, 0])) if (value !== table[at]) await add([[at, value]]);
  }
  // Whole words, where one byte is not enough.
  const words = (at, ...values) => values.flatMap((v, i) => [[at + 2 * i, (v >> 8) & 255], [at + 2 * i + 1, v & 255]]);
  const [kinds, attach, caret, marks, sets] = [4, 6, 8, 10, 12].map((at) => table.readUInt16BE(at));
  const ligature = caret + table.readUInt16BE(caret + 4);
  const third = ligature + table.readUInt16BE(ligature + 6);
  const cover = attach + table.readUInt16BE(attach);
  // A device table with one adjustment of 2, 4 or 8 bits for each size, which ends near the end of GDEF.
  const device = third + 6;
  const room = (table.length - device - 6) / 2;
  const devices = [1, 2, 3].flatMap((kind) => {
    const each = 16 >> kind;
    return [room * each - each - 1, room * each - each, room * each - 1, room * each, room * each + each].map((last) => words(device, 0, last, kind));
  });
  const cases = [
    ...devices, words(device, 500, 0, 1), words(device, 0, 60000, 0), words(device, 0, 60000, 4), words(device, 0, 60000, 0x8000), words(device, 7, 60000, 3),
    words(attach, 0xfffe, 0), words(attach + 2, 1, 0xfffe), words(attach + 2, 0), words(attach + 2, 1), words(attach, 0), words(attach + 4, 0), words(attach + 2, 500), words(cover + 2, 500),
    words(cover + 4, 2, 1), words(cover + 4, 1, 1), words(cover + 4, 1, 60), words(cover + 4, 60, 61),
    words(caret, 0xfffe, 0), words(caret + 2, 0), words(caret, 0), words(caret + 4, 0), words(caret + 4, 0xfffe), words(ligature, 500), words(ligature, 0), words(ligature + 2, 0),
    words(ligature + 2, 0xfffe), words(third, 4), words(third + 4, 0xfffe), words(third + 4, 0), words(third, 3, 4, 0xfffe),
    words(marks, 1, 0, 500), words(marks, 1, 0, 0), words(marks, 1, 50, 1), words(marks, 1, 0xffff, 1), words(marks, 2, 500), words(marks, 2, 0), words(marks, 3), words(marks, 0),
    words(sets, 1, 4), words(sets, 1, 1, 0, 0xffff), words(sets, 1, 1, 0, 0), words(sets, 1, 1, 0xffff, 0xffff), words(sets, 2), words(sets, 0), words(sets, 1, 500), words(sets, 1, 0),
    words(kinds, 1, 50, 500), words(kinds, 1, 50, 2), words(kinds, 1, 0xffff, 2), words(kinds, 1, 0, 0), words(kinds, 1, 0, 500), words(kinds, 2, 500), words(kinds, 2, 1, 5, 3, 1),
    words(kinds, 2, 2, 3, 5, 1, 4, 6, 1), words(kinds, 2, 2, 5, 6, 1, 1, 2, 1), words(kinds, 2, 1, 1, 500, 1), words(kinds, 2, 1, 300, 500, 1), words(kinds, 2, 1, 1, 2, 9),
    ...[4, 6, 8, 10, 12].flatMap((at) => [words(at, 0), words(at, 2), words(at, 0xfffe), words(at, store)]),
    words(4, 0, 0, 0, 0, 0), words(2, 0), words(2, 1), words(2, 2), words(2, 4), words(0, 2), words(14, 0, 0),
  ];
  for (const edits of cases) await add(edits);
}
save('parts_damage', parts);

// So many that the rounding of each shows.
const repeats = [];
await start(read('pairs_fine'), 'pairs_fine');
for (const size of [13.3, 16, 17, 23.75, 48, 101]) {
  for (const w of [400, 151, 333, 450, 617, 755, 901]) {
    for (const c of 'BCDFOP') repeats.push(['pairs_fine', size, w, `A${c}`, await widths([`A${c}`.repeat(1024)], size, w)]);
  }
}
save('repeats', repeats);
console.log(browser.version(), process.arch);
await browser.close();

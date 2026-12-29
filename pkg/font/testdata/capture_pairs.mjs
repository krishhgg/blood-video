// Records how Chromium sets the fonts of pairs_font.py, for pairs_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_pairs.mjs      (from the repository root)
//
// Writes four files. Widths are in 1/64 px.
// pairs.tsv: font, size, weight and the widths of 'A' with each letter from 'B' to 'P'.
// swaps.tsv: font, weight, and the widths of 'A' and 'B' at 256 px, where a font unit is 1024.
// heights.tsv: font, size, weight, and the ascent and height of a line with `line-height: normal` in px.
// pairs_damage.tsv: a table, one of its bytes and the new value, and the widths at 256 px and weight 617
// of the texts of pairs.tsv, or of 'A' and 'B', or the height of a line of 1000 px. Or `refused`, `healthy`, or `none` as without the table.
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
for (const name of ['hhea', 'flag', 'typo', 'win']) {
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
console.log(browser.version(), process.arch);
await browser.close();

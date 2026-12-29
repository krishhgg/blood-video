// Records how Chromium draws moves.ttf and moves_free.ttf at several weights, for moves_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_moves.mjs      (from the repository root)
//
// The glyphs are 'A' to 'P' and the space. Writes three files:
// moves.tsv: font, weight and the widths of all glyphs in 1/64 px at 256 px.
// moves.bin: drawings. Each record has font, weight, size and character (u32), then left, top, width
// and height of the drawn box from the origin (i32), and how dark each pixel is. Little endian.
// moves_damage.tsv: one byte of gvar in moves_free.ttf, its new value, whether the font still loads,
// a letter for each glyph at 32 px and weight 700, and the widths in 1/64 px. The letters: h drawn as
// in the healthy font, n as in a font without gvar, b both, and o otherwise.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const CHARS = [...'ABCDEFGHIJKLMNOP '];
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
// Puts each glyph into its own cell and returns the widths.
const put = (size, weight, cell) => page.evaluate(([chars, size, weight, cell]) => {
  document.body.innerHTML = '';
  return chars.map((c, i) => {
    const span = document.createElement('span');
    span.style.cssText = `left:${i * cell + cell / 4}px;top:${cell / 4}px;font-size:${size}px;font-weight:${weight}`;
    span.textContent = c;
    document.body.append(span);
    return span.getBoundingClientRect().width * 64;
  });
}, [CHARS, size, weight, cell]);
const shoot = async () => {
  const png = PNG.sync.read(await page.screenshot());
  return (x, y) => 255 - png.data[(y * png.width + x) * 4 + 1];
};

const free = read('moves_free');
const mapped = read('moves');
// Its list of regions then has no axis.
const FONTS = { moves: mapped, moves_free: free, 'moves, HVAR broken': { ...mapped, HVAR: changed(mapped.HVAR, 33, 0) } };
const rows = [];
const records = [];
for (const [index, [name, tables]] of Object.entries(FONTS).entries()) {
  if (!(await load(font(tables)))) throw new Error(`${name} does not load`);
  for (let weight = 100; weight < 1000; weight += name === 'moves' ? 100 : 6) rows.push([name, weight, (await put(256, weight, 20)).join(',')].join('\t'));
  for (const size of [16, 48]) {
    const cell = 2 * size;
    await page.setViewportSize({ width: CHARS.length * cell, height: cell });
    for (const weight of [200, 271, 450, 617, 912]) {
      await put(size, weight, cell);
      // The line is 16 units high, and the baseline 14 units below its top.
      const base = cell / 4 + (14 * size) / 16;
      const ink = await shoot();
      CHARS.forEach((c, i) => {
        let [x0, y0, x1, y1] = [Infinity, Infinity, 0, 0];
        for (let y = 0; y < cell; y++) {
          for (let x = i * cell; x < (i + 1) * cell; x++) {
            if (ink(x, y) > 0) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x + 1), Math.max(y1, y + 1)];
          }
        }
        if (x1 === 0) return;
        const head = Buffer.alloc(32);
        [index, weight, size, c.codePointAt(0)].forEach((v, k) => head.writeUInt32LE(v, 4 * k));
        [x0 - i * cell - cell / 4, y0 - base, x1 - x0, y1 - y0].forEach((v, k) => head.writeInt32LE(v, 16 + 4 * k));
        const body = [];
        for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) body.push(ink(x, y));
        records.push(head, Buffer.from(body));
      });
    }
  }
}
writeFileSync('pkg/font/testdata/moves.tsv', rows.join('\n') + '\n');
writeFileSync('pkg/font/testdata/moves.bin', Buffer.concat(records));

await page.setViewportSize({ width: CHARS.length * 48, height: 48 });
const look = async (tables) => {
  if (!(await load(font(tables)))) return undefined;
  const widths = await put(32, 700, 48);
  const ink = await shoot();
  return { widths, cells: CHARS.map((_, i) => Array.from({ length: 48 * 48 }, (_, k) => ink(48 * i + (k % 48), Math.floor(k / 48))).join()) };
};
const healthy = await look(free);
const { gvar, ...rest } = free;
const none = await look(rest);
const damage = [];
for (let at = 0; at < gvar.length; at++) {
  for (const value of new Set([gvar[at] ^ 0x80, gvar[at] ^ 0x01, gvar[at] ^ 0x40, 0xff, 0])) {
    if (value === gvar[at]) continue;
    const seen = await look({ ...free, gvar: changed(gvar, at, value) });
    const letter = (cell, i) => (cell === healthy.cells[i] ? (cell === none.cells[i] ? 'b' : 'h') : cell === none.cells[i] ? 'n' : 'o');
    damage.push([at, value, ...(seen ? ['loads', seen.cells.map(letter).join(''), seen.widths.join(',')] : ['refused', '', ''])].join('\t'));
  }
}
writeFileSync('pkg/font/testdata/moves_damage.tsv', damage.join('\n') + '\n');
console.log(browser.version(), process.arch, rows.length, 'rows of widths,', records.length / 2, 'drawings,', damage.length, 'damaged fonts');
await browser.close();

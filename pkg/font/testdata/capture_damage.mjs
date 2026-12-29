// Records which damaged outlines make Chromium refuse a whole font, for glyph_check_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_damage.mjs      (from the repository root)
//
// Writes damage.tsv: name, bytes per loca entry, loca entries as byte offsets, glyf in hex, and what
// Chromium did. Everything else in each font is healthy: five glyphs, with 'A' to 'C' as glyphs 1 to
// 3 and the space as glyph 4. Names and line metrics are those of curves.ttf.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');

const words = (...xs) => Buffer.from(xs.flatMap((x) => [(x >> 8) & 255, x & 255]));
const join = (...parts) => Buffer.concat(parts.map((p) => (Array.isArray(p) ? Buffer.from(p) : p)));
const long = (x) => words(x >>> 16, x & 65535);

// One contour of four points, 34 bytes: header, last point, no instructions, flags, steps.
const box = (x0, y0, x1, y1) => join(words(1, x0, y0, x1, y1, 3, 0), [1, 1, 1, 1], words(x0, 0, x1 - x0, 0, y0, y1 - y0, 0, y0 - y1));
const A = box(100, 0, 500, 700);
const partHead = words(-1, 100, 0, 500, 700);
const part = (flags, glyph, ...rest) => words(flags, glyph, 0, 0, ...rest);
const C = join(partHead, part(3, 1));
const healthy = [box(50, 0, 450, 700), A, box(100, 0, 500, 400), C, []];

const cases = [];
const add = (name, glyf, offsets) => {
  for (const size of [2, 4]) if (size === 4 || offsets.every((x) => x % 2 === 0)) cases.push({ name, size, offsets, glyf });
};
const layOut = (glyphs) => {
  const offsets = [0];
  for (const g of glyphs) offsets.push(offsets.at(-1) + g.length);
  return [join(...glyphs), offsets];
};
const change = (name, glyph, body) => add(name, ...layOut(healthy.map((g, i) => (i === glyph ? body : g))));

const [glyf, at] = layOut(healthy);
const all = glyf.length;
const moved = (changes) => at.map((x, i) => changes[i] ?? x);
add('healthy', glyf, at);
for (let i = 1; i < 5; i++) add(`glyph ${i} starts 2 after its end`, glyf, moved({ [i]: at[i + 1] + 2 }));
add('one offset far outside', glyf, moved({ 2: all + 1000 }));
for (const d of [1, 2, 4, 400]) {
  add(`the last glyph ends ${d} outside`, glyf, moved({ 4: all + d, 5: all + d }));
  add(`the space ends ${d} outside`, glyf, moved({ 5: all + d }));
  add(`all offsets ${d} too high`, glyf, at.map((x) => x + d));
}
add('the first glyph starts at 4', join([0, 0, 0, 0], glyf), at.map((x) => x + 4));
add('unused bytes at the end of glyf', join(glyf, Buffer.alloc(40)), at);
add('one entry too many, outside', glyf, [...at, 65534]);
add('one entry too few', glyf, at.slice(0, -1));
add('all glyphs empty', glyf, at.map(() => 0));
add('all glyphs empty and outside', glyf, at.map(() => all + 4));
add('no outlines at all', Buffer.alloc(0), at.map(() => 0));
add('two glyphs in one range', glyf, moved({ 1: 0 }));
for (let n = 1; n < A.length; n++) change(`a simple glyph cut to ${n} bytes`, 1, A.subarray(0, n));
for (let n = 1; n < C.length; n++) change(`a composite glyph cut to ${n} bytes`, 3, C.subarray(0, n));
for (const n of [1, 2, 100]) {
  change(`${n} bytes after a simple glyph`, 1, join(A, Buffer.alloc(n, 7)));
  change(`${n} bytes after a composite glyph`, 3, join(C, Buffer.alloc(n, 7)));
}
for (const n of [8, 10, 11, 12]) change(`a glyph of ${n} zero bytes`, 1, Buffer.alloc(n));

const head = (...xs) => join(words(...xs), A.subarray(2 * xs.length));
change('-2 contours', 1, head(-2));
change('no contours and an inverted box', 1, words(0, 5, 5, 1, 1));
change('no contours and 500 bytes of instructions missing', 1, words(0, 0, 0, 0, 0, 500));
change('two contours that end at the same point', 1, join(words(2, 100, 0, 500, 700, 3, 3, 0), A.subarray(14)));
change('two contours, the second ends first', 1, join(words(2, 100, 0, 500, 700, 3, 2, 0), A.subarray(14)));
change('two contours of two points', 1, join(words(2, 100, 0, 500, 700, 1, 3, 0), A.subarray(14)));
change('box inverted in x', 1, head(1, 500, 0, 100, 700));
change('box inverted in y', 1, head(1, 100, 700, 500, 0));
change('box smaller than the glyph', 1, head(1, 100, 0, 200, 200));
change('instructions longer than the glyph', 1, head(1, 100, 0, 500, 700, 3, 500));
change('two bytes of instructions', 1, join(words(1, 100, 0, 500, 700, 3, 2), [0, 0], A.subarray(14)));
const flags = (...f) => join(A.subarray(0, 14), f, A.subarray(18));
change('a flag repeated to the last point', 1, flags(9, 3));
change('a flag repeated past the last point', 1, flags(9, 4));
change('a flag repeated 0 times', 1, flags(9, 0, 1, 1, 1));
change('flag bit 6', 1, flags(0x41, 1, 1, 1));
change('flag bit 7', 1, flags(1, 0x81, 1, 1));
// All points at (0, 0), so that flags alone make up the outline.
const points = (n) => {
  const runs = Array.from({ length: Math.ceil(n / 256) }, (_, i) => Math.min(256, n - 256 * i));
  return join(words(1, 0, 0, 0, 0, n - 1, 0), runs.flatMap((r) => (r > 1 ? [0x39, r - 1] : [0x31])));
};
change('65,535 points', 1, points(65535));
change('65,536 points', 1, points(65536));

change('a part that is not in the font', 3, join(partHead, part(3, 5)));
change('a part that is empty', 3, join(partHead, part(3, 4)));
change('a composite glyph with an inverted box', 3, join(words(-1, 500, 0, 100, 700), part(3, 1)));
change('more parts promised', 3, join(partHead, part(0x23, 1)));
change('two parts', 3, join(partHead, part(0x23, 1), part(3, 2)));
for (const [flag, count] of [[0x08, 1], [0x40, 2], [0x80, 4], [0x48, 1], [0xc0, 2]]) {
  const matrix = Array(count).fill(16384);
  change(`a part with ${count} scale values, flags ${flag}`, 3, join(partHead, part(3 | flag, 1, ...matrix)));
  change(`one of ${count} scale values missing, flags ${flag}`, 3, join(partHead, part(3 | flag, 1, ...matrix.slice(1))));
}
change('instructions of a composite glyph without a length', 3, join(partHead, part(0x103, 1)));
change('instructions of a composite glyph cut off', 3, join(partHead, part(0x103, 1, 9)));
change('no instructions in a composite glyph', 3, join(partHead, part(0x103, 1, 0)));
change('only the first part promises instructions', 3, join(partHead, part(0x123, 1), part(3, 2)));

const file = readFileSync('pkg/font/testdata/curves.ttf');
const base = {};
for (let i = 0; i < file.readUInt16BE(4); i++) {
  const row = 12 + 16 * i;
  base[file.toString('latin1', row, row + 4)] = file.subarray(file.readUInt32BE(row + 8), file.readUInt32BE(row + 8) + file.readUInt32BE(row + 12));
}
const patched = (table, ...changes) => {
  const out = Buffer.from(base[table]);
  for (const [where, value] of changes) out.writeUInt16BE(value, where);
  return out;
};
const font = ({ size, offsets, glyf }) => {
  const tables = {
    ...base,
    head: patched('head', [50, size === 4 ? 1 : 0]),
    maxp: patched('maxp', [4, 5]),
    hhea: patched('hhea', [34, 1]),
    hmtx: words(600, 100, 100, 100, 100, 0),
    post: join(long(0x30000), base.post.subarray(4, 32)),
    cmap: words(0, 1, 3, 1, 0, 12, 4, 40, 0, 6, 4, 1, 2, 0x20, 0x43, 0xffff, 0, 0x20, 0x41, 0xffff, 4 - 0x20, 1 - 0x41, 1, 0, 0, 0),
    loca: join(...offsets.map((x) => (size === 4 ? long(x) : words(x / 2)))),
    glyf,
  };
  const names = Object.keys(tables).sort();
  const rows = [words(1, 0, names.length, 128, 3, 16 * names.length - 128)];
  const bodies = [];
  let where = 12 + 16 * names.length;
  for (const name of names) {
    const body = join(tables[name], Buffer.alloc(-tables[name].length & 3));
    let sum = 0;
    for (let i = 0; i < body.length; i += 4) sum = (sum + body.readUInt32BE(i)) >>> 0;
    rows.push(Buffer.from(name, 'latin1'), long(sum), long(where), long(tables[name].length));
    bodies.push(body);
    where += body.length;
  }
  return join(...rows, ...bodies);
};

const browser = await chromium.launch();
const page = await browser.newPage();
const load = (data) => page.evaluate(async (text) => {
  const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  return new FontFace('T', bytes).load().then(() => 'loads', () => 'refused');
}, data.toString('base64'));
const rows = [];
for (const c of cases) rows.push([c.name, c.size, c.offsets.join(','), Buffer.from(c.glyf).toString('hex'), await load(font(c))].join('\t'));
if (!rows[0].endsWith('loads')) throw new Error('the healthy font does not load');
writeFileSync('pkg/font/testdata/damage.tsv', rows.join('\n') + '\n');
console.log(browser.version(), process.arch, rows.length, 'fonts,', rows.filter((r) => r.endsWith('refused')).length, 'refused');
await browser.close();

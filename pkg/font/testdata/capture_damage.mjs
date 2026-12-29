// Records which damaged outlines make Chromium refuse a whole font, for glyph_check_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_damage.mjs      (from the repository root)
//
// Writes damage.tsv: name, number of glyphs, bytes per loca entry, loca entries as byte offsets, glyf
// in hex, and what Chromium did. Everything else in each font is healthy: 'A' to 'C' are glyphs 1 to
// 3 and the space is glyph 4. Names and line metrics are those of curves.ttf. Stops if the limits in
// maxp change any answer.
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
const add = (name, glyf, offsets, count = 5, sizes = [2, 4]) => {
  for (const size of sizes) if (size === 4 || offsets.every((x) => x % 2 === 0)) cases.push({ name, count, size, offsets, glyf });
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
change('flag bit 6 in the first flag', 1, flags(0x41, 1, 1, 1));
change('flag bit 6 in the first flag, repeated for all points', 1, flags(0x49, 3));
change('flag bit 6 in the first flag, repeated once', 1, flags(0x49, 1, 1, 1));
for (const i of [1, 2, 3]) change(`flag bit 6 in flag ${i + 1}`, 1, flags(...[1, 1, 1, 1].with(i, 0x41)));
change('flag bit 6 in the first two flags', 1, flags(0x41, 0x41, 1, 1));
change('flag bit 6 in a flag after a repeated one', 1, flags(9, 1, 0x41, 1));
change('flag bit 6 in a later flag that is repeated', 1, flags(1, 0x49, 2));
const second = (...f) => join(words(2, 100, 0, 500, 700, 1, 3, 0), f, A.subarray(18));
change('flag bit 6 in the first flag of two contours', 1, second(0x41, 1, 1, 1));
change('flag bit 6 at the start of the second contour', 1, second(1, 1, 0x41, 1));
change('flag bit 7 in the first flag', 1, flags(0x81, 1, 1, 1));
change('flag bit 7', 1, flags(1, 0x81, 1, 1));
// All points at (0, 0), so that flags alone make up the outline.
const points = (n) => {
  const runs = Array.from({ length: Math.ceil(n / 256) }, (_, i) => Math.min(256, n - 256 * i));
  return join(words(1, 0, 0, 0, 0, n - 1, 0), runs.flatMap((r) => (r > 1 ? [0x39, r - 1] : [0x31])));
};
change('65,535 points', 1, points(65535));
change('65,536 points', 1, points(65536));
for (const n of [65535, 65536]) add(`${n} points in a font without composites`, ...layOut([healthy[0], points(n), healthy[2], healthy[4], []]));
// Steps of one byte, then a mix with two bytes and none: x takes 1, 1, 2 and 0 bytes, and y 2, 0, 1 and 1.
const short = join(A.subarray(0, 14), [0x37, 0x37, 0x37, 0x37], [100, 50, 50, 50], [10, 50, 50, 50]);
const mixed = join(A.subarray(0, 14), [0x13, 0x33, 0x25, 0x35], [100, 50], words(80), words(10), [50, 60]);
for (const [name, glyph] of [['short', short], ['mixed', mixed]]) {
  change(`${name} steps`, 1, glyph);
  for (const n of [1, 2, 3, 4, 6, 8]) change(`${name} steps, cut by ${n}`, 1, glyph.subarray(0, glyph.length - n));
}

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

// Glyphs made of glyphs. The first of `glyphs` is glyph 5.
const nest = (name, ...glyphs) => add(name, ...layOut([...healthy, ...glyphs]), 5 + glyphs.length, [4]);
const made = (...parts) => join(partHead, ...parts.map((g, i) => part(i < parts.length - 1 ? 0x23 : 3, g)));
const times = (n, f) => Array.from({ length: n }, (_, i) => f(i));
nest('a glyph that is only itself', made(5));
nest('a glyph with a box and itself', made(1, 5));
nest('a glyph with itself and a box', made(5, 1));
nest('a glyph with an empty glyph and itself', made(4, 5));
nest('two glyphs that contain each other', made(6), made(5));
nest('three glyphs in a loop', made(6), made(7), made(5));
nest('100 glyphs in a loop', ...times(100, (i) => made(5 + ((i + 1) % 100))));
nest('a glyph that leads into a loop', made(6), made(6));
nest('one glyph used in two ways', made(6, 7), made(8), made(8), made(1));
for (const n of [65534, 65535, 65536, 65537]) {
  nest(`parts with ${n} points`, points(40000), points(n - 40000), made(5, 6));
  nest(`parts with ${n} points, the sum first`, made(6, 7), points(40000), points(n - 40000));
  nest(`parts with ${n} points on two levels`, points(40000), points(n - 40000), made(6), made(5, 7));
}
for (const n of [65535, 65536]) {
  nest(`one glyph four times and another, ${n} points`, points(13000), points(n - 52000), made(5, 5, 5, 5, 6));
  nest(`doubled twice, ${n} points`, points(16383), points(n - 65532), made(5, 5), made(7, 7), made(8, 6));
}
nest('65,535 points and an empty glyph', points(65535), made(5, 4));
nest('65,535 points and one more', points(65535), points(1), made(5, 6));
nest('65,536 points only in a part', points(32768), made(5, 5), made(6));
for (const n of [7, 8, 9, 100]) {
  nest(`nested ${n} deep, forwards`, ...times(n - 1, (i) => made(6 + i)), made(1));
  nest(`nested ${n} deep, backwards`, made(1), ...times(n - 1, (i) => made(5 + i)));
}
for (const n of [511, 512, 600]) nest(`${n} parts`, made(...times(n, () => 1)));
nest('an empty glyph 65,536 times over 16 levels', ...times(15, (i) => made(6 + i, 6 + i)), made(4, 4));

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
const font = ({ count, size, offsets, glyf }, limit) => {
  const tables = {
    ...base,
    head: patched('head', [50, size === 4 ? 1 : 0]),
    maxp: patched('maxp', [4, count], ...(limit === undefined ? [] : [6, 8, 10, 12, 28, 30].map((at) => [at, limit]))),
    hhea: patched('hhea', [34, 1]),
    hmtx: words(600, 100, 100, 100, 100, ...Array(count - 4).fill(0)),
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
for (const c of cases) {
  const answer = await load(font(c));
  for (const limit of [0, 65535]) if (await load(font(c, limit)) !== answer) throw new Error(`maxp matters: ${c.name}`);
  rows.push([c.name, c.count, c.size, c.offsets.join(','), Buffer.from(c.glyf).toString('hex'), answer].join('\t'));
}
if (!rows[0].endsWith('loads')) throw new Error('the healthy font does not load');
writeFileSync('pkg/font/testdata/damage.tsv', rows.join('\n') + '\n');
console.log(browser.version(), process.arch, rows.length, 'fonts,', rows.filter((r) => r.endsWith('refused')).length, 'refused');
await browser.close();

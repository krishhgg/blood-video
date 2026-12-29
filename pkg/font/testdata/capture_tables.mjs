// Records which tables Chromium needs before it loads a font, for needed_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_tables.mjs      (from the repository root)
//
// Writes tables.tsv: a table of curves.ttf, the bytes that are left of it or `-` for a font without it, what is
// written into it before as `place:value` with 16 bits each, and what Chromium did: `refused`, or the ascent,
// descent and width of U+E000 at 100 px, in whole 1/64 px.
//
// Writes bodies.tsv: `curves` or `look`, whole tables that replace those of the font as `tag=hex`, and the same
// answers. If the font has no U+E000, the width is that of the other font: 1600 for curves.ttf, 400 for look.ttf.
//
// Writes directory.tsv: the list of tables at the start of a font as `tag:offset:length`, and the same answers. The
// files have this list, the tables of curves.ttf in their order from byte 400 on, then `hhea` again with an ascent
// of 2048 and 12 zeros.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');

const read = (name) => {
  const file = readFileSync(`pkg/font/testdata/${name}.ttf`);
  return Array.from({ length: file.readUInt16BE(4) }, (_, i) => {
    const row = 12 + 16 * i;
    return [file.toString('latin1', row, row + 4), file.subarray(file.readUInt32BE(row + 8), file.readUInt32BE(row + 8) + file.readUInt32BE(row + 12))];
  });
};
const fonts = { curves: read('curves'), look: read('look') };
const tables = fonts.curves;
const build = (kept) => {
  const head = Buffer.alloc(12 + 16 * kept.length);
  const power = 2 ** Math.floor(Math.log2(kept.length));
  head.writeUInt32BE(0x10000, 0);
  [kept.length, 16 * power, Math.log2(power), 16 * (kept.length - power)].forEach((v, i) => head.writeUInt16BE(v, 4 + 2 * i));
  const bodies = [];
  let at = head.length;
  kept.forEach(([tag, body], i) => {
    const whole = Buffer.concat([body, Buffer.alloc(-body.length & 3)]);
    let sum = 0;
    for (let k = 0; k < whole.length; k += 4) sum = (sum + whole.readUInt32BE(k)) >>> 0;
    head.write(tag, 12 + 16 * i, 'latin1');
    [sum, at, body.length].forEach((v, k) => head.writeUInt32BE(v, 16 + 16 * i + 4 * k));
    bodies.push(whole);
    at += whole.length;
  });
  return Buffer.concat([head, ...bodies]);
};

const jobs = [];
for (const [tag, body] of tables) {
  const swap = (part) => build(tables.flatMap(([t, b]) => (t !== tag ? [[t, b]] : part ? [[t, part]] : [])));
  const attempt = (n, ...edits) => {
    const part = Buffer.concat([body, Buffer.alloc(Math.max(0, n - body.length))]);
    for (const [at, value] of edits) part.writeUInt16BE(value, at);
    jobs.push([tag, n, edits.map((e) => e.join(':')).join(' ') || '-', swap(part.subarray(0, n))]);
  };
  jobs.push([tag, '-', '-', swap(null)]);
  // Every length, but in long tables only the first and the last ones.
  for (let n = 0; n <= body.length; n++) if (n <= 128 || n >= body.length - 8) attempt(n);
  if (tag === 'OS/2') for (const version of [0, 1, 2, 3, 4, 5, 6, 0xffff]) for (const n of [77, 78, 79, 83, 84, 85, 86, 95, 96, 97, 98, 99, 100, 104]) attempt(n, [0, version]);
  if (tag === 'maxp') for (const [a, b] of [[0, 0x5000], [0, 0], [1, 0], [1, 1], [2, 0]]) for (const n of [5, 6, 31, 32, 33]) attempt(n, [0, a], [2, b]);
  if (tag === 'post') {
    for (const [a, b] of [[0, 0], [1, 0], [2, 0], [2, 0x5000], [2, 0x8000], [3, 0], [3, 1], [4, 0], [5, 0]]) for (const n of [31, 32, 33, 34, 35, body.length]) attempt(n, [0, a], [2, b]);
    const count = body.readUInt16BE(32);
    for (const other of [0, 1, count - 1, count + 1, 0xffff]) attempt(body.length, [32, other]);
    for (const index of [0, 257, 258, 258 + count, 32767, 32768, 65535]) attempt(body.length, [34 + 2 * 5, index]);
  }
  if (tag === 'name') for (const n of [6, body.length]) for (const edit of [[0, 1], [0, 2], [2, 0], [2, 1], [2, 100], [4, 0], [4, 6], [4, body.length], [4, 0xffff], [14, 0xffff], [16, 0xffff]]) if (edit[0] < n) attempt(n, edit);
  if (tag === 'head') for (const edit of [[0, 0], [0, 2], [12, 0], [18, 15], [18, 16], [18, 16384], [18, 16385], [50, 2], [52, 1]]) attempt(body.length, edit);
  if (tag === 'hhea') for (const edit of [[0, 0], [0, 2], [2, 1], [32, 1], [34, 0]]) attempt(body.length, edit);
}

// Whole tables.
const bodies = [];
const add = (font, changes) => bodies.push([font, changes]);
const words = (...v) => Buffer.from(v.flatMap((x) => [(x >> 8) & 255, x & 255]));
const longs = (...v) => words(...v.flatMap((x) => [x >>> 16, x & 0xffff]));
const join = (...parts) => Buffer.concat(parts);
const table = (font, tag) => fonts[font].find(([t]) => t === tag)[1];
// Each 16-bit number of a table becomes the one before it, the one after it, 0 and 0xffff.
const change = (font, tag, body, from = 0, to = body.length) => {
  for (let at = from; at + 2 <= to; at += 2) {
    const old = body.readUInt16BE(at);
    for (const value of new Set([0, (old + 0xffff) & 0xffff, (old + 1) & 0xffff, 0xffff])) {
      const copy = Buffer.from(body);
      copy.writeUInt16BE(value, at);
      if (value !== old) add(font, { [tag]: copy });
    }
  }
};
// Segments are [first, last, delta, offset], groups [first, last, glyph].
const segments = (list, glyphs = []) => {
  const n = list.length, power = 2 ** Math.floor(Math.log2(Math.max(n, 1)));
  return join(words(4, 16 + 8 * n + 2 * glyphs.length, 0, 2 * n, 2 * power, Math.log2(power), 2 * (n - power)), words(...list.map((s) => s[1])), words(0), words(...list.map((s) => s[0])), words(...list.map((s) => s[2])), words(...list.map((s) => s[3])), words(...glyphs));
};
const groups = (list, format = 12) => join(words(format, 0), longs(16 + 12 * list.length, 0, list.length, ...list.flat()));
const maps = (...list) => {
  let at = 4 + 8 * list.length;
  const rows = list.map(([platform, encoding, body]) => join(words(platform, encoding), longs((at += body.length) - body.length)));
  return join(words(0, list.length), ...rows, ...list.map((m) => m[2]));
};
const last = [0xffff, 0xffff, 1, 0];
const plain = segments([[0xe000, 0xe010, 0x2001, 0], last]);
const listed = segments([[0x41, 0x44, 0, 6], [0xe000, 0xe002, 0, 12], last], [1, 2, 3, 4, 5, 6, 7]);
const full = groups([[0x41, 0x44, 1], [0xe000, 0xe010, 5]]);
const bytes = join(words(0, 262, 0), Buffer.alloc(256, 1));
// Characters after which a selector keeps the glyph, as [first, how many more], and those with another glyph, as [character, glyph].
const triple = (v) => Buffer.from([(v >> 16) & 255, (v >> 8) & 255, v & 255]);
const selectors = (list) => {
  let at = 10 + 11 * list.length;
  const rows = [], lists = [];
  for (const [selector, same, other] of list) {
    const parts = [same && join(longs(same.length), ...same.map(([c, more]) => join(triple(c), Buffer.from([more])))), other && join(longs(other.length), ...other.map(([c, glyph]) => join(triple(c), words(glyph))))];
    rows.push(join(triple(selector), longs(...parts.map((part) => (part ? (at += part.length) - part.length : 0)))));
    lists.push(...parts.filter(Boolean));
  }
  return join(words(14), longs(at, list.length), ...rows, ...lists);
};
const variants = selectors([[0xfe00, null, [[0x41, 1]]], [0xfe0f, [[0x41, 1], [0x50, 0]], [[0x42, 2], [0x43, 3]]]]);
for (const body of [maps([3, 1, plain]), maps([3, 1, listed]), maps([3, 10, full])]) change('curves', 'cmap', body);
change('curves', 'cmap', maps([3, 1, plain], [3, 10, full]), 0, 20);
for (const more of [0, 1]) change('curves', 'cmap', maps([0, 5, variants], [3, 1, plain]), 20 + more, 20 + variants.length);
const varied = (list) => add('curves', { cmap: maps([0, 5, selectors(list)], [3, 1, plain]) });
for (const selector of [0x180a, 0x180b, 0x180d, 0x180e, 0x180f, 0xfdff, 0xfe00, 0xfe0f, 0xfe10, 0xe00ff, 0xe0100, 0xe01ef, 0xe01f0]) varied([[selector, null, [[0x41, 1]]]]);
const [some, two] = [[[0x41, 1]], [[0x41, 1], [0x42, 1]]];
for (const list of [[], [[0xfe0f, null, null]], [[0xfe0f, [], null]], [[0xfe0f, null, []]], [[0xfe0f, null, some], [0xfe00, null, some]], [[0xfe00, null, some], [0xfe00, null, some]], [[0xfe00, null, two]], [[0xfe00, two, null]], [[0xfe00, some, two]]]) varied(list);
for (const [c, glyph] of [[0, 1], [1, 0], [1, 1], [1, 254], [0x10ffff, 1], [0x110000, 1]]) for (const more of [[[0xfe00, [[c, glyph & 1]], null]], [[0xfe00, null, [[c, glyph]]]]]) varied(more);
for (const len of [0, 1, 16, 261, 262, 263, 300, 0xffff]) add('curves', { cmap: join(maps([1, 0, join(words(0, len, 0), bytes.subarray(6))], [3, 1, plain]), Buffer.alloc(40)) });
// A second map that is cut, and room after a map that is too short for itself.
for (const [platform, encoding, body] of [[3, 10, full], [0, 4, full], [0, 3, plain], [0, 5, variants], [1, 0, bytes], [0, 5, words(99, 4)], [1, 0, words(6, 16, 0, 0x41, 3, 1, 2, 3)]]) {
  for (const n of [0, 2, 3, 4, body.length - 1, body.length]) add('curves', { cmap: maps([3, 1, plain], [platform, encoding, body.subarray(0, n)]) });
}
for (let len = 14; len <= 40; len++) {
  const [short, long] = [Buffer.from(plain), Buffer.from(full)];
  short.writeUInt16BE(len, 2);
  long.writeUInt32BE(len, 4);
  for (const m of [[3, 1, short], [3, 10, long]]) add('curves', { cmap: join(maps(m), Buffer.alloc(12)) });
}
// Glyphs from a list, with something to add, and odd places in the last segment.
for (const delta of [0, 1, 0x2001]) for (const glyph of [0, 1, 253, 254]) add('curves', { cmap: maps([3, 1, segments([[0xe000, 0xe000, delta, 4], last], [glyph])]) });
for (const delta of [0, 1, 2, 254, 255]) for (const offset of [0, 1, 3, 0xffff]) add('curves', { cmap: maps([3, 1, segments([[0xe000, 0xe000, 0x2001, 0], [0xffff, 0xffff, delta, offset]])]) });
// A map that says it is longer than it is, up to and into the next one, and two rows for one map.
for (const more of [0, 2, 4, full.length]) {
  const long = Buffer.from(plain);
  long.writeUInt16BE(plain.length + more, 2);
  add('curves', { cmap: maps([3, 1, long], [3, 10, full]) });
  const both = maps([3, 1, full], [3, 10, full]);
  both.writeUInt32BE(both.readUInt32BE(8) + more, 16);
  add('curves', { cmap: both });
}
const range = [0xe000, 0xe010, 1, 0];
for (const list of [[], [last], [range], [last, last], [range, last, last], [range, range, last], [[0xe000, 0xffff, 1, 0]], [range, [0xfff0, 0xffff, 1, 0]], [range, [0xe010, 0xe020, 1, 0], last], [range, [0xe011, 0xe020, 1, 0], last], [range, [0xe005, 0xe008, 1, 0], last], [[0xe010, 0xe000, 1, 0], last], [range, [0x41, 0x44, 1, 0], last]]) add('curves', { cmap: maps([3, 1, segments(list)]) });
for (const list of [[], [[0xe010, 0xe000, 1]], [[0xe000, 0xe010, 1], [0xe010, 0xe020, 1]], [[0xe000, 0xe010, 1], [0xe011, 0xe020, 1]], [[0xe000, 0xe010, 1], [0x41, 0x44, 1]], [[0xe000, 0xe010, 237]], [[0xe000, 0xe010, 238]], [[0xe000, 0xe010, 239]], [[0xe000, 0xe000, 5], [0x10ffff, 0x10ffff, 1]], [[0xe000, 0xe000, 5], [0x110000, 0x110000, 1]]]) add('curves', { cmap: maps([3, 10, groups(list)]) });
// Which kinds of maps count, and which of two is taken: one has U+E000 and the other one has not.
const kinds = [[0, 0, 4], [0, 1, 4], [0, 2, 4], [0, 3, 4], [0, 3, 12], [0, 4, 4], [0, 4, 12], [0, 6, 4], [0, 6, 12], [1, 0, 4], [3, 0, 4], [3, 1, 4], [3, 1, 12], [3, 10, 4], [3, 10, 12]];
const letters = (format, first) => (format === 4 ? segments([[first, first, 5 - first, 0], last]) : groups([[first, first, 5]]));
kinds.forEach(([p, e, format], i) => {
  add('curves', { cmap: maps([p, e, letters(format, 0xe000)]) });
  for (const [q, f, other] of kinds.slice(i + 1)) for (const [a, b] of [[0xe000, 0xe001], [0xe001, 0xe000]]) add('curves', { cmap: maps([p, e, letters(format, a)], [q, f, letters(other, b)]) });
});
// Names in other languages: [length, place]. The text has 4 bytes.
const names = (...list) => join(words(1, 0, 8 + 4 * list.length, list.length, ...list.flat()), Buffer.from('\0e\0n', 'latin1'));
for (const at of [0, 1, 4, 5]) for (const len of [0, 3, 4, 5, 0xffff]) for (const more of [[], [[2, 2]]]) add('curves', { name: names([len, at], ...more) });
change('curves', 'name', names([4, 0], [2, 2]));
for (const tag of ['head', 'maxp']) change('curves', tag, table('curves', tag));
for (const [at, values] of [[36, [10119, 10120, 10121]], [38, [7930, 7931, 7932]]]) for (const value of values) {
  const head = Buffer.from(table('curves', 'head'));
  head.writeUInt16BE(value, at);
  add('curves', { head });
}
for (const value of [2, 3, 4]) {
  const maxp = Buffer.from(table('curves', 'maxp'));
  maxp.writeUInt16BE(value, 14);
  add('curves', { maxp });
}
// Names of glyphs: `count` of them, all the first one of the list that every font has, and the font's own names.
const post = (count, ...own) => join(longs(0x20000), Buffer.alloc(30 - 2), words(count), Buffer.alloc(2 * count), ...own.map((s) => Buffer.from([s.length, ...s])));
for (const [font, count] of [['curves', 254], ['look', 552]]) for (const n of [0, 1, 258, count - 1, count, count + 1]) add(font, { post: post(n) });
for (const own of [[[0]], [[1]], [[]], [[65, 0]], [[0, 65]], [[65, 0, 66]], [[65], [66, 0]], [[65], []], [Array(255).fill(65)], [Array(255).fill(255)]]) add('curves', { post: post(254, ...own) });
for (const count of [1, 2, 257, 258, 259, 260]) {
  const [maxp, hhea] = [Buffer.from(table('look', 'maxp')), Buffer.from(table('look', 'hhea'))];
  maxp.writeUInt16BE(count, 4);
  hhea.writeUInt16BE(1, 34);
  const small = { maxp, hhea, cmap: maps([3, 1, letters(4, 0xe000)]) };
  for (const n of [0, count]) add('look', { ...small, cmap: maps([3, 10, groups([[0xe000, 0xe000, 0]])]), post: post(n) });
  for (const glyph of [-1, 0, 1]) add('look', { ...small, cmap: maps([3, 10, groups([[0xe000, 0xe000 + count + glyph, 0]])]) });
  for (const glyph of [-1, 0]) add('look', { ...small, cmap: maps([3, 1, segments([[0xe000, 0xe000 + count + glyph, 0x2000, 0], last])]) });
}
// Names without a list of records, or with one, that is cut or whose text starts too early.
for (const format of [0, 1]) for (const count of [0, 1]) for (const start of [5, 6, 7, 8, 9, 18, 19, 20, 21]) for (const n of [6, 7, 8, 9, 18, 19, 20, 21]) {
  const body = join(words(format, count, start), Buffer.alloc(40));
  if (count) words(3, 1, 0x409, 1, 0, 0).copy(body, 6);
  add('curves', { name: body.subarray(0, n) });
}
// Numbers of glyph names that no list has, and bytes after the last name.
for (const index of [257, 258, 32767, 32768, 65535]) {
  const body = post(254, [65]);
  body.writeUInt16BE(index, 34);
  add('curves', { post: body });
}
for (const n of [1, 2, 3, 4]) add('curves', { post: join(post(254, [65]), Buffer.alloc(n)) });
for (const value of [1, 5, 0xffff]) {
  const head = Buffer.from(table('curves', 'head'));
  head.writeUInt16BE(value, 2);
  add('curves', { head });
}

// Lists of tables.
let end = 400;
const usual = tables.map(([tag, body]) => {
  const row = [tag, end, body.length];
  end += (body.length + 3) & ~3;
  return row;
});
const second = Buffer.from(table('curves', 'hhea'));
second.writeInt16BE(2048, 4);
const rest = join(...tables.map(([, body]) => join(body, Buffer.alloc(-body.length & 3))), second, Buffer.alloc(12));
const lists = [usual, [...usual].reverse()];
const other = (change) => {
  const list = usual.map((row) => [...row]);
  change(list);
  lists.push(list);
};
usual.forEach(([tag, at, n], i) => {
  other((l) => l.push([tag, at, n]));
  other((l) => l.push([tag, at, 0]));
  for (const [place, len] of [[at, 0], [at, n + 1], [at, n + 4], [at, 0x7fffffff], [at + 1, n], [at + 4, n], [at - 1, n], [0, n], [168, n], [end + 40, n]]) other((l) => { l[i] = [tag, place, len]; });
});
const hhea = usual.findIndex(([tag]) => tag === 'hhea');
other((l) => { l[hhea][1] = end; });
other((l) => l.push(['hhea', end, 36]));
other((l) => l.splice(hhea, 0, ['hhea', end, 36]));
for (const [place, n] of [[end, 0], [end, 4], [end + 1, 4], [end + 2, 4], [end + 3, 4], [end + 44, 4], [end + 45, 3], [end + 45, 4], [end + 48, 0], [end + 48, 1], [400, 4], [184, 4], [188, 4], [187, 1], [12, 4]]) other((l) => l.push(['zzzz', place, n]));
other((l) => l.push(['zzzz', end, 4], ['zzzz', end + 4, 4]));
other((l) => l.push(['yyyy', end, 8], ['zzzz', end + 4, 8]));
other((l) => l.push(['yyyy', end, 8], ['zzzz', end, 8]));
const listed_font = (list) => {
  const head = Buffer.alloc(400);
  head.writeUInt32BE(0x10000, 0);
  head.writeUInt16BE(list.length, 4);
  list.forEach(([tag, at, n], i) => {
    head.write(tag, 12 + 16 * i, 'latin1');
    head.writeUInt32BE(at, 20 + 16 * i);
    head.writeUInt32BE(n, 24 + 16 * i);
  });
  return join(head, rest);
};

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const page = await browser.newPage();
const measure = async (list) => {
  const answers = [];
  // In parts, because a message to the browser has a limit.
  for (let i = 0; i < list.length; i += 500) {
    const part = list.slice(i, i + 500).map(([other, data]) => [other, data.toString('base64')]);
    answers.push(...await page.evaluate(async (part) => {
      const face = (name, text) => new FontFace(name, Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
      const pen = document.createElement('canvas').getContext('2d');
      const out = [];
      for (const [other, text] of part) {
        const font = face('T', text);
        if (!(await font.load().then(() => true, () => false))) {
          out.push('refused');
          continue;
        }
        const next = await face('Next', other).load();
        document.fonts.add(font);
        document.fonts.add(next);
        pen.font = '100px T, Next';
        const m = pen.measureText('\ue000');
        out.push([m.fontBoundingBoxAscent, m.fontBoundingBoxDescent, m.width].map((v) => Math.trunc(v * 64)).join());
        document.fonts.delete(font);
        document.fonts.delete(next);
      }
      return out;
    }, part));
  }
  return answers;
};
const whole = { curves: build(fonts.curves).toString('base64'), look: build(fonts.look).toString('base64') };
const save = async (name, rows, list) => {
  const answers = await measure(list);
  writeFileSync(`pkg/font/testdata/${name}`, rows.map((row, i) => `${row}\t${answers[i]}\n`).join(''));
  console.log(browser.version(), process.arch, name, answers.length, 'fonts,', answers.filter((a) => a === 'refused').length, 'refused');
};
await save('tables.tsv', jobs.map((job) => job.slice(0, 3).join('\t')), jobs.map((job) => [whole.look, job[3]]));
await save('bodies.tsv', bodies.map(([font, c]) => `${font}\t${Object.entries(c).map(([tag, body]) => `${tag}=${body.toString('hex')}`).join(';')}`), bodies.map(([font, c]) => [whole[font === 'curves' ? 'look' : 'curves'], build(fonts[font].map(([tag, body]) => [tag, c[tag] ?? body]))]));
await save('directory.tsv', lists.map((list) => list.map((row) => row.join(':')).join(' ')), lists.map((list) => [whole.look, listed_font(list)]));
await browser.close();

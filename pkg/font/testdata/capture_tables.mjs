// Records which tables Chromium needs before it loads a font, for needed_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_tables.mjs      (from the repository root)
//
// Writes tables.tsv: a table of curves.ttf, the bytes that are left of it or `-` for a font without it, what is
// written into it before as `place:value` with 16 bits each, and what Chromium did: `refused`, or the ascent,
// descent and width of U+E000 at 100 px, in 1/64 px.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');

const file = readFileSync('pkg/font/testdata/curves.ttf');
const tables = [];
for (let i = 0; i < file.readUInt16BE(4); i++) {
  const row = 12 + 16 * i;
  tables.push([file.toString('latin1', row, row + 4), file.subarray(file.readUInt32BE(row + 8), file.readUInt32BE(row + 8) + file.readUInt32BE(row + 12))]);
}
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

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const page = await browser.newPage();
const rows = await page.evaluate(async (jobs) => {
  const pen = document.createElement('canvas').getContext('2d');
  const out = [];
  for (const [tag, length, edits, text] of jobs) {
    const face = new FontFace('T', Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
    const loads = await face.load().then(() => true, () => false);
    let answer = 'refused';
    if (loads) {
      document.fonts.add(face);
      pen.font = '100px T';
      const m = pen.measureText('\ue000');
      answer = [m.fontBoundingBoxAscent, m.fontBoundingBoxDescent, m.width].map((v) => v * 64).join();
      document.fonts.delete(face);
    }
    out.push([tag, length, edits, answer].join('\t'));
  }
  return out;
}, jobs.map(([a, b, c, font]) => [a, b, c, font.toString('base64')]));
writeFileSync('pkg/font/testdata/tables.tsv', `${rows.join('\n')}\n`);
console.log(browser.version(), process.arch, rows.length, 'fonts,', rows.filter((r) => r.endsWith('refused')).length, 'refused');
await browser.close();

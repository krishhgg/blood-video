// Records what Chromium does with the rules of compose_font.py, for ccmp_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_compose.mjs      (from the repository root)
//
// Prints the texts to PDF, which names each glyph and its place. Writes compose.tsv: font, size, weight, style, the
// characters of the text in hex, with `/` where another element begins, its width in the page in 1/64 px, and for
// each glyph its id and place in 1/1000 px from the start of the text, y down. The style is `-` or what else the CSS
// says.
// compose_split.tsv has the rules that take a glyph apart, in the same form. There every second element is red, which
// a 1 behind the place of a glyph shows, and `width` in the style is that of a box with lines.
// compose_damage.tsv has fonts with one byte of GSUB changed: a line with the text for some fonts, then for each copy the
// font, the byte, its new value, and the glyph ids. They can be `healthy` or `none`, as in the whole font or without
// the table, or `refused`.
// The files in the repository have a part of the rows: the first of each font, size, weight and style, and every 7th. Of
// the damaged copies it is every 5th. `FULL=directory` also writes all rows there.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { inflateSync } from 'node:zlib';

const { chromium } = createRequire(process.cwd() + '/')('playwright');

const write = (file, rows, step, columns) => {
  const seen = new Set();
  const part = rows.filter((row, i) => {
    const kind = row.split('\t').slice(0, columns).join();
    const isNew = !seen.has(kind);
    seen.add(kind);
    return isNew || i % step === 0 || row.startsWith('texts');
  });
  writeFileSync(`pkg/font/testdata/${file}`, `${part.join('\n')}\n`);
  if (process.env.FULL) writeFileSync(`${process.env.FULL}/${file}`, `${rows.join('\n')}\n`);
  console.log(file, part.length, 'of', rows.length, 'rows');
};

const ROWS = 63;
const [CELL_X, CELL_Y, LEFT, TOP] = [1000, 300, 200, 100];
const data = (name) => readFileSync(`pkg/font/testdata/compose_${name}.ttf`);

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
const advances = (file) => {
  const at = {};
  for (let i = 0; i < file.readUInt16BE(4); i++) at[file.toString('latin1', 12 + 16 * i, 16 + 16 * i)] = file.readUInt32BE(20 + 16 * i);
  // A damaged rule can name a glyph that the font does not have.
  return (id) => (id < file.readUInt16BE(at.maxp + 4) ? file.readUInt16BE(at.hmtx + 4 * id) / file.readUInt16BE(at.head + 18) : 0);
};
const places = (pdf, count, size, advance, digits, cells = 1, wide = CELL_X) => {
  const out = Array.from({ length: count }, () => []);
  let [x, y, pen, base, red] = [0, 0, 0, null, false];
  for (const m of content(pdf).matchAll(/(\S+ \S+ \S+) rg|1 0 0 -1 (\S+) (\S+) Tm|(\S+) (\S+) Td|<([0-9A-F]+)> Tj|\] ?TJ/g)) {
    if (m[1]) red = m[1] === '1 0 0';
    else if (m[2]) {
      [x, y] = [+m[2], +m[3]];
      base ??= y;
      pen = x;
    } else if (m[4]) {
      x += +m[4];
      y -= +m[5];
      pen = x;
    } else if (m[6]) {
      for (let i = 0; i < m[6].length; i += digits) {
        const id = parseInt(m[6].slice(i, i + digits), 16);
        const [column, row] = [Math.floor((pen - LEFT + 300) / wide), cells * Math.floor((y - base + (cells === 1 ? 200 : 20)) / (cells * CELL_Y))];
        const place = [pen - LEFT - column * wide, y - base - row * CELL_Y];
        out[column * ROWS + row].push([id, ...place.map((v) => Math.round(v * 1000) || 0), ...(red ? [1] : [])].join());
        pen += advance(id) * size;
      }
    } else throw new Error('another way to write text');
  }
  return out;
};

const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
let rows = [];
let colors = false;
const record = async (name, size, weight, given, style = '-') => {
  // A box with lines gets two cells, one below the other.
  const cells = style.startsWith('width') ? 2 : 1;
  const texts = cells === 1 ? given : given.flatMap((t) => [t, '']);
  // A page has room for 1,197 texts.
  if (texts.length > 1190) {
    await record(name, size, weight, texts.slice(0, 1190), style);
    return record(name, size, weight, texts.slice(1190), style);
  }
  const file = data(name);
  const page = await browser.newPage();
  await page.setContent(`<style>@page{margin:0;size:19200px 19200px}@font-face{font-family:T;font-weight:1 1000;src:url(data:font/ttf;base64,${file.toString('base64')})}
    body{margin:0}div{position:absolute;white-space:pre;font:${weight} ${size}px/1 T;font-synthesis:none;${style === '-' ? '' : style}}${colors ? 'span:nth-child(2n){color:#f00}' : ''}</style><body></body>`);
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
  const pdf = await page.pdf({ width: '19200px', height: '19200px', preferCSSPageSize: true });
  // Fonts with an axis are written another way, with one byte for a glyph. Their HVAR makes glyph i wider by 3 i - 40.
  const moves = name.endsWith('_weight');
  const own = advances(file);
  const share = !moves ? 0 : weight < 400 ? 0 : (weight - 400) / 512;
  const found = places(pdf, texts.length, size, (id) => own(id) + Math.floor((3 * id - 40) * share + 0.5) / 1000, moves ? 2 : 4, cells);
  given.forEach((text, i) => rows.push([name, size, weight, style, text.split('/').map((t) => [...t].map((c) => c.codePointAt(0).toString(16)).join(' ')).join(' / '), widths[i * cells], found[i * cells].join(' ')].join('\t')));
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
const letters = all(['a', 'b', 'c', 'd'], 3);
for (const tag of ['locl', 'rlig', 'liga', 'clig', 'calt', 'rclt']) for (const side of ['low', 'high']) {
  await record(`order_${tag}_${side}`, 100, 400, letters);
  for (const style of STYLES) await record(`order_${tag}_${side}`, 48.7, 400, all(['a', 'b', 'c', 'd'], 2), style);
}
for (const name of ['both', 'shared']) await record(`order_${name}`, 100, 400, letters);

const LONG = ['ababx', 'babx', 'abababx', 'xababx', 'ababxababx', 'yaba', 'yabab', 'yab', 'yabayaba', 'aababx', 'a babx', 'abab x', 'yab a', 'y aba'];
const CONTEXT = [...all(['a', 'b', 'c', 'x', 'y'], 3), ...all(['x', 'y'], 5, 4), ...all(['a', 'b'], 5, 4), ...all(['a', 'b', 'c', 'x'], 4, 4), ...LONG];
for (const name of ['ahead', 'behind', 'first', 'second', 'keeps', 'misses', 'joins', 'reaches', 'long']) {
  await record(`context_${name}`, 100, 400, CONTEXT);
  await record(`context_${name}`, 13.3, 400, ['a', ...split([...LONG, ...all(['a', 'b', 'c', 'x', 'y'], 2, 2), ...all(['x', 'y'], 4, 3), 'abc', 'abx', 'axb'])]);
}

const SIGNS = ['\u0301', '\u0304', '\u0303', '\u0308', '\u0323'];
const marked = (bases, most) => bases.flatMap((b) => [b, ...all(SIGNS, most).map((m) => b + m)]);
const pairs = ['i', 'g', 'A', 'a'].flatMap((x) => ['', ...SIGNS].flatMap((m) => ['a', 'b', 'g', 'i'].flatMap((y) => ['', '\u0301', '\u0303'].map((n) => x + m + y + n))));
const MANY = [...marked(['a', 'g', 'i', 'A'], 3), ...pairs];
const FEW = [...marked(['a', 'g', 'i', 'A'], 2), ...pairs];
for (const name of ['base', 'ligature', 'mark', 'none']) await record(`marks_${name}`, 100, 400, MANY);
await record('marks_filter', 100, 400, [...FEW, ...marked(['g', 'ag', 'a\u0301g'], 3)]);
for (const size of [13.3, 48.7, 271]) await record('marks_base', size, 400, FEW.slice(0, 240).filter((t) => size < 200 || t.length < 4));
for (const weight of [144, 271, 400, 617, 912]) for (const size of [100, 48.7]) await record('marks_weight', size, weight, FEW);
for (const name of ['base', 'ligature']) {
  await record(`marks_${name}`, 100, 400, ['a', ...split(['g\u0303', 'g\u0303a', 'ag\u0303', 'g\u0303\u0301', 'i\u0301', 'i\u0323\u0301', 'ai\u0301b', 'A\u0301', 'A\u0301\u0304', 'A\u0304\u0301a', 'aA\u0301', 'g\u0301\u0303', 'i\u0301i\u0301'])]);
  for (const style of STYLES) await record(`marks_${name}`, 48.7, 400, FEW.slice(0, 124), style);
}
for (const name of ['rests', 'again']) {
  await record(`context_${name}`, 100, 400, CONTEXT);
  await record(`context_${name}`, 13.3, 400, ['a', ...split([...LONG, ...all(['a', 'b', 'x', 'y'], 3, 2)])]);
}
for (const kind of [51, 52, 53, 61, 62, 63]) await record(`format_${kind}`, 100, 400, [...CONTEXT, 'axyab', 'axyb', 'xxyab', 'ayab', 'xyyx', 'xyyab']);
const DOUBLE = [...marked(['a', 'g', 'A'], 4), ...marked(['a', 'g'], 2).flatMap((x) => ['b', 'g\u0303', 'a\u0301\u0304'].map((y) => x + y))];
for (const name of ['low', 'high', 'ligature']) await record(`double_${name}`, 100, 400, DOUBLE.filter((t) => t.length < 4 || t[0] !== 'A'));
await record('double_high', 37.3, 400, marked(['a', 'g'], 3));
for (const weight of [144, 271, 617, 912]) await record('double_weight', 48.7, weight, marked(['a', 'g'], 3));
await record('double_high', 100, 400, ['a', ...split(marked(['a', 'g'], 2).filter((t) => t.length === 3))]);
for (const style of STYLES) await record('double_high', 48.7, 400, marked(['a', 'g'], 2), style);
write('compose.tsv', rows, 7, 4);

[rows, colors] = [[], true];
const SPLIT = ['a', 'b', 'c', 'e', 'i', 'q', 'w', 'x', 'y', '\u00e9', '\u00ea', '\u1ecb', '\u0131'];
const OVER = ['\u0301', '\u0302', '\u0303', '\u0323'];
const signs = ['', ...all(OVER, 2)];
const WORDS = [...SPLIT.flatMap((c) => signs.flatMap((m) => ['', 'b', 'e'].map((n) => c + m + n))), ...SPLIT.flatMap((c) => SPLIT.flatMap((d) => ['', '\u0301'].map((m) => c + d + m))),
  ...all(['b', 'q', '\u00e9', '\u00ea'], 3, 3), '\u1ebf', 'ti\u1ebfng', 'b\u1ebfb', 'caf\u00e9'];
const BORDERS = ['a', ...split(['b\u00e9b', 'b\u00ea\u0301e', 'e\u0301b', 'be\u0302\u0301b', '\u1ecb\u0301b', 'bqb', 'q\u0301e', 'i\u0301b', 'i\u0323\u0301', 'xyx', 'g\u0303\u0301a', 'aqe', 'eqq'])];
const LINES = ['b\u00e9 b\u00e9 \u00e9b', 'b\u00e9-\u00e9b-q', 'q-q q\u0301-\u00ea\u0301b', 'x \u1ecb\u0301-i\u0301 xy', 'b\u00ea\u0301 \u00e9', '\u00e9\u00e9\u00e9', 'qqq', 'b\u00e9/ \u00e9b', 'b\u00e9-/\u00e9b', 'b/\u00e9 /\u00e9', 'q/-q /q'];
const SPLITS = ['plain', 'again', 'before', 'join_low', 'join_high', 'rule_low', 'rule_high', 'called', 'undo', 'dotted', 'gone'];
for (const name of SPLITS) {
  const more = name === 'undo' ? marked(['g', 'ag', 'ab', 'b'], 2) : name === 'gone' ? ['z', 'az', 'zb', 'azb', 'z\u0301', 'az\u0301b', 'zz', 'qz\u0301'] : [];
  await record(`split_${name}`, 100, 400, [...WORDS, ...more]);
  await record(`split_${name}`, 13.3, 400, BORDERS);
  for (const style of STYLES) await record(`split_${name}`, 48.7, 400, [...SPLIT.flatMap((c) => ['', '\u0301', '\u0323'].flatMap((m) => ['', 'b'].map((n) => c + m + n))), ...more], style);
}
for (const weight of [144, 271, 400, 617, 912]) await record('split_weight', 48.7, weight, WORDS.filter((t) => t.length < 4));
for (const name of ['plain', 'join_low', 'rule_low', 'called']) for (let width = 4; width <= 240; width += 9) {
  await record(`split_${name}`, 20, 400, LINES, `width:${width}px;white-space:normal`);
}
for (const width of [4, 30, 57, 84]) await record('split_plain', 20, 400, LINES, `width:${width}px;white-space:normal;overflow-wrap:anywhere`);
for (const space of [5, -3]) for (const width of [30, 57, 84, 120]) await record('split_plain', 20, 400, LINES, `width:${width}px;white-space:normal;letter-spacing:${space}px`);
for (const name of ['some', 'letters']) {
  await record(`split_hidden_${name}`, 100, 400, [...WORDS, ...SPLIT.flatMap((c) => signs.flatMap((m) => ['a', 'e'].map((d) => d + c + m + 'b'))), ...all(['e', '\u00e9', 'b', '\u0301'], 4, 3)]);
  await record(`split_hidden_${name}`, 13.3, 400, BORDERS);
}
write('compose_split.tsv', rows, 7, 4);

const TEXTS = {
  format: 'xxx yx ab xyyx axyab ayab xyb yyxx abab xxyb',
  marks: 'i\u0301 g\u0303 g\u0303\u0301 A\u0301\u0304 i\u0323\u0301 g\u0323\u0303 ag\u0303a\u0301 a\u0301g\u0303',
  split: '\u00e9b \u00ea\u0301b \u00e9\u00e9 qq xy \u1ecb\u0301 bqb x\u0301 e\u0301',
  double: 'g\u0303\u0301\u0304 a\u0301\u0304\u0308 a\u0304\u0303 g\u0303 a\u0308\u0301\u0304',
};
// A damaged rule can make one letter hundreds of glyphs.
const WIDE = 3000;
const damaged = Object.entries(TEXTS).map(([k, t]) => ['texts', k, [...t].map((c) => c.codePointAt(0).toString(16)).join(' ')].join('\t'));
const damage = async (name) => {
  const file = data(name);
  const entry = [...Array(file.readUInt16BE(4)).keys()].map((i) => 12 + 16 * i).find((at) => file.toString('latin1', at, at + 4) === 'GSUB');
  const [start, length] = [file.readUInt32BE(entry + 8), file.readUInt32BE(entry + 12)];
  const copies = [['healthy'], ['none']];
  for (let i = 0; i < length; i++) for (const v of new Set([0, 1, 2, 255, file[start + i] ^ 1, (file[start + i] + 2) & 255])) if (v !== file[start + i]) copies.push([i, v]);
  const known = {};
  for (let from = 0; from < copies.length; from += 370) {
    // The whole font comes first on each page, to find its baseline.
    const part = [['healthy'], ...copies.slice(from, from + 370)];
    const page = await browser.newPage();
    await page.setContent('<style>@page{margin:0;size:19200px 19200px}body{margin:0}div{position:absolute;white-space:pre;font-size:20px;line-height:1;font-synthesis:none}</style><body></body>');
    const loaded = await page.evaluate(async ([text, original, table, at, copies, rows, cx, cy, left, top]) => {
      const good = await Promise.all(copies.map(([i, v], n) => {
        const bytes = Uint8Array.from(atob(original), (c) => c.charCodeAt(0));
        if (i === 'none') bytes[at] = 0x78;
        else if (i !== 'healthy') bytes[table + i] = v;
        const face = new FontFace(`T${n}`, bytes);
        document.fonts.add(face);
        return face.load().then(() => true, () => false);
      }));
      good.forEach((is, n) => {
        const div = document.createElement('div');
        div.style.cssText = `left:${Math.floor(n / rows) * cx + left}px;top:${(n % rows) * cy + top}px;font-family:T${n}`;
        if (is) div.textContent = text;
        document.body.append(div);
      });
      return good;
    }, [TEXTS[name.split('_')[0]], file.toString('base64'), start, entry, part, ROWS, WIDE, CELL_Y, LEFT, TOP]);
    const found = places(await page.pdf({ width: '19200px', height: '19200px', preferCSSPageSize: true }), part.length, 20, advances(file), 4, 1, WIDE);
    if (found.flat().some((p) => +p.split(',')[1] > (WIDE - 400) * 1000)) throw new Error('a text does not fit into its cell');
    part.forEach(([i, v], n) => {
      const ids = found[n].map((p) => p.split(',')[0]).join(' ');
      if (v === undefined) known[i] = ids;
      else damaged.push([name, i, v, !loaded[n] ? 'refused' : ids === known.healthy ? 'healthy' : ids === known.none ? 'none' : ids].join('\t'));
    });
    await page.close();
  }
};
for (const name of ['format_51', 'format_52', 'format_53', 'format_61', 'format_62', 'format_63', 'marks_base', 'marks_filter', 'double_high', 'split_called', 'split_join_low', 'split_hidden_some']) await damage(name);
write('compose_damage.tsv', damaged, 5, 1);
console.log(browser.version(), process.arch);
await browser.close();

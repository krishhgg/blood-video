// Records SVG patterns in Chromium, for pattern_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/draw/testdata/capture_patterns.mjs OUT [SEED]      (from the root of the repository)
//
// Writes OUT/patterns.png, 20 cells of 80 by 60 px in a row, and OUT/patterns.tsv. Each line has the name of the case, the tile, the box that
// is filled, the matrix, and what is in the tile, in the words of capture_filters.mjs. A line that begins with a number is a list of rectangles
// with their colours: x y width height red green blue alpha. Everything lies on #26547c.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
const [W, H, ACROSS] = [80, 60, 20];
const out = process.argv[2];
let s = +(process.argv[3] ?? 20261230) >>> 0;
const next = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const from = (a, b, digits = 2) => +(a + next() * (b - a)).toFixed(digits);
const pick = (list) => list[Math.floor(next() * list.length)];
const turned = (d) => { const r = d * Math.PI / 180; return [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]; };
const KINDS = {
  whole: () => [1, 0, 0, 1, from(-9, 9, 0), from(-9, 9, 0)],
  moved: () => [1, 0, 0, 1, from(-9, 9), from(-9, 9)],
  scaled: () => { const k = from(0.4, 3); return [k, 0, 0, k, from(-9, 9), from(-9, 9)]; },
  skewed: () => [1, Math.tan(pick([-1, 1]) * from(3, 20, 0) * Math.PI / 180), 0, 1, from(-9, 9), from(-9, 9)],
  turned: () => turned(from(-180, 180, 0)),
  stretched: () => [pick([-1, 1]) * from(0.4, 3), 0, 0, pick([-1, 1]) * from(0.4, 3), from(-9, 9), from(-9, 9)],
  small: () => { const k = from(0.4, 1.5), t = pick([0, from(-180, 180, 0)]); return turned(t).map((v) => v * k); },
};
const cells = [];
for (const [kind, matrix] of Object.entries(KINDS)) for (let i = 0; i < 40; i++) {
  const m = matrix().map((v) => +v.toFixed(6)), whole = kind === 'whole', digits = whole ? 0 : 2, [low, high] = kind === 'small' ? [3, 9] : [4, 30];
  const tile = [from(-20, 20, digits), from(-20, 20, digits), from(low, high, digits), from(low, high, digits)];
  // The middle of the cell stays where it is.
  if (kind !== 'whole' && kind !== 'moved') { m[4] = +(40 - m[0] * 40 - m[2] * 30 + m[4]).toFixed(3); m[5] = +(30 - m[1] * 40 - m[3] * 30 + m[5]).toFixed(3); }
  const edges = i >= 30, to = edges ? [from(22, 32, digits), from(18, 24, digits), from(12, 22, digits), from(10, 16, digits)] : [-300, -300, 700, 700];
  const rects = Array.from({ length: pick([2, 3, 4]) }, () => {
    const [w, h] = [from(1, tile[2], digits), from(1, tile[3], digits)];
    return [+(tile[0] + from(-2, tile[2] - 1, digits)).toFixed(2), +(tile[1] + from(-2, tile[3] - 1, digits)).toFixed(2), w, h, from(0, 255, 0), from(0, 255, 0), from(0, 255, 0), pick([1, 1, 0.3, 0.7])];
  });
  cells.push({ name: `${kind}${edges ? ' with edges' : ''} ${i}`, tile, to, m, rects });
}
// Whole tiles whose size on the page is a whole number too: the numbers of a list are not exact there.
const own = (n, low, high) => { for (;;) { const v = from(low, high, 0); if (Math.abs(v * n - Math.round(v * n)) < 1e-9) return v; } };
const about = (m) => { m[4] = +(40 - m[0] * 40 - m[2] * 30 + from(-9, 9)).toFixed(3); m[5] = +(30 - m[1] * 40 - m[3] * 30 + from(-9, 9)).toFixed(3); return m; };
const rounded = (m) => m.map((v) => +v.toFixed(6));
const all = [-300, -300, 700, 700];
for (let i = 0; i < 80; i++) {
  const k = from(0.5, 3, 1), is_turned = i >= 40, m = about(is_turned ? rounded(turned(i % 5 ? from(1, 89, 0) : 45)) : [k, 0, 0, k, 0, 0]);
  const side = () => is_turned ? from(5, 30, 0) : own(k, 5, 40), tile = [from(-20, 20, 0), from(-20, 20, 0), side(), side()];
  const rects = [0, 1].map((n) => [tile[0] + from(0, tile[2] / 2, 0), tile[1] + from(0, tile[3] / 2, 0), tile[2] / 2, tile[3] / 4 * (n + 1), from(0, 255, 0), from(0, 255, 0), from(0, 255, 0), n ? 0.7 : 1]);
  cells.push({ name: `${is_turned ? 'whole sides, turned' : 'whole sides, scaled'} ${i % 40}`, tile, to: all, m, rects });
}
// Other things than plain rectangles.
const color = (a = 1) => `${from(0, 255, 0)},${from(0, 255, 0)},${from(0, 255, 0)},${a}`;
const THINGS = {
  circles: ([x, y, w, h]) => { const r = from(1, Math.min(w, h) / 2, 1); return `fill ${+(x + w / 2 - r).toFixed(2)} ${+(y + h / 2 - r).toFixed(2)} ${+(2 * r).toFixed(2)} ${+(2 * r).toFixed(2)} ${color(pick([1, 0.5]))} ${r}`; },
  gradients: ([x, y, w, h]) => `run ${x} ${y} ${from(4, w)} ${from(4, h)} ${color()} ${color(0.4)}`,
  images: ([x, y, w, h]) => `image ${+(x + from(0, 4)).toFixed(2)} ${+(y + from(0, 4)).toFixed(2)} ${from(6, w)} ${from(6, h)} ${pick(['even', 'alpha'])}`,
  groups: ([x, y, w, h]) => `group 0.6;fill ${x} ${y} ${from(4, w)} ${from(4, h)} ${color()} 0;fill ${+(x + 3).toFixed(2)} ${+(y + 3).toFixed(2)} ${from(4, w)} ${from(4, h)} ${color(0.7)} 0;end`,
  clips: ([x, y, w, h]) => `clip ${+(x + 1.5).toFixed(2)} ${+(y + 2.25).toFixed(2)} ${from(4, w - 2)} ${from(4, h - 3)} 0;fill ${x} ${y} ${w} ${h} ${color()} 0;end`,
  letters: ([x, y, w, h]) => `text ${+(x + 1).toFixed(2)} ${+(y + h * 0.7).toFixed(2)} ${from(9, 16, 0)} ${color()} ag`,
};
for (const [kind, make] of Object.entries(THINGS)) for (let i = 0; i < 20; i++) {
  const m = about(rounded(i < 5 ? [1, 0, 0, 1, 0, 0] : i < 12 ? KINDS.scaled() : i < 16 ? KINDS.turned() : KINDS.skewed())), tile = [from(-20, 20), from(-20, 20), from(14, 34), from(14, 34)];
  cells.push({ name: `${kind} ${i}`, tile, to: all, m, parts: make(tile) });
}
const FOLDER = 'pkg/draw/testdata';
const data = (type, file) => `data:${type};base64,${readFileSync(file).toString('base64')}`;
const NOISE = { even: data('image/png', `${FOLDER}/noise-even.png`), alpha: data('image/png', `${FOLDER}/noise-alpha.png`) };
let ids = 0;
const drawn = (parts) => parts.split(';').map((part) => {
  const [kind, ...v] = part.split(' '), place = `x="${v[0]}" y="${v[1]}" width="${v[2]}" height="${v[3]}"`, id = `d${ids++}`, stop = (at, c) => `<stop offset="${at}" stop-color="rgba(${c})"/>`;
  switch (kind) {
    case 'fill': return `<rect ${place} rx="${v[5]}" fill="rgba(${v[4]})"/>`;
    case 'run': return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${v[0]}" y1="0" x2="${+v[0] + +v[2]}" y2="0">${stop(0, v[4])}${stop(1, v[5])}</linearGradient><rect ${place} fill="url(#${id})"/>`;
    case 'image': return `<image ${place} preserveAspectRatio="none" href="${NOISE[v[4]]}"/>`;
    case 'group': return `<g opacity="${v[0]}">`;
    case 'clip': return `<clipPath id="${id}"><rect ${place}/></clipPath><g clip-path="url(#${id})">`;
    case 'text': return `<text x="${v[0]}" y="${v[1]}" font-size="${v[2]}" font-family="Poppins" fill="rgba(${v[3]})">${v[4]}</text>`;
    default: return '</g>';
  }
}).join('');
const rect = ([x, y, w, h], fill) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
// In SVG the contents begin at the corner of the tile. In the display list, and in the lines of the file, they are where the tile is.
const inside = ([x, y, w, h], tile) => [+(x - tile[0]).toFixed(2), +(y - tile[1]).toFixed(2), w, h];
const body = cells.map((c, i) => `<svg style="position:absolute;left:${(i % ACROSS) * W}px;top:${Math.floor(i / ACROSS) * H}px" width="${W}" height="${H}"><defs><pattern id="p${i}" patternUnits="userSpaceOnUse" x="${c.tile[0]}" y="${c.tile[1]}" width="${c.tile[2]}" height="${c.tile[3]}">${c.parts ? `<g transform="translate(${-c.tile[0]} ${-c.tile[1]})">${drawn(c.parts)}</g>` : c.rects.map((r) => rect(inside(r, c.tile), `rgba(${r[4]},${r[5]},${r[6]},${r[7]})`)).join('')}</pattern></defs><g transform="matrix(${c.m.join(' ')})">${rect(c.to, `url(#p${i})`)}</g></svg>`).join('');
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--font-render-hinting=none', '--disable-lcd-text', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: W * ACROSS, height: H * Math.ceil(cells.length / ACROSS) } });
await page.setContent(`<style>@font-face{font-family:Poppins;src:url(${data('font/ttf', 'fixtures/fonts/poppins/Poppins-Regular.ttf')})}</style><body style="margin:0;background:#26547c">${body}`);
await page.evaluate(async () => { await document.fonts.load('16px Poppins'); await document.fonts.ready; });
mkdirSync(out, { recursive: true });
await page.screenshot({ path: `${out}/patterns.png` });
writeFileSync(`${out}/patterns.tsv`, cells.map((c) => [c.name, c.tile.join(' '), c.to.join(' '), c.m.join(' '), c.parts ?? c.rects.map((r) => r.join(' ')).join(';')].join('\t')).join('\n') + '\n');
await browser.close();

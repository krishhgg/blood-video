// Records where Chromium cuts the blur of a <filter> on a shape in an <svg>, for shape_blur.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   GENERATOR=short SEED=4711 N=120 node pkg/scene/testdata/capture_shape_blurs.mjs OUT.txt    (from the root of the repository)
//
// Every cell is compared with the same shape in a <g> with the CSS function blur(), cut by a <clipPath>. "largest/pixels" are the largest
// difference, and the pixels that differ by more than 2 of 255. In part 1 the region ends between two pixels. "css" is a region far around the
// shape. The others have the result cut at whole pixels outside of the region, and before the blur: nothing, or the shape at the region as
// it is, out to whole pixels, to the nearest, or in. "linear" is the same without color-interpolation-filters. In part 2 the region mostly
// ends on whole pixels, and only cells that can tell the ways to round apart are listed.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
// The generator `short` runs into one cycle of 10,466 numbers from any seed, so two seeds give many of the same drawings.
// `shape-blurs.txt` was recorded with it: GENERATOR=short SEED=4711 gives those again.
let s = Number(process.env.SEED ?? 7);
const short = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const long = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = process.env.GENERATOR === 'short' ? short : long;
const q = (a, b, n = 2) => +(a + R() * (b - a)).toFixed(n); const pick = (l) => l[Math.floor(R() * l.length)];
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb'] }); const p = await b.newPage({ viewport: { width: 300, height: 300 } });
await p.setContent('<body>');
const shot = async (h) => { await p.setContent(`<body style="margin:0;background:#fff">${h}`); return (await p.screenshot({ clip: { x: 0, y: 0, width: 120, height: 100 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(120, 100).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 120, 100).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 2) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const S = (k, ox, oy, i) => `<svg width="120" height="100" fill="none"><g transform="translate(${ox} ${oy}) scale(${k})">${i}</g></svg>`;
const f = (a, i, sp = 'sRGB') => `<filter id="f" ${a}${sp ? ` color-interpolation-filters="${sp}"` : ''}>${i}</filter>`;
const lines = []; const say = (...l) => lines.push(l.join(' '));
{
const total = {}; const n = Number(process.env.N ?? 30);
for (let i = 0; i < n; i++) {
  const k = pick([1, 1, 0.5, 0.57, 1.3, 2]), ox = pick([0, q(0, 9)]), oy = pick([0, q(0, 9)]);
  const [x, y, w, h] = [q(12, 25), q(12, 25), q(20, 50), q(20, 40)].map((v) => +(v / k).toFixed(2)); const dev = +(q(0.6, 6) / k).toFixed(3);
  const colour = pick(['#b3b3b3', '#e63946', '#1d355780', '#000']);
  const shape = (a) => i % 3 === 0 ? `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${colour}" ${a}/>` : i % 3 === 1 ? `<ellipse cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${colour}" ${a}/>` : `<path d="M${x} ${y}h${w}v${h}z" stroke="${colour}" stroke-width="${(4 / k).toFixed(2)}" ${a}/>`;
  const css = `<g style="filter:blur(${dev}px)">${shape('')}</g>`;
  const far = await shot(S(k, ox, oy, f('x="-9" y="-9" width="19" height="19"', `<feGaussianBlur stdDeviation="${dev}"/>`) + shape('filter="url(#f)"')));
  const base = await shot(S(k, ox, oy, css));
  const [fx, fy, fw, fh] = [q(-0.2, 0.05, 3), q(-0.2, 0.05, 3), q(1, 1.3, 3), q(1, 1.3, 3)];
  const near = await shot(S(k, ox, oy, f(`x="${fx}" y="${fy}" width="${fw}" height="${fh}"`, `<feGaussianBlur stdDeviation="${dev}"/>`) + shape('filter="url(#f)"')));
  const L = x + fx * w, T = y + fy * h, E = L + fw * w, B = T + fh * h; const dv = [L * k + ox, T * k + oy, E * k + ox, B * k + oy];
  const row = { css: await diff(far, base) };
  row.cuts = [dv[0] > x * k + ox, dv[1] > y * k + oy, dv[2] < (x + w) * k + ox, dv[3] < (y + h) * k + oy].map(Number).join('');
  const box = (id, a, z) => { const r = [a(dv[0]), a(dv[1]), z(dv[2]), z(dv[3])]; return `<clipPath id="${id}"><rect x="${(r[0] - ox) / k}" y="${(r[1] - oy) / k}" width="${(r[2] - r[0]) / k}" height="${(r[3] - r[1]) / k}"/></clipPath>`; };
  for (const [name, a, z] of [['none', null], ['exact', (v) => v, (v) => v], ['out', Math.floor, Math.ceil], ['near', Math.round, Math.round], ['in', Math.ceil, Math.floor]]) {
    row[name] = await diff(near, await shot(S(k, ox, oy, `${box('c', Math.floor, Math.ceil)}${a ? box('e', a, z) : ''}<g clip-path="url(#c)"><g style="filter:blur(${dev}px)"><g ${a ? 'clip-path="url(#e)"' : ''}>${shape('')}</g></g></g>`)));
    if (+row[name].split('/')[0] <= 2) total[name] = (total[name] ?? 0) + 1;
  }
  row.linear = await diff(far, await shot(S(k, ox, oy, f('x="-9" y="-9" width="19" height="19"', `<feGaussianBlur stdDeviation="${dev}"/>`, '') + shape('filter="url(#f)"'))));
  say(i, `k=${k} o=${ox},${oy} dev=${dev} dv=${dv.map((v) => v.toFixed(2))}`, JSON.stringify(row));
}
say(n, JSON.stringify(total));
}
{
const total = {}; const n = Number(process.env.N ?? 30);
const F = Math.fround;
for (let i = 0; i < n; i++) {
  const k = pick([1, 1, 0.5, 2, 1.1, 0.9, 1.5, 0.7]), ox = pick([0, 5, 7]), oy = pick([0, 5, 7]);
  const w = pick([20, 30, 40, 50]) / (k === 2 ? 2 : 1), h = pick([20, 30, 40]) / (k === 2 ? 2 : 1), x = pick([10, 20, 15]), y = pick([10, 20, 15]); const dev = q(2, 7);
  const [fx, fy, fw, fh] = [pick([-0.1, -0.2, -0.3]), pick([-0.1, -0.2]), pick([1.2, 1.4, 1.3]), pick([1.2, 1.1])];
  const shape = (a) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="#e63946" ${a}/>`;
  const near = await shot(S(k, ox, oy, f(i % 4 === 0 ? '' : `x="${fx}" y="${fy}" width="${fw}" height="${fh}"`, `<feGaussianBlur stdDeviation="${dev}"/>`) + shape('filter="url(#f)"')));
  const [gx, gy, gw, gh] = i % 4 === 0 ? [-0.1, -0.1, 1.2, 1.2] : [fx, fy, fw, fh];
  const d = [(x + gx * w) * k + ox, (y + gy * h) * k + oy, (x + gx * w + gw * w) * k + ox, (y + gy * h + gh * h) * k + oy];
  const e = [[x, w, gx, gw, ox], [y, h, gy, gh, oy]].map(([p, s, a, t, o]) => { const l = F(p + F(F(a) * s)), z = F(l + F(F(t) * s)); return [F(F(l * F(k)) + o), F(F(z * F(k)) + o)]; });
  const sets = { f64: d.map((v, j) => j < 2 ? Math.floor(v) : Math.ceil(v)), f32: [Math.floor(e[0][0]), Math.floor(e[1][0]), Math.ceil(e[0][1]), Math.ceil(e[1][1])], slack: d.map((v, j) => j < 2 ? Math.floor(v + 0.001) : Math.ceil(v - 0.001)) };
  const row = {};
  for (const [name, r] of Object.entries(sets)) {
    row[name] = await diff(near, await shot(S(1, 0, 0, `<clipPath id="c"><rect x="${r[0]}" y="${r[1]}" width="${r[2] - r[0]}" height="${r[3] - r[1]}"/></clipPath><g clip-path="url(#c)"><g transform="translate(${ox} ${oy}) scale(${k})"><g style="filter:blur(${dev}px)">${shape('')}</g></g></g>`)));
    if (+row[name].split('/')[0] <= 2) total[name] = (total[name] ?? 0) + 1;
  }
  const differ = JSON.stringify(sets.f64) !== JSON.stringify(sets.slack) || JSON.stringify(sets.f32) !== JSON.stringify(sets.slack);
  if (differ) total.tell = (total.tell ?? 0) + 1; if (differ || +row.slack.split('/')[0] > 2) say(i, `k=${k} o=${ox},${oy} dev=${dev} ${d.map((v) => +v.toFixed(5))}`, JSON.stringify(row), JSON.stringify(sets));
}
say(n, JSON.stringify(total));
}
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');

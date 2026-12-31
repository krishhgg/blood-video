// Records where Chromium draws the contents of an <svg> with each form of preserveAspectRatio, for `view_matrix` in svg.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   SEED=401 N=200 node pkg/scene/testdata/capture_svg_fits.mjs OUT.txt    (from the root of the repository)
//
// Every line compares two pictures: the largest difference of a channel, and the pixels that differ by more than 2 of 255. A: a random
// drawing with a `viewBox`, and the same shapes in an <svg> without one, under the matrix of SVG 2, 8.2. B: single rules, each with a drawing
// that says the same in another way.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lines = []; const say = (...l) => lines.push(l.join(' '));
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
let s = Number(process.env.SEED ?? 5) >>> 0;
const R = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const q = (a, b, n = 2) => +(a + R() * (b - a)).toFixed(n); const pick = (l) => l[Math.floor(R() * l.length)];
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb'] }); const p = await b.newPage({ viewport: { width: 300, height: 300 } });
const shot = async (h) => { await p.setContent(`<body style="margin:0;background:#fff">${h}`); return (await p.screenshot({ clip: { x: 0, y: 0, width: 160, height: 140 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(160, 140).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 160, 140).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 2) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const X = { xMin: 0, xMid: 0.5, xMax: 1 }, Y = { YMin: 0, YMid: 0.5, YMax: 1 };
const matrix = ([vx, vy, vw, vh], x, y, slice, w, h) => { const k = (slice ? Math.max : Math.min)(w / vw, h / vh); return [k, 0, 0, k, (w - vw * k) * X[x] - vx * k, (h - vh * k) * Y[y] - vy * k]; };
let good = 0, equal = 0; const N = Number(process.env.N ?? 60);
for (let i = 0; i < N; i++) {
  const [x, y, how] = [pick(Object.keys(X)), pick(Object.keys(Y)), pick(['slice', 'slice', 'meet', ''])];
  const whole = R() < 0.4, u = (v) => (whole ? Math.round(v) : v);
  const [left, top, w, h] = [u(q(2, 15)), u(q(2, 15)), u(q(40, 120)), u(q(30, 100))]; const [border, padding] = i % 3 ? [0, 0] : [pick([1, 2, 3]), u(q(0, 6))];
  const v = [pick([0, 0, q(-20, 20, 1)]), pick([0, 0, q(-20, 20, 1)]), q(10, 300, pick([0, 1])), q(10, 300, pick([0, 1]))];
  const at = (px, py) => [+(v[0] + px * v[2]).toFixed(3), +(v[1] + py * v[3]).toFixed(3)], size = Math.min(v[2], v[3]);
  const [a, c, d, e] = [at(R(), R()), at(R(), R()), at(R(), R()), at(q(0, 0.6), q(0, 0.6))]; const color = () => pick(['#1d3557', '#e63946', '#2a9d8f', '#ffb70380']);
  const inner = `<rect x="${e[0]}" y="${e[1]}" width="${+(v[2] * 0.4).toFixed(3)}" height="${+(v[3] * 0.4).toFixed(3)}" fill="${color()}"/><circle cx="${a[0]}" cy="${a[1]}" r="${+(size * q(0.1, 0.4)).toFixed(3)}" fill="${color()}"/><path d="M${a}L${c}L${d}" fill="none" stroke="${color()}" stroke-width="${+(size * 0.08).toFixed(3)}"/>`;
  const css = `position:absolute;box-sizing:content-box;left:${left}px;top:${top}px;width:${w}px;height:${h}px;border:${border}px solid #888;padding:${padding}px`;
  const px = (n) => Math.floor(n * 64) / 64, m = matrix(v, x, y, how === 'slice', px(w), px(h)); // Layout counts in 1/64 px.
  const got = await diff(await shot(`<svg style="${css}" viewBox="${v.join(' ')}" preserveAspectRatio="${`${x}${y} ${how}`.trim()}">${inner}</svg>`), await shot(`<svg style="${css}"><g transform="matrix(${m.join(' ')})">${inner}</g></svg>`));
  if (+got.split('/')[0] <= 2) good++; if (got === '0/0') equal++;
  say('A', i, `${x}${y} ${how || '-'}`, `at=${[left, top, w, h]} border=${border} padding=${padding} viewBox=${v}`, got);
}
say('A', `${good} of ${N} within 2, ${equal} equal`);
const wide = '<rect width="200" height="100" fill="#a8dadc"/><circle cx="150" cy="30" r="20" fill="#1d3557"/><path d="M0 100L90 20L200 100z" fill="#e63946"/>';
const S = (a, i = wide, st = 'width:120px;height:100px') => `<svg style="position:absolute;left:10px;top:10px;${st}" ${a}>${i}</svg>`; const fill = 'viewBox="0 0 200 100" preserveAspectRatio="xMidYMid slice"';
for (const [name, x, y] of [
  ['cut off at the box', S(fill), `<div style="position:absolute;left:10px;top:10px;width:120px;height:100px;overflow:hidden"><svg style="position:absolute;left:-40px;top:0" width="200" height="100">${wide}</svg></div>`],
  ['no viewBox', S('preserveAspectRatio="xMaxYMax slice"'), S('')],
  ['spaces', S('viewBox="0 0 200 100" preserveAspectRatio="  xMidYMid   slice "'), S(fill)],
  ['only a place is meet', S('viewBox="0 0 200 100" preserveAspectRatio="xMaxYMax"'), S('viewBox="0 0 200 100" preserveAspectRatio="xMaxYMax meet"')],
  ['percentages are those of the viewBox', S(fill, '<rect x="25%" width="50%" height="100%" fill="#1d3557"/>'), S(fill, '<rect x="50" width="100" height="100" fill="#1d3557"/>')],
  ['the height follows the viewBox', S(fill, wide, 'width:120px;height:auto'), S('viewBox="0 0 200 100"', wide, 'width:120px;height:60px')],
]) say('B', name, await diff(await shot(x), await shot(y)));
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');

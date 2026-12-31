// Records where Chromium draws an <image> in an <svg>, for svg_image.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   GENERATOR=short SEED=4711 N=120 node pkg/scene/testdata/capture_svg_images.mjs OUT.txt    (from the root of the repository)
//
// Every line compares two pictures: the largest difference of a channel, and the pixels that differ. A: a random picture of noise in a random
// place, with an <img> under one CSS matrix that takes it to the same place. For `slice` that <img> is a box 1000 times as large with
// object-fit: cover, so that layout rounds nothing. B: single rules, each with a drawing that says the same in another way.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lines = []; const say = (...l) => lines.push(l.join(' '));
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
// The generator `short` runs into one cycle of 10,466 numbers from any seed, so two seeds give many of the same drawings.
// `svg-images.txt` was recorded with it: GENERATOR=short SEED=4711 gives those again.
let s = Number(process.env.SEED ?? 5);
const short = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const long = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = process.env.GENERATOR === 'short' ? short : long;
const q = (a, b, n = 2) => +(a + R() * (b - a)).toFixed(n); const pick = (l) => l[Math.floor(R() * l.length)];
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb'] }); const p = await b.newPage({ viewport: { width: 300, height: 300 } });
const shot = async (h) => { await p.setContent(`<body style="margin:0;background:#fff">${h}`); await p.evaluate(() => Promise.all([...document.querySelectorAll('img, image')].map((i) => i.decode?.().catch(() => {})))); return (await p.screenshot({ clip: { x: 0, y: 0, width: 120, height: 100 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(120, 100).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 120, 100).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 0) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const noise = (w, h, seed) => p.evaluate(([w, h, s, short]) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), d = g.createImageData(w, h); for (let i = 0; i < d.data.length; i++) { s = short ? (s * 1103515245 + 12345) % 2147483648 : (Math.imul(s, 1103515245) + 12345) >>> 0; d.data[i] = i % 4 === 3 ? 255 : (s >> (short ? 8 : 24)) & 255; } g.putImageData(d, 0, 0); return c.toDataURL(); }, [w, h, seed, process.env.GENERATOR === 'short']);
const S = (i) => `<svg style="display:block" width="120" height="100">${i}</svg>`;
const count = {}; const N = Number(process.env.N ?? 60); const at = { Min: 0, Mid: 0.5, Max: 1 };
for (let i = 0; i < N; i++) {
  const k = pick([1, 1, 0.5, 1.3, 2]), ox = pick([0, q(0, 9)]), oy = pick([0, q(0, 9)]); const u = (v) => +(v / k).toFixed(3);
  const [x, y, w, h] = R() < 0.3 ? [10, 12, pick([40, 60]), pick([30, 50])].map(u) : [u(q(5, 30)), u(q(5, 30)), u(q(20, 70)), u(q(20, 50))];
  const [iw, ih] = [Math.round(q(8, 90)), Math.round(q(8, 90))]; const src = await noise(iw, ih, i + 1);
  const mode = ['none', 'meet', 'slice'][i % 3], ax = pick(['Min', 'Mid', 'Max']), ay = pick(['Min', 'Mid', 'Max']);
  const f = mode === 'none' ? [w / iw, h / ih] : [0, 0].map(() => (mode === 'meet' ? Math.min : Math.max)(w / iw, h / ih));
  const [dx, dy] = [x + (w - iw * f[0]) * at[ax], y + (h - ih * f[1]) * at[ay]];
  const g = (c) => S(`<g transform="translate(${ox} ${oy}) scale(${k})">${c}</g>`); const par = mode === 'none' ? 'none' : `x${ax}Y${ay} ${mode}`;
  const ours = await shot(g(`<image href="${src}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="${par}"/>`));
  const row = {}; const img = (st, m) => `<img src="${src}" style="position:absolute;left:0;top:0;transform-origin:0 0;${st}transform:matrix(${m})">`;
  const whole = img('', [k * f[0], 0, 0, k * f[1], k * dx + ox, k * dy + oy]);
  if (mode !== 'slice') { row.img = await diff(ours, await shot(whole)); }
  else row.cover = await diff(ours, await shot(img(`width:${w * 1000}px;height:${h * 1000}px;object-fit:cover;object-position:${at[ax] * 100}% ${at[ay] * 100}%;`, [k / 1000, 0, 0, k / 1000, k * x + ox, k * y + oy])));
  for (const [n, v] of Object.entries(row)) { count[n] ??= [0, 0, 0]; count[n][0]++; const m = +v.split('/')[0]; if (m === 0) count[n][1]++; if (m <= 2) count[n][2]++; }
  say(i, par, `k=${k} o=${ox},${oy} to=${[x, y, w, h]} image=${iw}x${ih}`, JSON.stringify(row));
}
say('A', JSON.stringify(count), '(all, equal, within 2)');
const src = await noise(40, 20, 99), other = await noise(40, 20, 7); const I = (a) => S(`<image href="${src}" ${a}/>`), none = S('');
for (const [name, x, y] of [
  ['1', I('x="10" y="10"'), I('x="10" y="10" width="40" height="20"')], ['2', I('x="10" y="10" width="60"'), I('x="10" y="10" width="60" height="30"')], ['2 height', I('x="10" y="10" height="30"'), I('x="10" y="10" width="60" height="30"')],
  ['3', I('width="0" height="20"'), none], ['4', S('<image width="20" height="20"/>'), none], ['4 empty', S('<image href="" width="20" height="20"/>'), none], ['5', S(`<image xlink:href="${other}" href="${src}"/>`), I('')], ['5 xlink', S(`<image xlink:href="${src}"/>`), I('')],
  ['6', I('opacity="0.4" width="60"'), S(`<g opacity="0.4"><image href="${src}" width="60"/></g>`)], ['7', I('fill="#f00" stroke="#000" stroke-width="9" fill-opacity="0.2"'), I('')],
  ['8', I('width="60" height="60"'), I('width="60" height="60" preserveAspectRatio="xMidYMid meet"')], ['8 place', I('width="60" height="60"'), I('y="15" width="60" height="30"')],
  ['9 overflow visible = cut', I('x="20" y="20" width="30" height="30" preserveAspectRatio="xMidYMid slice" style="overflow:visible"'), I('x="20" y="20" width="30" height="30" preserveAspectRatio="xMidYMid slice"')],
  ['10', I('width="60" height="60" preserveAspectRatio="xMinYMin foo"'), I('width="60" height="60"')], ['10 only align', I('width="60" height="60" preserveAspectRatio="xMinYMin"'), I('width="60" height="30"')],
  ['11', S(`<clipPath id="c" clipPathUnits="objectBoundingBox"><rect width="1" height="0.5"/></clipPath><image href="${src}" width="60" height="60" clip-path="url(#c)"/>`), S(`<clipPath id="c"><rect width="60" height="30"/></clipPath><image href="${src}" width="60" height="60" clip-path="url(#c)"/>`)],
  ['12', I('width="-5" height="30"'), I('height="30"')], ['13 slice whole pixels', I('x="20" y="20" width="30" height="20" preserveAspectRatio="xMinYMin slice"'), S(`<clipPath id="c"><rect x="20" y="20" width="30" height="20"/></clipPath><g clip-path="url(#c)"><image href="${src}" x="20" y="20"/></g>`)],
  ['14 percent', I('x="10%" y="10%" width="50%" height="30%"'), I('x="12" y="10" width="60" height="30"')], ['15 none without sizes', I('width="60" preserveAspectRatio="none"'), I('width="60" height="30"')],
]) say('B', name, await diff(await shot(x), await shot(y)));
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');

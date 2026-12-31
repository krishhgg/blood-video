// Records what a <clipPath> does to the contents of an <svg> in Chromium, for shape_clip.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   GENERATOR=short SEED=4711 N=120 node pkg/scene/testdata/capture_shape_clips.mjs OUT.txt    (from the root of the repository)
//
// Every line compares two pictures: the largest difference of a channel, and the pixels that differ. A: a random box in a <clipPath> with
// the same box in the functions inset() and ellipse() of CSS, and with the same <clipPath> around a group that is isolated. B: single
// rules, each with a drawing that says the same in another way.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lines = []; const say = (...l) => lines.push(l.join(' '));
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
// The generator `short` runs into one cycle of 10,466 numbers from any seed, so two seeds give many of the same drawings.
// `shape-clips.txt` was recorded with it: GENERATOR=short SEED=4711 gives those again.
let s = Number(process.env.SEED ?? 11);
const short = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const long = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = process.env.GENERATOR === 'short' ? short : long;
const q = (a, b, n = 2) => +(a + R() * (b - a)).toFixed(n); const pick = (l) => l[Math.floor(R() * l.length)];
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb'] }); const p = await b.newPage({ viewport: { width: 300, height: 300 } });
const shot = async (h) => { await p.setContent(`<body style="margin:0;background:#fff">${h}`); return (await p.screenshot({ clip: { x: 0, y: 0, width: 120, height: 100 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(120, 100).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 120, 100).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 0) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const S = (i) => `<svg style="display:block" width="120" height="100" fill="none">${i}</svg>`;
const body = '<rect x="10" y="8" width="60" height="50" fill="#1d3557"/><rect x="40" y="30" width="70" height="60" fill="#e63946"/><circle cx="60" cy="50" r="30" stroke="#2a9d8f" stroke-width="7"/><path d="M5 95L115 12" stroke="#000" stroke-width="3"/>';
let good = 0; const N = Number(process.env.N ?? 60);
for (let i = 0; i < N; i++) {
  const k = pick([1, 1, 1, 0.5, 1.3, 2]), ox = pick([0, q(0, 9)]), oy = pick([0, q(0, 9)]);
  const [x, y, w, h] = [q(12, 35), q(12, 35), q(20, 60), q(20, 50)]; const u = (v) => +(v / k).toFixed(4);
  const [X, Y, W, H] = [u(x), u(y), u(w), u(h)]; const r = u(q(2, 10)), ry = u(q(2, 10)); const kind = i % 4;
  const c = [`<rect x="${X}" y="${Y}" width="${W}" height="${H}"/>`, `<rect x="${X}" y="${Y}" width="${W}" height="${H}" rx="${r}" ry="${ry}"/>`, `<ellipse cx="${X + W / 2}" cy="${Y + H / 2}" rx="${W / 2}" ry="${H / 2}"/>`, `<circle cx="${X + W / 2}" cy="${Y + H / 2}" r="${W / 2}"/>`][kind];
  const css = [0, 1].includes(kind) ? `inset(${Y * k + oy}px ${120 - (X + W) * k - ox}px ${100 - (Y + H) * k - oy}px ${X * k + ox}px${kind ? ` round ${r * k}px / ${ry * k}px` : ''})` : `ellipse(${W / 2 * k}px ${(kind === 2 ? H : W) / 2 * k}px at ${(X + W / 2) * k + ox}px ${(Y + H / 2) * k + oy}px)`;
  const inner = `<g transform="translate(${ox} ${oy}) scale(${k})"><g clip-path="url(#c)"><g transform="scale(${1 / k}) translate(${-ox} ${-oy})">${body}</g></g></g>`;
  const ours = await shot(S(`<clipPath id="c">${c}</clipPath>${inner}`)); const d = await diff(ours, await shot(`<div style="width:120px;height:100px;clip-path:${css}">${S(body)}</div>`));
  const flat = await diff(ours, await shot(S(`<clipPath id="c">${c}</clipPath><g transform="translate(${ox} ${oy}) scale(${k})"><g clip-path="url(#c)"><g transform="scale(${1 / k}) translate(${-ox} ${-oy})" style="isolation:isolate">${body}</g></g></g>`)));
  if (+d.split('/')[0] <= 2) good++; say(i, kind, `k=${k} o=${ox},${oy} ${[x, y, w, h]}`, 'css', d, 'isolated', flat);
}
say('A', good, 'of', N);
const B = '<rect x="20" y="20" width="60" height="50" fill="#1d3557" stroke="#e63946" stroke-width="8" ATTR/>', G = '<g ATTR><rect x="20" y="20" width="60" height="30" fill="#1d3557"/><circle cx="80" cy="60" r="18" fill="#2a9d8f" stroke="#000" stroke-width="5"/></g>';
const on = (c, x, a = 'clip-path="url(#c)"') => S(`${c}${x.replace('ATTR', a)}`), C = (i, a = '') => `<clipPath id="c" ${a}>${i}</clipPath>`; const rect = '<rect x="30" y="10" width="40" height="45"/>', none = S('');
const plain = on(C(rect), B); const flat = `<filter id="f" x="-1" y="-1" width="3" height="3" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="4"/></filter>`;
for (const [name, x, y] of [
  ['1', on('', B), on('', B, '')], ['2 rect', on('<defs><rect id="c" width="9" height="9"/></defs>', B), on('', B, '')], ['2 pattern', on('<pattern id="c"/>', B), on('', B, '')],
  ['3', on(C(''), B), none], ['4 display', on(C('<rect width="50" height="50" display="none"/>'), B), none], ['4 visibility', on(C('<rect width="50" height="50" visibility="hidden"/>'), B), none],
  ['5', on(C('<rect x="30" y="10" width="40" height="45" fill="none" opacity="0" stroke="#000" stroke-width="20"/>'), B), plain],
  ['6 shape', on(C('<rect x="0.1" y="0.2" width="0.5" height="0.5"/>', 'clipPathUnits="objectBoundingBox"'), B), on(C('<rect x="26" y="30" width="30" height="25"/>'), B)],
  ['6 group', on(C('<rect x="0.1" y="0.2" width="0.5" height="0.5"/>', 'clipPathUnits="objectBoundingBox"'), G), on(C('<rect x="27.8" y="31.6" width="39" height="29"/>'), G)],
  ['6 circle', on(C('<circle cx=".5" cy=".5" r=".5"/>', 'clipPathUnits="objectBoundingBox"'), B), on(C('<ellipse cx="50" cy="45" rx="30" ry="25"/>'), B)],
  ['7', on(C('<rect x="10" y="5" width="20" height="20" transform="translate(5 3)"/>', 'transform="scale(2)"'), B), on(C('<rect x="30" y="16" width="40" height="40"/>'), B)],
  ['8 clipPath', on(`<clipPath id="d"><rect x="40" y="0" width="99" height="99"/></clipPath>${C(rect, 'clip-path="url(#d)"')}`, B), on(C('<rect x="40" y="10" width="30" height="45"/>'), B)],
  ['8 child', on(`<clipPath id="d"><rect x="40" y="0" width="99" height="99"/></clipPath>${C(rect.replace('/>', ' clip-path="url(#d)"/>'))}`, B), on(C('<rect x="40" y="10" width="30" height="45"/>'), B)],
  ['9', on(C(`<g>${rect}</g>`), B), none], ['10', on(C(rect), B, 'clip-path="url(#c)" transform="translate(9 4)"'), S(`${C(rect)}<g transform="translate(9 4)">${B.replace('ATTR', 'clip-path="url(#c)"')}</g>`)],
  ['11', on(`<g transform="translate(20 20)">${C(rect)}</g>`, B), plain], ['12', on(C('<rect width="1" height="1"/>', 'clipPathUnits="objectBoundingBox"'), '<path d="M10 20h80" stroke="#000" stroke-width="9" ATTR/>'), none],
  ['13', on(C('<rect x="25%" y="10%" width="50%" height="45%"/>'), B), on(C('<rect x="30" y="10" width="60" height="45"/>'), B)], ['14', on(C(`${rect}<rect x="60" y="50" width="30" height="30"/>`), B), on(C('<path d="M30 10h40v40h20v30h-30v-25h-30z"/>'), B)],
  ['15', on(C('<rect width="0" height="50"/>'), B), none], ['16 opacity', on(C(rect), B, 'clip-path="url(#c)" opacity="0.5"'), S(`${C(rect)}<g opacity="0.5">${B.replace('ATTR', 'clip-path="url(#c)"')}</g>`)],
  ['16 filter', on(C(rect) + flat, B, 'clip-path="url(#c)" filter="url(#f)"'), S(`${C(rect)}${flat}<g clip-path="url(#c)">${B.replace('ATTR', 'filter="url(#f)"')}</g>`)],
  ['17 around', on(`<g display="none">${C(rect)}</g>`, B), plain], ['18 none', on(C(rect), B, 'clip-path="url(#c)" style="clip-path:none"'), on('', B, '')], ['18 style', on(C(rect), B, 'style="clip-path:url(#c)"'), plain],
  ['19', on(C(`<title>x</title>${rect}`), B), plain], 
  ['22 child 0 radius', on(C('<circle r="0"/>'), B), none], ['23 bad units', on(C(rect, 'clipPathUnits="x"'), B), plain],
  ['20 = nothing', on(C('<rect x="10%" y="20%" width="50%" height="50%"/>', 'clipPathUnits="objectBoundingBox"'), B), none],
  ['24 two links same id = first', on(C(rect) + C('<rect width="9" height="9"/>'), B), plain],
  ['27 first unknown child', on(C(`<image width="99" height="99"/>${rect}`), B), plain],
  ['28 clipPath in another svg', `<svg width="0" height="0" style="position:absolute">${C(rect)}</svg>${S(B.replace('ATTR', 'clip-path="url(#c)"'))}`, plain],
  ['30 clip on <svg> itself', `<svg style="display:block" width="120" height="100" clip-path="url(#c)">${C(rect)}${B}</svg>`, plain],
  ['31 link with a colour', on(C(rect), B, 'clip-path="url(#c) red"'), on('', B, '')],
]) say('B', name, await diff(await shot(x), await shot(y)));
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');

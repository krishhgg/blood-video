// Records how Chromium draws a <foreignObject> in an <svg>, for foreign.blood. What we expected is in foreign-expected.md.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   GENERATOR=short SEED=6203 N=160 ALONE=24 node pkg/scene/testdata/capture_foreign.mjs OUT.txt    (from the root of the repository)
//
// Every line compares two pictures: the largest difference of a channel, and the pixels that differ.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lines = []; const say = (...l) => lines.push(l.join(' '));
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
// The generator `short` runs into one cycle of 10,466 numbers from any seed, so two seeds give many of the same drawings.
// `foreign.txt` was recorded with it: GENERATOR=short SEED=6203 gives those again.
let s = Number(process.env.SEED ?? 5);
const short = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const long = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = process.env.GENERATOR === 'short' ? short : long;
const q = (a, b, n = 2) => +(a + R() * (b - a)).toFixed(n); const pick = (l) => l[Math.floor(R() * l.length)];
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text'] }); const p = await b.newPage({ viewport: { width: 300, height: 300 } });
const font = readFileSync('fixtures/fonts/poppins/Poppins-Regular.ttf').toString('base64');
const css = `@font-face{font-family:P;src:url(data:font/ttf;base64,${font})}body{margin:0;background:#fff;font:14px/1.3 P}`;
const shot = async (h) => { await p.setContent(`<!doctype html><style>${css}</style><body>${h}`); await p.evaluate(async () => { await document.fonts.load('14px P'); await document.fonts.ready; }); return (await p.screenshot({ clip: { x: 0, y: 0, width: 120, height: 100 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(120, 100).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 120, 100).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 0) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const S = (i, a = '') => `<svg style="position:absolute;left:0;top:0" width="120" height="100" ${a}>${i}</svg>`;
const F = (i, a) => `<foreignObject ${a}>${i}</foreignObject>`;
const icon = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#e63946" stroke-width="2"><path d="M4 12h16M12 4l8 8-8 8"/></svg>';
const N = Number(process.env.N ?? 60), ALONE = Number(process.env.ALONE ?? 24); const count = { A: [0, 0, 0, 0], alone: [0, 0, 0, 0] };
for (let i = 0; i < N + ALONE; i++) {
  const only = i >= N, k = only ? pick([0.5, 0.66, 0.6633, 1.3, 2]) : pick([0.5, 0.66, 0.6633, 1, 1, 1.3, 2]), ox = only ? 0 : pick([0, Math.round(q(0, 9)), q(0, 9)]), oy = only ? 0 : pick([0, Math.round(q(0, 9)), q(0, 9)]); const u = (v) => (R() < 0.5 ? Math.round(v / k) : +(v / k).toFixed(2));
  const [x, y, w, h] = [u(q(4, 20)), u(q(4, 20)), u(q(50, 85)), u(q(45, 65))]; const size = pick([9, 12, 14, 20, 30]) / (k > 1 ? k : 1); const c = pick(['#1d3557', '#2a9d8f', '#111']);
  const inner = [
    `<div style="height:100%;overflow:hidden;font-size:${size}px;color:${c}">Magic 9:41</div>`,
    `<div style="box-sizing:border-box;height:100%;overflow:hidden;background:linear-gradient(#ffffff40,#00000080);padding:3px;font-size:${size}px;color:${c}">May 20</div>`,
    `<div style="display:flex;flex-direction:column;justify-content:space-between;height:100%;overflow:hidden"><div style="height:12.5px;width:70%;background:${c}"></div><div style="display:flex;justify-content:space-between"><div style="width:20px;height:20px;border-radius:50%;background:#ffb70380"></div>${icon}</div></div>`,
    `<div style="position:relative;height:100%;overflow:hidden"><div style="position:absolute;right:3px;bottom:3px;width:30%;height:40%;border:1px solid ${c};border-radius:4px"></div><p style="margin:0;font-size:${size}px;opacity:0.6">ab</p></div>`,
  ][i % 4];
  const before = '<rect x="0" y="0" width="70" height="60" fill="#a8dadc"/>', after = '<circle cx="75" cy="65" r="14" fill="#e6394680"/>', cut = i % 3 === 2;
  const [cx, cy, cw, ch] = [q(8, 20), q(8, 20), q(40, 70), q(30, 50)], clip = `<clipPath id="c"><rect x="${cx}" y="${cy}" width="${cw}" height="${ch}" rx="8"/></clipPath>`;
  const ours = await shot(S(`${before}${cut ? `${clip}<g clip-path="url(#c)">` : ''}<g transform="translate(${ox} ${oy}) scale(${k})">${F(inner, `x="${x}" y="${y}" width="${w}" height="${h}"`)}</g>${cut ? '</g>' : ''}${after}`));
  // Chromium puts an element whose transform is a scale alone together first. So the <div> also moves by 3 px, and stands 3 px to the left for it.
  const as = (st, m, by) => { const d = `<div style="position:absolute;${st}width:${w}px;height:${h}px;overflow:hidden">${inner}</div>`; const t = `<div style="position:absolute;left:${-by}px;top:0;width:0;height:0;transform-origin:0 0;transform:${by ? `translate(${by}px,0) ` : ''}matrix(${m})">${d}</div>`; return `${S(before)}${cut ? `<div style="position:absolute;left:0;top:0;width:120px;height:100px;clip-path:inset(${cy}px ${120 - cx - cw}px ${100 - cy - ch}px ${cx}px round 8px)">${t}</div>` : t}${S(after)}`; };
  const placed = await diff(ours, await shot(as(`left:${x}px;top:${y}px;`, [k, 0, 0, k, ox, oy], 3))), other = only ? await diff(ours, await shot(as(`left:${x}px;top:${y}px;`, [k, 0, 0, k, 0, 0], 0))) : await diff(ours, await shot(as('left:0;top:0;', [k, 0, 0, k, ox + k * x, oy + k * y], 3)));
  const sum = count[only ? 'alone' : 'A'], [p1, o1] = [placed, other].map((v) => +v.split('/')[0]); sum[0]++; if (p1 <= 2) sum[1]++; if (p1 === 0) sum[2]++; if (o1 === 0) sum[3]++;
  say(only ? 'alone' : 'A', i, i % 4, cut ? 'clip' : '-', `k=${k} o=${ox},${oy} at=${[x, y, w, h]}`, 'placed', placed, only ? 'a scale alone' : 'moved', other);
}
say('A', `${count.A[1]} of ${count.A[0]} within 2, ${count.A[2]} equal; moved: ${count.A[3]} equal`);
say('alone', `${count.alone[1]} of ${count.alone[0]} within 2, ${count.alone[2]} equal; beside a scale alone: ${count.alone[3]} equal`);
const D = (st, i = '') => `<div style="${st}">${i}</div>`, none = S(''), at = 'x="20" y="15" width="60" height="50"', big = D('width:90px;height:80px;background:#1d3557'), fill = D('width:100%;height:100%;background:#1d3557');
const same = (st, i = '') => D(`position:absolute;left:20px;top:15px;width:60px;height:50px;${st}`, i), box = same('background:#1d3557');
for (const [name, x, y] of [
  ['1 cut', S(F(big, at)), box], ['1 visible', S(F(big, at)), D('position:absolute;left:20px;top:15px;width:90px;height:80px;background:#1d3557')],
  ['2', S(F(big, `${at} style="overflow:visible"`)), D('position:absolute;left:20px;top:15px;width:90px;height:80px;background:#1d3557')],
  ['3 width 0', S(F(big, 'x="20" y="15" width="0" height="50"')), none], ['3 height 0', S(F(big, 'x="20" y="15" width="60" height="0"')), none], ['3 no width', S(F(big, 'x="20" y="15" height="50"')), none],
  ['3 no height', S(F(big, 'x="20" y="15" width="60"')), none], ['3 none', S(F(big, '')), none], ['3 negative', S(F(big, 'width="-60" height="50"')), none],
  ['4 no viewBox', S(F(fill, 'x="10%" y="10%" width="50%" height="50%"')), D('position:absolute;left:12px;top:10px;width:60px;height:50px;background:#1d3557')],
  ['4 viewBox', S(F(fill, 'x="10%" y="10%" width="50%" height="50%"'), 'viewBox="0 0 240 200"'), D('position:absolute;left:12px;top:10px;width:60px;height:50px;background:#1d3557')],
  ...[['as it is', 111.3, 90.7], ['whole pixels', 111, 91], ['cut to 1/64', 111.296875, 90.6875]].map(([n, w, h]) => [`4 broken size, ${n}`, `<svg style="position:absolute;left:0;top:0;width:111.3px;height:90.7px">${F(D('position:absolute;right:0;bottom:0;width:20.5px;height:10.5px;background:#1d3557'), 'width="100%" height="100%"')}</svg>`, D(`position:absolute;left:0;top:0;width:${w}px;height:${h}px`, D('position:absolute;right:0;bottom:0;width:20.5px;height:10.5px;background:#1d3557'))]),
  ...[['as it is', 60.013], ['cut to 1/64', 60], ['up to 1/64', 60.015625]].map(([n, w]) => [`5 width 60.013 under scale(16), ${n}`, S(`<g transform="translate(-900 0) scale(16)">${F(D('position:absolute;right:0;top:0;width:1px;height:5px;background:#1d3557'), 'width="60.013" height="9"')}</g>`), D(`position:absolute;left:0;top:0;width:${w}px;height:9px;transform-origin:0 0;transform:matrix(16,0,0,16,-900,0)`, D('position:absolute;right:0;top:0;width:1px;height:5px;background:#1d3557'))]),
  ['5', S(F(D('width:50%;height:40%;background:#1d3557'), at)), D('position:absolute;left:20px;top:15px;width:30px;height:20px;background:#1d3557')],
  ['6 absolute', S(F(D('position:absolute;right:0;bottom:0;width:20px;height:10px;background:#1d3557'), at)), D('position:absolute;left:60px;top:55px;width:20px;height:10px;background:#1d3557')],
  ['6 fixed inside', S(F(D('position:fixed;right:0;bottom:0;width:20px;height:10px;background:#1d3557'), at)), D('position:absolute;left:60px;top:55px;width:20px;height:10px;background:#1d3557')],
  ['6 fixed outside', S(F(D('position:fixed;left:0;top:0;width:20px;height:10px;background:#1d3557'), at)), none], ['6 fixed at the page', S(F(D('position:fixed;left:0;top:0;width:20px;height:10px;background:#1d3557'), at)), D('position:absolute;left:0;top:0;width:20px;height:10px;background:#1d3557')],
  ['7', S(`${F(D('position:relative;z-index:99;width:60px;height:50px;background:#1d3557'), at)}<rect x="40" y="30" width="60" height="50" fill="#e63946"/>`), box + D('position:absolute;left:40px;top:30px;width:60px;height:50px;background:#e63946')],
  ['8', S(F(D('margin-top:10px;height:20px;background:#1d3557'), at)), D('position:absolute;left:20px;top:25px;width:60px;height:20px;background:#1d3557')],
  ['9', S(`<g color="#e63946" font-size="20">${F('ab', at)}</g>`), same('color:#e63946;font-size:20px', 'ab')], ['9 fill', S(`<g fill="#e63946">${F('ab', at)}</g>`), same('', 'ab')],
  ['11', S(F(icon, at)), same('', icon)], ['12', S(F(fill, at) + F(D('width:100%;height:100%;background:#e63946'), 'x="40" y="30" width="60" height="50"')), box + D('position:absolute;left:40px;top:30px;width:60px;height:50px;background:#e63946')],
  ['13', S(F(fill, `${at} style="display:none"`)), none], ['13 group', S(`<g display="none">${F(fill, at)}</g>`), none], ['14', S(F('one two three four', at)), same('overflow:hidden', 'one two three four')],
]) say('B', name, await diff(await shot(x), await shot(y)));
// Made by a script, as React does: the HTML parser would close the <svg>.
await p.setContent(`<!doctype html><style>${css}</style><body>${none}`); await p.evaluate(() => { for (const ns of ['http://www.w3.org/2000/svg', 'http://www.w3.org/1999/xhtml']) { const d = document.createElementNS(ns, 'div'); d.setAttribute('style', 'display:block;width:60px;height:50px;background:#1d3557'); d.append('ab'); document.querySelector('svg').append(d); } });
say('B', '10', await diff((await p.screenshot({ clip: { x: 0, y: 0, width: 120, height: 100 } })).toString('base64'), await shot(none)));
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');

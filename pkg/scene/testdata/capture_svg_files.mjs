// Records how Chromium draws an SVG file in an <img>, for svg_file.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   SEED=4711 N=120 node pkg/scene/testdata/capture_svg_files.mjs OUT.txt    (from the root of the repository)
//
// Every line compares two pictures: the largest difference of a channel, and the pixels that differ. A: a random drawing in a random place, with
// the same drawing written into the page, laid out in the size of the <img>, stretched to its box in whole pixels and cut off there. The box
// is also under a scale or a turn. B: single rules. C: sizes, as natural size : size of the <img>.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const lines = []; const say = (...l) => lines.push(l.join(' '));
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
let s = Number(process.env.SEED ?? 5); const R = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const q = (a, b, n = 2) => +(a + R() * (b - a)).toFixed(n); const pick = (l) => l[Math.floor(R() * l.length)]; const color = () => '#' + [0, 0, 0].map(() => pick(['1b', '4d', '88', 'c4', 'ff'])).join('');
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb'] }); const p = await b.newPage({ viewport: { width: 400, height: 300 } });
const put = async (h) => { await p.setContent(`<style>body{margin:0;background:#fff}img,svg{display:block}</style>${h}`); await p.evaluate(() => Promise.all([...document.querySelectorAll('img')].map((i) => i.decode().catch(() => {})))); };
const shot = async (h) => { await put(h); return (await p.screenshot()).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(400, 300).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 400, 300).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 0) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const url = (t) => 'data:image/svg+xml;base64,' + Buffer.from(t).toString('base64'); const NS = 'xmlns="http://www.w3.org/2000/svg"';
const file = (a, i) => `<svg ${NS} ${a}>${i}</svg>`; const at = (x, y, i, c = '') => `<div style="position:absolute;left:${x}px;top:${y}px;${c}">${i}</div>`;
const drawing = (w, h) => { const out = []; for (let i = 0; i < 5; i++) { const [x, y] = [q(-w * 0.2, w), q(-h * 0.2, h)]; out.push(pick([() => `<rect x="${x}" y="${y}" width="${q(3, w)}" height="${q(3, h)}" fill="${color()}"/>`, () => `<circle cx="${x}" cy="${y}" r="${q(2, w / 2)}" fill="${color()}" opacity="${q(0.3, 1)}"/>`, () => `<path d="M${x} ${y}C${q(0, w)} ${q(0, h)} ${q(0, w)} ${q(0, h)} ${q(0, w)} ${q(0, h)}" fill="none" stroke="${color()}" stroke-width="${q(0.5, 5)}"/>`, () => `<g transform="rotate(${q(-40, 40)})"><rect x="${x}" y="${y}" width="${q(3, w)}" height="${q(3, h)}" fill="${color()}" stroke="${color()}"/></g>`])()); } return out.join(''); };
const count = {};
for (let i = 0; i < Number(process.env.N ?? 60); i++) {
  const [w, h] = [Math.round(q(20, 120)), Math.round(q(20, 120))], view = i % 2 === 0, inner = drawing(w, h); const kind = ['whole', 'fraction', 'fraction', 'scale', 'turn'][i % 5];
  const f = kind === 'whole' || R() < 0.3 ? 0 : 2; const [x, y, W, H] = [q(20, 60, f), q(20, 60, f), q(20, 150, f), q(20, 120, f)];
  const outer = kind === 'scale' ? `transform-origin:0 0;transform:scale(${pick([0.6, 1.5, 1.7, 2])})` : kind === 'turn' ? `transform:rotate(${q(-30, 30)}deg)` : '';
  // A browser keeps places and sizes in 1/64 px.
  const u = (v) => Math.floor(v * 64) / 64; const [l, t, r, d] = [Math.round(u(x)), Math.round(u(y)), Math.round(u(x) + u(W)), Math.round(u(y) + u(H))];
  const ours = await shot(at(0, 0, at(x, y, `<img style="width:${W}px;height:${H}px" src="${url(file(`width="${w}" height="${h}"${view ? ` viewBox="0 0 ${w} ${h}"` : ''}`, inner))}">`), 'width:300px;height:200px;' + outer));
  const [ox, oy] = [(r - l) / u(W), (d - t) / u(H)];
  const same = view ? (() => { const k = Math.min(u(W) / w, u(H) / h); return [k * ox, 0, 0, k * oy, ((u(W) - w * k) / 2) * ox, ((u(H) - h * k) / 2) * oy]; })() : [(r - l) / w, 0, 0, (d - t) / h, 0, 0];
  const other = await shot(at(0, 0, at(l, t, `<svg width="${r - l}" height="${d - t}"><g transform="matrix(${same.join(' ')})">${inner}</g></svg>`), 'width:300px;height:200px;' + outer));
  const got = await diff(ours, other); const m = +got.split('/')[0]; const key = `${kind}${view ? ' viewBox' : ''}`; count[key] ??= [0, 0, 0]; count[key][0]++; if (m === 0) count[key][1]++; if (m <= 2) count[key][2]++;
  say(i, key, `${w}x${h}`, `to=${[x, y, W, H]}`, outer.replace('transform-origin:0 0;', ''), got);
}
say('A', JSON.stringify(count), '(all, equal, within 2)');
const V = 'width="100" height="75" viewBox="0 0 100 75"', I = (t, c = '') => at(20, 30, `<img alt="" src="${url(t)}">`, c), box = '<rect width="50" height="50"/>', own = at(20, 30, file(V, box));
for (const [name, x, y] of [
  ['currentColor is black', I(file(V, '<rect width="50" height="50" fill="currentColor"/>'), 'color:red'), own], ['fill of the page does nothing', I(file(V, box), 'fill:red'), own],
  ['overflow: visible on the outer <svg> does nothing', I(file(V + ' style="overflow:visible"', '<rect x="80" width="90" height="50"/>')), at(20, 30, file(V, '<rect x="80" width="20" height="50"/>'))],
  ['x and y on the outer <svg> do nothing', I(file(V + ' x="9" y="9"', box)), own], ['a class without a style sheet does nothing', I(file(V + ' class="a"', box.replace(' ', ' class="b" '))), own],
  ['enable-background does nothing', I(file(V + ' enable-background="new 0 0 9 9" style="enable-background:new 0 0 9 9"', box)), own], ['a script does not run', I(file(V, box + '<script>document.querySelector("rect").setAttribute("width", 99)</script>')), own],
  ['wrong XML draws nothing', I(file(V, '<rect width="50" height="50">')), ''], ['no xmlns draws nothing', I(`<svg ${V}>${box}</svg>`), ''],
  ['a style sheet counts (large)', I(file(V, `<style>rect{fill:red}</style>${box}`)), own], ['opacity 0.5 on an <img> with one shape', I(file(V, box), 'opacity:.5'), at(20, 30, file(V, box), 'opacity:.5')],
]) say('B', name, await diff(await shot(x), await shot(y)));
for (const a of [V, 'width="60" viewBox="0 0 100 75"', 'viewBox="0 0 100 75"', 'width="100%" height="100%" viewBox="0 0 100 75"', 'width="24.5" height="10.3"', 'width="60"', '']) {
  const out = []; for (const [c, i] of [['position:absolute', ''], ['position:absolute', 'width:100px'], ['position:absolute', 'height:33px'], ['display:flex', 'height:33px'], ['width:70px', '']]) { await put(`<div style="${c}"><img style="${i}" src="${url(file(a, box))}"></div>`); out.push(await p.evaluate(() => { const i = document.querySelector('img'), r = i.getBoundingClientRect(); return `${i.naturalWidth}x${i.naturalHeight}:${r.width}x${r.height}`; })); }
  say('C', a || 'nothing', '|', out.join('  '));
}
// D: files without a `viewBox` that lack a side, in boxes of other sizes. The two numbers: as if the missing side were 300 or 150, and as if it were as long as
// that of the <img>, so that it is not stretched that way.
const parts = '<rect x="5" y="4" width="21" height="17" fill="#1b4d5c"/><circle cx="40" cy="20" r="13" fill="#a63d40"/><rect x="50%" y="25%" width="25%" height="50%" fill="#d9a441"/>';
for (const [w, h] of [[60, null], [null, 40], [null, null], [60, 40]]) for (const [W, H] of [[60, 150], [100, 150], [60, 33], [300, 40], [90, 90], [150, 40], [300, 150]]) {
  const shown = await shot(at(20, 30, `<img style="width:${W}px;height:${H}px" src="${url(file([w && `width="${w}"`, h && `height="${h}"`].filter(Boolean).join(' '), parts))}">`));
  const as = async (nw, nh) => diff(shown, await shot(at(20, 30, `<svg width="${W}" height="${H}" viewBox="0 0 ${nw} ${nh}" preserveAspectRatio="none">${parts}</svg>`)));
  say('D', `width=${w ?? '-'} height=${h ?? '-'} in ${W}x${H}:`, await as(w ?? 300, h ?? 150), await as(w ?? W, h ?? H));
}
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');

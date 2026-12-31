// Records where Chromium puts the letters of a <text> in an <svg>, for svg_text.blood.
//
//   npm install playwright-core@1.66.1 && npx playwright-core install chromium-headless-shell
//   SEED=4711 N=400 node pkg/scene/testdata/capture_svg_text.mjs TEXTS.tsv RULES.txt    (from the root of the repository)
//
// TEXTS.tsv: random texts in an <svg> of 300 by 100 px. Each line has the viewBox, the <text>, and the place of each letter on its
// baseline, in units of the drawing. Chromium does not count `dominant-baseline` in a place, so it is read from the box of the letter.
// RULES.txt: single rules, each with a drawing that says the same in another way: the largest difference and the pixels that differ.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const rules = [];
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright-core');
// The first generator goes beyond the whole numbers of a double and repeats itself after 10,466 numbers, so a second seed gives no fresh texts.
// `svg-texts.tsv` was recorded with it: GENERATOR=short SEED=4711 gives those again.
let s = Number(process.env.SEED ?? 3) >>> 0;
const short = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };
const long = () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const R = process.env.GENERATOR === 'short' ? short : long;
const q = (a, b, n = 2) => +(a + R() * (b - a)).toFixed(n); const pick = (l) => l[Math.floor(R() * l.length)];
const face = (n, w, f) => `@font-face{font-family:"${n}";font-weight:${w};src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${f}.ttf`).toString('base64')})}`;
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--force-color-profile=srgb', '--disable-lcd-text'] }); const p = await b.newPage({ viewport: { width: 400, height: 200 } });
await p.setContent(`<style>${face('Poppins', 400, 'poppins/Poppins-Regular')}${face('Poppins', 700, 'poppins/Poppins-Bold')}${face('PT Serif', 400, 'ptserif/PT_Serif-Web-Regular')}${face('PT Serif', 700, 'ptserif/PT_Serif-Web-Bold')}body{margin:0;background:#fff;font-family:Poppins}</style><main></main>`);
await p.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const put = (h) => p.evaluate((h) => { document.querySelector('main').innerHTML = h; }, h);
const shot = async (h) => { await put(h); return (await p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 100 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(300, 100).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 300, 100).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 0) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const S = (i, a = '') => `<svg style="display:block;overflow:visible" width="300" height="100" ${a}>${i}</svg>`; const T = (a, t = 'AVATAR Töne fi 12') => `<text ${a}>${t}</text>`;
const both = async (n, x, y) => rules.push(n + ' ' + await diff(await shot(x), await shot(y)));
const measure = async (h) => { await put(h); return p.evaluate(() => { const t = document.querySelector('text'); const n = t.getNumberOfChars(); return { length: t.getComputedTextLength(), tops: [t.getExtentOfChar(0).y, t.getExtentOfChar(0).height], starts: [...Array(n)].map((_, i) => t.getStartPositionOfChar(i)).map((v) => [v.x, v.y]) }; }); };
const lines = []; const N = Number(process.env.N ?? 400);
for (let i = 0; i < N; i++) {
  const k = pick([1, 1, 0.37, 0.5, 0.83, 1.3, 2, 3.7]), size = +(q(9, 40, 1) / pick([1, k])).toFixed(3), family = pick(['Poppins', 'PT Serif']), anchor = pick(['start', 'middle', 'end']);
  const word = () => pick(['AVATAR', 'Wave, To.', 'Töne 12', 'fi fl 3/4', 'LT Yo', 'illicit', 'We  go\n on ', 'V.']); const far = () => q(-9, 60, 1); const extra = pick(['', '', ` letter-spacing="${q(-2, 5, 1)}"`]);
  const span = (d) => { const own = pick(['', '', ` dy="${q(-9, 9, 1)}"`, ` dx="${q(-5, 9, 1)}"`, ` x="${far()}"`, ` y="${far()}"`, ` x="${far()}" dy="1.2em"`, ' font-weight="700"', ` font-size="${q(9, 30, 1)}"`, ' fill="#f00"']); return `<tspan${own}>${word()}${d > 0 && R() < 0.3 ? span(d - 1) : ''}</tspan>`; };
  const baseline = i % 4 === 0 ? pick(['middle', 'central', 'hanging', 'mathematical', 'text-before-edge', 'text-after-edge', 'ideographic']) : 'auto';
  const inside = i % 4 === 0 ? word() : pick([() => word(), () => span(1) + span(0), () => `${word()}${span(1)}${word()}`, () => `\n  ${span(0)}\n  ${span(1)}\n`])();
  const make = (l) => `<text x="${far()}" y="${far()}" font-family="${family}" font-size="${size}" text-anchor="${anchor}"${extra}${l === 'auto' ? '' : ` dominant-baseline="${l}"`}>${inside}</text>`;
  const seed = s; const text = make(baseline); s = seed; const plain = make('auto'); const view = `0 0 ${+(300 / k).toFixed(4)} ${+(100 / k).toFixed(4)}`;
  const m = await measure(S(text, `viewBox="${view}"`)), o = await measure(S(plain, `viewBox="${view}"`)); const down = m.tops[0] - o.tops[0];
  lines.push([view, text.replaceAll('\n', '\\n'), m.starts.map(([x, y]) => `${+x.toFixed(4)},${+(y + down).toFixed(4)}`).join(' ')].join('\t'));
}
const F = 'font-family="PT Serif"';
const G = (a, i = 'Wave 12') => T(`x="150" y="50" font-size="24" ${F} ${a}`, i);
await both('9 dx dy', S(G('dx="3" dy="4"')), S(T('x="153" y="54" font-size="24" ' + F, 'Wave 12')));
await both('9 size in px style', S(G('style="font-size:30px"')), S(T('x="150" y="50" font-size="30" ' + F, 'Wave 12')));
await both('9 fill-opacity', S(G('fill-opacity="0.5"')), S(G('fill="rgba(0,0,0,.5)"')));
await both('9 color does nothing', S(G('style="color:red"')), S(G('')));
await both('9 display none tspan', S(G('', 'Wa<tspan display="none">xx</tspan>ve 12')), S(G('')));
await both('9 middle anchor over tspans (not 0: each part is rounded up to 1/64 px)', S(G('text-anchor="middle"', 'Wa<tspan fill="#000">ve</tspan> 12')), S(G('text-anchor="middle"')));
await both('9 white-space of the page', `<div style="white-space:pre">${S(G('', 'Wave  12'))}</div>`, S(G('', 'Wave 12')));
await both('9 text-transform of the page', `<div style="text-transform:uppercase">${S(G(''))}</div>`, S(G('', 'WAVE 12')));
await both('9 no size = page', `<div style="font-size:24px">${S(T('x="150" y="50" ' + F, 'Wave 12'))}</div>`, S(G('')));
await both('9 page letter-spacing', `<div style="letter-spacing:2px">${S(G(''))}</div>`, S(G('letter-spacing="2"')));
await both('10 text-fill-color of the page does nothing', `<div style="-webkit-text-fill-color:red">${S(G(''))}</div>`, S(G('')));
await both('10 text-align does nothing', `<div style="text-align:right">${S(G(''))}</div>`, S(G('')));
await both('10 line-height does nothing', `<div style="line-height:3">${S(G(''))}</div>`, S(G('')));
await both('10 tabular-nums = own', `<div style="font-variant-numeric:tabular-nums">${S(G(''))}</div>`, S(G('style="font-variant-numeric:tabular-nums"')));
await both('10 tabular-nums differs from none (large, if the font has other digits)', `<div style="font-variant-numeric:tabular-nums">${S(G(''))}</div>`, S(G('')));
await both('10 font-kerning none = own', `<div style="font-kerning:none">${S(G('', 'AVAV'))}</div>`, S(G('style="font-kerning:none"', 'AVAV')));
await both('10 font-kerning none differs (large)', `<div style="font-kerning:none">${S(G('', 'AVAV'))}</div>`, S(G('', 'AVAV')));
await both('10 word-spacing = own', `<div style="word-spacing:9px">${S(G(''))}</div>`, S(G('word-spacing="9"')));
await both('10 underline of the page does nothing', `<div style="text-decoration:underline">${S(G(''))}</div>`, S(G('')));
await both('10 text-shadow of the page (large)', `<div style="text-shadow:3px 3px red">${S(G(''))}</div>`, S(G('')));
await both('10 text-indent does nothing', `<div style="text-indent:30px">${S(G(''))}</div>`, S(G('')));
await both('10 dominant-baseline is inherited', `<div style="">${S('<g dominant-baseline="middle" text-anchor="end">' + G('') + '</g>')}</div>`, S(G('dominant-baseline="middle" text-anchor="end"')));
await both('19', S(T(`x="9" y="40" font-size="30" fill="none"`)), S('')); await both('20', S(T(`x="9" y="40" font-size="0"`)), S(''));
await both('21 opacity of a <tspan> counts (large)', S(T(`x="9" y="40" font-size="30"`, 'AV<tspan opacity="0.2">AV</tspan>')), S(T(`x="9" y="40" font-size="30"`, 'AVAV')));
await both('26 baseline on tspan', S(T(`x="9" y="40" font-size="30" ${F}`, '<tspan dominant-baseline="middle">AV</tspan>')), S(T(`x="9" y="40" font-size="30" dominant-baseline="middle" ${F}`, 'AV')));
await both('27 em in dy', S(T(`x="9" y="40" font-size="30" ${F}`, '<tspan dy="1em">AV</tspan>')), S(T(`x="9" y="70" font-size="30" ${F}`, 'AV')));
await both('29 overlapping opacity', S(T(`x="9" y="40" font-size="30" letter-spacing="-9" opacity="0.5" ${F}`, 'AVAV')), S(`<g opacity="0.5">${T(`x="9" y="40" font-size="30" letter-spacing="-9" ${F}`, 'AVAV')}</g>`));
await both('30 transforms of CSS around do not count for the size (0 at 1.7)', S(`<g transform="scale(1.7)">${G('')}</g>`), `<div style="transform-origin:0 0;transform:scale(1.7)">${S(G(''))}</div>`);
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');
writeFileSync(process.argv[3], rules.join('\n') + '\n');

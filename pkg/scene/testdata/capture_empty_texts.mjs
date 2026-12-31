// Records what Chromium does with parts of a <text> that have the size 0, for svg_text.blood.
//
//   npm install playwright-core@1.66.1 && npx playwright-core install chromium-headless-shell
//   SEED=5 N=300 node pkg/scene/testdata/capture_empty_texts.mjs TEXTS.tsv RULES.txt    (from the root of the repository)
//
// TEXTS.tsv: random texts, each with a <tspan> of the size 0, some with parts that step back beyond the start. The viewBox, the <text>, and the place of each letter that has a size.
// RULES.txt: single drawings, each beside others that may be the same: the largest difference and the pixels that differ.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const rules = [];
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright-core');
let state = Number(process.env.SEED ?? 3) >>> 0; const R = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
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
const lines = []; const N = Number(process.env.N ?? 300);
while (lines.length < N) {
  const k = pick([1, 1, 0.5, 1.3, 2]), family = pick(['Poppins', 'PT Serif']);
  const word = () => pick(['AVATAR', 'Wave, To.', 'Töne 12', 'LT Yo', 'V.', 'A', 'W', ' ', ' AV ', 'To ']);
  const place = () => pick(['', '', '', ` dy="${q(-9, 9, 1)}"`, ` dx="${q(-5, 9, 1)}"`, ` dx="${q(-60, 9, 1)}"`, ` x="${q(-9, 60, 1)}"`, ` y="${q(-9, 60, 1)}"`, ` x="${q(-9, 60, 1)}" dy="1.2em"`]);
  const none = () => `<tspan font-size="0"${place()}${pick(['', '', ' letter-spacing="3"'])}>${word()}${R() < 0.2 ? `<tspan font-size="${q(9, 30, 1)}"${place()}>${word()}</tspan>` : ''}</tspan>`;
  const part = () => pick([word, word, none, () => `<tspan${place()}>${word()}</tspan>`, () => `<tspan font-size="${q(9, 30, 1)}"${place()}>${word()}</tspan>`])();
  const inside = `${part()}${none()}${part()}${R() < 0.5 ? part() : ''}`;
  const text = `<text x="${q(-9, 60, 1)}" y="${q(-9, 60, 1)}" font-family="${family}" font-size="${q(9, 40, 1)}" text-anchor="${pick(['start', 'middle', 'end'])}"${pick(['', '', ` letter-spacing="${q(-2, 5, 1)}"`])}>${inside}</text>`;
  const view = `0 0 ${+(300 / k).toFixed(4)} ${+(100 / k).toFixed(4)}`;
  await put(S(text, `viewBox="${view}"`));
  const places = await p.evaluate(() => { const t = document.querySelector('text'); const out = []; let at = 0;
    // Letters that white space rules take away are no letters of the text, so the size is asked by the height of the box of each one.
    const n = t.getNumberOfChars(); for (; at < n; at++) { if (t.getExtentOfChar(at).height > 0) { const v = t.getStartPositionOfChar(at); out.push(`${+v.x.toFixed(4)},${+v.y.toFixed(4)}`); } } return out.join(' '); });
  lines.push([view, text, places].join('\t'));
}
const F = 'font-family="PT Serif"'; const G = (i, a = '') => T(`x="90" y="50" font-size="30" ${F} ${a}`, i);
const none = await shot(S(''));
const against = async (name, h, others) => { const one = await shot(h); const out = [`${name}: nothing ${await diff(one, none)}`]; for (const [n, o] of others) out.push(`${n} ${await diff(one, await shot(o))}`); rules.push(out.join(', ')); };
const Z = (i, a = '') => `<tspan font-size="0" ${a}>${i}</tspan>`;
await against('text: part of the size 0', S(G('A' + Z('x') + 'V')), [['without it, one text', S(G('AV'))], ['two elements', S(G('A<tspan>V</tspan>'))], ['no kerning', S(G('AV', 'style="font-kerning:none"'))]]);
await against('text: only the size 0', S(G(Z('AV'))), []);
await against('text: size 0 with letter-spacing', S(G('A' + Z('xx', 'letter-spacing="5"') + 'V')), [['no room', S(G('A' + Z('xx') + 'V'))], ['room of 5 for each', S(G('A' + Z('xx') + '<tspan dx="10">V</tspan>'))]]);
await against('text: size 0 with x', S(G('A' + Z('x', 'x="150"') + 'V')), [['the rest is there', S(G('A<tspan x="150">V</tspan>'))], ['the rest is not', S(G('A' + Z('x') + 'V'))]]);
await against('text: size 0 with dy', S(G('A' + Z('x', 'dy="15"') + 'V')), [['the rest is there', S(G('A<tspan dy="15">V</tspan>'))], ['the rest is not', S(G('A' + Z('x') + 'V'))]]);
for (const size of ['0.001', '0.004', '0.005', '0.0099', '0.01', '0.02']) await against(`text: size ${size}`, S(G(`A<tspan font-size="${size}">xxxx</tspan>V`)), [['size 0', S(G('A' + Z('xxxx') + 'V'))]]);
await b.close();
writeFileSync(process.argv[2], lines.join('\n') + '\n');
writeFileSync(process.argv[3], rules.join('\n') + '\n');

// Records what Chromium draws for dashed lines that have no length or nearly none, for svg.blood.
//
//   npm install playwright-core@1.66.1 && npx playwright-core install chromium-headless-shell
//   node pkg/scene/testdata/capture_empty_dashes.mjs empty-dashes.txt    (from the root of the repository)
//
// Each line of the file: a drawing beside an empty one and beside the same without dashes. The largest difference and the pixels that differ.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const rules = [];
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright-core');
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--force-color-profile=srgb', '--disable-lcd-text'] }); const p = await b.newPage({ viewport: { width: 400, height: 200 } });
await p.setContent('<style>body{margin:0;background:#fff}</style><main></main>');
const put = (h) => p.evaluate((h) => { document.querySelector('main').innerHTML = h; }, h);
const shot = async (h) => { await put(h); return (await p.screenshot({ clip: { x: 0, y: 0, width: 300, height: 100 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(300, 100).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 300, 100).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0, n = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])); if (d > 0) n++; m = Math.max(m, d); } return `${m}/${n}`; }, [x, y]);
const S = (i, a = '') => `<svg style="display:block;overflow:visible" width="300" height="100" ${a}>${i}</svg>`;
const none = await shot(S(''));
const against = async (name, h, others) => { const one = await shot(h); const out = [`${name}: nothing ${await diff(one, none)}`]; for (const [n, o] of others) out.push(`${n} ${await diff(one, await shot(o))}`); rules.push(out.join(', ')); };
const L = (d, a) => `<path d="${d}" fill="none" stroke="#000" stroke-width="20" ${a}/>`;
for (const cap of ['butt', 'round', 'square']) for (const [what, d] of [['no length', 'M50 50L50 50'], ['no length, closed', 'M50 50L50 50Z'], ['only a start', 'M50 50'], ['only a start, closed', 'M50 50Z'], ['0.0000001 px', 'M50 50h1e-7'], ['0.001 px', 'M50 50h0.001'], ['0.01 px', 'M50 50h0.01'], ['1 px', 'M50 50h1'], ['two points', 'M50 50h0M90 50h0']])
  for (const [dashes, more] of [['0.3 0.7', 'pathLength="1"'], ['30 70', 'pathLength="100"'], ['0 1', 'pathLength="1"'], ['1', 'pathLength="1" stroke-dashoffset="1"'], ['1', 'pathLength="1" stroke-dashoffset="0.5"'], ['4 4', '']]) {
    const a = `stroke-linecap="${cap}"`;
    await against(`line: ${cap}, ${what}, ${dashes} ${more}`, S(L(d, `${a} ${more} stroke-dasharray="${dashes}"`)), [['without dashes', S(L(d, a))]]);
  }
for (const [n, h] of [['<line>', '<line x1="50" y1="50" x2="50" y2="50" A/>'], ['<polyline>', '<polyline points="50 50 50 50" A/>'], ['<rect> without width and height', '<rect x="50" y="50" width="0" height="0" A/>'], ['<circle> without radius', '<circle cx="50" cy="50" r="0" A/>']])
  { const a = 'fill="none" stroke="#000" stroke-width="20" stroke-linecap="round"'; await against(`line: ${n}`, S(h.replace('A', a + ' pathLength="1" stroke-dasharray="0.3 0.7"')), [['without dashes', S(h.replace('A', a))]]); }
await b.close();
writeFileSync(process.argv[2], rules.join('\n') + '\n');

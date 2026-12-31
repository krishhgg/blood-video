// Records whether a `transform` in a style that moves nothing changes a gradient in Chromium, and whether it replaces `gradientTransform`.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/scene/testdata/capture_gradient_styles.mjs OUT.txt    (from the root of the repository)
//
// Every line: name, the largest difference of a channel to the gradient without the style and without `gradientTransform`, the same for
// that gradient with `gradientTransform` and no style, and the page.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb'] }); const p = await b.newPage({ viewport: { width: 200, height: 140 } });
const shot = async (h) => { await p.setContent(`<body style="margin:0;background:#fff">${h}`); return (await p.screenshot({ clip: { x: 0, y: 0, width: 160, height: 100 } })).toString('base64'); };
const diff = (x, y) => p.evaluate(async ([x, y]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(160, 100).getContext('2d'); c.drawImage(i, 0, 0); return c.getImageData(0, 0, 160, 100).data; }; const [a, b] = [await px(x), await px(y)]; let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i])); return m; }, [x, y]);
const stops = '<stop stop-color="#ffaa40" stop-opacity="0"></stop><stop stop-color="#ffaa40"></stop><stop offset="32.5%" stop-color="#9c40ff"></stop><stop offset="100%" stop-color="#9c40ff" stop-opacity="0"></stop>';
const user = 'gradientUnits="userSpaceOnUse"';
// Each gradient, with a `gradientTransform` in its own units.
const GRADIENTS = [
  ['lines in percent', (a) => `<linearGradient id="g" ${user} x1="10%" x2="70%" y1="0%" y2="0%" ${a}>${stops}</linearGradient>`, 'translate(30 0)'],
  ['a line across the box', (a) => `<linearGradient id="g" x2="0.6" y2="0.5" ${a}>${stops}</linearGradient>`, 'translate(0.2 0) rotate(20)'],
  ['a circle', (a) => `<radialGradient id="g" ${user} cx="60" cy="50" r="50" ${a}>${stops}</radialGradient>`, 'scale(1.5 1)'],
];
const SHAPES = [
  ['line', '<path d="M10 80Q80 -40 150 80" fill="none" stroke="url(#g)" stroke-width="9" stroke-linecap="round"></path>'],
  ['area', '<g transform="rotate(5)"><rect x="12.5" y="8" width="130" height="70" rx="9" fill="url(#g)"></rect></g>'],
];
const TAILWIND = 'transform:translateZ(0) var(--a, ) var(--b, )';
const STYLES = [
  ['inline depth', 'style="transform:translateZ(0)"', ''], ['inline depth in px', 'style="transform:translateZ(0px)"', ''], ['inline three', 'style="transform:translate3d(0,0,0)"', ''],
  ['inline two', 'style="transform:translate(0px, 0px)"', ''], ['inline one', 'style="transform:translateX(0) translateY(0px)"', ''], ['inline none', 'style="transform:none"', ''],
  ['sheet depth', 'class="t"', `<style>.t{${TAILWIND}}</style>`], ['sheet none', 'class="t"', '<style>.t{transform:none}</style>'], ['sheet by tag', '', '<style>linearGradient,radialGradient{transform:translateZ(0)}</style>'],
];
const page = (sheet, gradient, shape) => `${sheet}<svg width="160" height="100" style="display:block" viewBox="0 0 160 100"><defs>${gradient}</defs>${shape}</svg>`;
const lines = [];
for (const [kind, gradient, moved] of GRADIENTS) for (const [on, shape] of SHAPES) {
  const plain = await shot(page('', gradient(''), shape)), attribute = await shot(page('', gradient(`gradientTransform="${moved}"`), shape));
  for (const [how, own, sheet] of STYLES) for (const extra of ['', `gradientTransform="${moved}"`]) {
    const html = page(sheet, gradient(`${own}${extra ? ` ${extra}` : ''}`), shape); const seen = await shot(html);
    lines.push([`${kind}, ${on}, ${how}${extra ? ', replaced' : ''}`, await diff(seen, plain), await diff(seen, attribute), html].join('\t'));
  }
}
writeFileSync(process.argv[2], lines.join('\n') + '\n'); console.log(b.version(), process.arch, lines.length); await b.close();

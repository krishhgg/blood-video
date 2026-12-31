// Records which box Chromium takes for a gradient on a shape of an <svg>, for fade_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/scene/testdata/capture_gradient_boxes.mjs pkg/scene/testdata/gradient-boxes.txt      (from the root of the repository)
//
// Each line has a name, the axis, what was found, and the page. A gradient from black to red shows by its colours where it begins and how
// long it is along the axis, in px. "colour" lines have the colour of one pixel instead.
import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const q = createRequire(process.env.REQ ?? process.cwd() + '/'), { chromium } = q('playwright'), { PNG } = q('pngjs');
const stops = '<stop offset="0" stop-color="#000"/><stop offset="1" stop-color="#f00"/>';
const X = `<linearGradient id="g">${stops}</linearGradient>`, Y = `<linearGradient id="g" x2="0" y2="1">${stops}</linearGradient>`;
const user = (a) => `<linearGradient id="g" gradientUnits="userSpaceOnUse" ${a}>${stops}</linearGradient>`;
const f = 'fill="url(#g)"', s = (w) => `fill="none" stroke="url(#g) #00f" stroke-width="${w}"`;
// Name, axis, defs, shape, attributes of the <svg>, what we expected, the first column to look at, and what is in front of the <svg>.
const C = [
  ['cubic x', 'x', X, `<path d="M40 80C-60 0 220 0 120 80z" ${f}/>`, '', null],
  ['cubic y', 'y', Y, `<path d="M40 80C60 -60 100 -60 120 80z" ${f}/>`, '', null],
  ['quad y', 'y', Y, `<path d="M40 90Q80 -70 120 90z" ${f}/>`, '', [10, 80]],
  ['arc y', 'y', Y, `<path d="M40 60A40 40 0 0 1 120 60z" ${f}/>`, '', [20, 40]],
  ['move first', 'x', X, `<path d="M5 5M40 20h80v60h-80z" ${f}/>`, '', [40, 80]],
  ['move between', 'x', X, `<path d="M40 20h40v60h-40zM5 5M100 20h20v60h-20z" ${f}/>`, '', [40, 80]],
  ['move last', 'x', X, `<path d="M40 20h80v60h-80zM150 5" ${f}/>`, '', [40, 80]],
  ['stroke', 'x', X, `<rect x="40" y="20" width="80" height="60" ${s(20)}/>`, '', [40, 80]],
  ['stroke of a path', 'x', X, `<path d="M40 20L120 80" ${s(10)}/>`, '', [40, 80]],
  ['line without height', 'x', X, `<path d="M40 50h80" ${s(10)}/>`, '', 'blue'],
  ['circle', 'x', X, `<circle cx="80" cy="50" r="40" ${f}/>`, '', [40, 80]],
  ['round rect', 'x', X, `<rect x="40" y="20" width="80" height="60" rx="20" ${f}/>`, '', [40, 80]],
  ['polygon', 'y', Y, `<polygon points="80 10 120 90 40 90" ${f}/>`, '', [10, 80]],
  ['group', 'x', X, `<g ${f}><rect x="10" y="20" width="40" height="60"/><rect x="60" y="20" width="80" height="60"/></g>`, '', [60, 80], 60],
  ['default x2', 'x', user(''), `<rect width="160" height="100" ${f}/>`, '', [0, 160]],
  ['percent', 'x', user('x1="25%" x2="75%"'), `<rect width="160" height="100" ${f}/>`, '', [40, 80]],
  ['percent in viewBox', 'x', user('x1="25%" x2="75%"'), `<rect width="80" height="50" ${f}/>`, 'viewBox="0 0 80 50"', [40, 80]],
  ['percent y', 'y', user('x2="0" y1="10%" y2="90%"'), `<rect width="160" height="100" ${f}/>`, '', [10, 80]],
  ['user numbers', 'x', user('x1="30" x2="130"'), `<rect x="40" width="80" height="100" ${f}/>`, '', [30, 100]],
  ['box moved', 'x', X, `<g transform="translate(20 0) scale(0.5 1)"><rect x="40" y="20" width="160" height="60" ${f}/></g>`, '', [40, 80]],
  ['radius percent', 'x', `<radialGradient id="g" gradientUnits="userSpaceOnUse" cx="0" cy="50" r="50%">${stops}</radialGradient>`, `<rect width="160" height="100" ${f}/>`, '', [0, 66.708]],
  ['radial default', 'x', `<radialGradient id="g">${stops}</radialGradient>`, `<rect x="40" y="0" width="80" height="100" ${f}/>`, '', [80, 40], 80],
  ['hidden gradient', 'x', `<linearGradient id="g" display="none">${stops}</linearGradient>`, `<rect x="40" width="80" height="100" ${f}/>`, '', [40, 80]],
  ['closed point', 'x', X, `<path d="M20 5zM40 20h80v60h-80z" ${f}/>`, '', [20, 100]],
  ['line without length', 'x', X, `<path d="M20 5h0M40 20h80v60h-80z" ${f}/>`, '', [20, 100]],
  ['hidden with a colour', 'x', `<linearGradient id="g" display="none">${stops}</linearGradient>`, `<rect x="40" width="80" height="100" fill="url(#g) #00f"/>`, '', 'blue'],
  ['other svg', 'x', '', `<rect x="40" width="80" height="100" ${f}/>`, '', [40, 80], 0, `<svg width="10" height="10"><defs>${X}</defs></svg>`],
  ['hidden other svg', 'x', '', `<rect x="40" width="80" height="100" ${f}/>`, '', [40, 80], 0, `<svg width="10" height="10" style="display:none"><defs>${X}</defs></svg>`],
  ['other svg of size 0', 'x', '', `<rect x="40" width="80" height="100" ${f}/>`, '', [40, 80], 0, `<svg width="0" height="0"><defs>${X}</defs></svg>`],
  ['percent from another svg', 'x', '', `<rect width="160" height="100" ${f}/>`, '', [40, 80], 0, `<svg width="10" height="10" viewBox="0 0 20 20"><defs>${user('x1="25%" x2="75%"')}</defs></svg>`],
  ['gradient in a moved group', 'x', `<g transform="translate(30 0)">${user('x1="40" x2="120"')}</g>`, `<rect width="160" height="100" ${f}/>`, '', [40, 80]],
  ['shape in a scaled group', 'x', user('x1="40" x2="120"'), `<g transform="scale(0.5 1)"><rect width="320" height="100" ${f}/></g>`, '', [20, 40]],
  ['hidden defs', 'x', `<g style="display:none">${X}</g>`, `<rect x="40" width="80" height="100" ${f}/>`, '', [40, 80]],
];
const COLOURS = [
  ['current of the gradient', `<g color="#0f0"><linearGradient id="g"><stop stop-color="currentColor"/><stop offset="1" stop-color="currentColor"/></linearGradient></g>`, `<rect width="160" height="100" color="#f00" ${f}/>`],
  ['no stops', '<linearGradient id="g"></linearGradient>', `<rect width="160" height="100" fill="url(#g) #00f"/>`],
  ['one stop', '<linearGradient id="g"><stop offset="0.5" stop-color="#0f0"/></linearGradient>', `<rect width="160" height="100" ${f}/>`],
  ['stop style', '<linearGradient id="g"><stop stop-color="#f00" style="stop-color: #0f0; stop-opacity: 0.5"/></linearGradient>', `<rect width="160" height="100" ${f}/>`],
  ['stop without colour', '<linearGradient id="g"><stop/></linearGradient>', `<rect width="160" height="100" ${f}/>`],
  ['stop opacity and fill-opacity', '<linearGradient id="g"><stop stop-color="rgba(0,0,255,0.5)" stop-opacity="0.5"/></linearGradient>', `<rect width="160" height="100" fill-opacity="0.5" ${f}/>`],
  ['stop in a hidden group', '<linearGradient id="g"><stop stop-color="#0f0" style="display: none"/></linearGradient>', `<rect width="160" height="100" ${f}/>`],
  ['stop-color inherits not', '<g style="stop-color: #0f0"><linearGradient id="g"><stop/></linearGradient></g>', `<rect width="160" height="100" ${f}/>`],
  ['two with one id', '<linearGradient id="g"><stop stop-color="#0f0"/></linearGradient><linearGradient id="g"><stop stop-color="#f00"/></linearGradient>', `<rect width="160" height="100" ${f}/>`],
  ['stop in a <g>', '<linearGradient id="g"><g><stop stop-color="#f00"/></g><stop stop-color="#0f0"/></linearGradient>', `<rect width="160" height="100" ${f}/>`],
];
// Without short forms, which the reader of the tests does not know.
const long = (html) => html.replace(/<(\w+)([^<>]*?)\/>/g, '<$1$2></$1>');
const page = (defs, shape, attrs = '', before = '') => long(`${before}<svg width="160" height="100" ${attrs}><defs>${defs}</defs>${shape}</svg>`);
const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--force-color-profile=srgb'] }), p = await b.newPage({ viewport: { width: 160, height: 100 } }), out = [];
const shot = async (defs, shape, attrs = '', before = '') => { await p.setContent(`<body style="margin:0;background:#fff"><div style="position:absolute;left:200px">${before}</div><svg style="display:block" width="160" height="100" ${attrs}><defs>${defs}</defs>${shape}</svg>`); return PNG.sync.read(await p.screenshot()).data; };
for (const [name, axis, defs, shape, attrs, want, from = 0, before] of C) {
  const d = await shot(defs, shape, attrs, before), pts = []; let blue = 0;
  const round = defs.includes("<radial"); for (let y = round ? 50 : 0; y < (round ? 51 : 100); y++) for (let x = from; x < 160; x++) { const i = (y * 160 + x) * 4; if (d[i + 2] === 255 && d[i] === 0) blue++; if (d[i + 1] === 0 && d[i + 2] === 0 && d[i] > 8 && d[i] < 247) pts.push([(axis === 'x' ? x : y) + 0.5, d[i] / 255]); }
  let got = blue ? 'blue' : 'nothing';
  if (pts.length) { const n = pts.length, sx = pts.reduce((a, v) => a + v[0], 0) / n, sy = pts.reduce((a, v) => a + v[1], 0) / n, k = pts.reduce((a, v) => a + (v[0] - sx) * (v[1] - sy), 0) / pts.reduce((a, v) => a + (v[0] - sx) ** 2, 0); got = [(sx - sy / k).toFixed(2), (1 / k).toFixed(2)].join(' '); }
  out.push([name, axis, got, page(defs, shape, attrs, before)].join('\t'));
}
for (const [name, defs, shape] of COLOURS) { const d = await shot(defs, shape); out.push([name, 'colour', [...d.subarray(4 * 8050, 4 * 8050 + 3)].join(' '), page(defs, shape)].join('\t')); }
writeFileSync(process.argv[2], out.join('\n') + '\n'); await b.close();

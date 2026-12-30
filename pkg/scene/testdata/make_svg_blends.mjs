// Writes fixtures/layout/svg-blends.html, with a `mix-blend-mode` in the <svg> of every cell: node pkg/scene/testdata/make_svg_blends.mjs
import { writeFileSync } from 'node:fs';
const S = (i, a = '') => `<svg style="display: block" width="120" height="100"${a ? ' ' + a : ''}>${i}</svg>`, m = (mode, more = '') => `style="mix-blend-mode: ${mode}${more}"`;
const back = '<rect x="10" y="10" width="70" height="60" fill="#e9c46a"></rect>', disc = (mode, fill, a = '') => `<circle cx="70" cy="60" r="28" fill="${fill}" ${a}${m(mode)}></circle>`;
const icon = 'fill="none" stroke-width="6" stroke-linecap="round" d="M20 50h70M62 26l28 24-28 24"', under = (i, st = '') => `<div style="width: 120px; height: 100px; background-color: #1b4d5c${st}">${i}</div>`;
const cells = [
  S(back + disc('screen', '#1b4d5c')), S(back + disc('multiply', '#2a9d8f')), S(back + disc('overlay', '#e76f51')), S(back + disc('difference', '#f6f1e7')), S(back + disc('luminosity', '#2a9d8f')),
  S(`<rect x="8" y="14" width="104" height="72" rx="12" fill="#5c5c5e"></rect><g ${m('luminosity')}><path stroke="#a3a3a3" ${icon}></path></g>`), S(`${back}<g transform="rotate(9 60 50)">${disc('multiply', '#2a9d8f')}</g>`), S(`${back}<g opacity="0.5">${disc('difference', '#f6f1e7')}</g>`),
  S(`${back}<g ${m('multiply', '; opacity: 0.6')}><rect x="40" y="30" width="60" height="50" fill="#2a9d8f"></rect>${disc('screen', '#e76f51')}</g>`), S(`<defs><clipPath id="cut"><rect x="30" y="20" width="70" height="60"></rect></clipPath></defs>${back}<g clip-path="url(#cut)"><rect x="50" y="10" width="60" height="50" fill="#1b4d5c"></rect>${disc('difference', '#f6f1e7')}</g>`),
  under(S(disc('difference', '#f6f1e7'))), under(S(disc('difference', '#f6f1e7')).replace('display: block', 'display: block; position: relative; z-index: 0')), S(`${back}<text x="14" y="62" font-size="36" fill="#1b4d5c" ${m('screen')}>Magic</text>`),
  S(`<rect x="15" y="15" width="105" height="90" fill="#e9c46a"></rect><path stroke="#2a9d8f" ${icon} transform="translate(20 20) scale(1.3)" ${m('multiply')}></path>`, 'viewBox="0 0 180 150"'), S(`${back}<svg x="10" y="8" style="overflow: visible"><circle cx="50" cy="40" r="30" fill="#264653" fill-opacity="0.6" ${m('overlay', '; opacity: 0.8')}></circle></svg>`),
];
writeFileSync('fixtures/layout/svg-blends.html', `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>svg-blends</title>
    <link rel="stylesheet" href="fonts.css" />
  </head>
  <body>
    <div id="root" style="position: relative; width: 640px; height: 360px; background-color: #f6f1e7; overflow: hidden; font-family: 'Poppins'">
      <div style="position: absolute; left: 10px; top: 10px; width: 620px; display: flex; flex-wrap: wrap; justify-content: space-between; row-gap: 15px">
${cells.map((c) => `        ${c}`).join('\n')}
      </div>
    </div>
  </body>
</html>
`);

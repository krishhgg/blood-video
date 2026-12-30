// Writes the two pages of fixtures/layout with a <foreignObject> in every cell: node pkg/scene/testdata/make_foreign.mjs
import { writeFileSync } from 'node:fs';
const d = (st, i = '') => `<div style="${st}">${i}</div>`, F = (a, i) => `<foreignObject ${a}>${i}</foreignObject>`, S = (i, a = '') => `<svg width="120" height="100"${a ? ' ' + a : ''}>${i}</svg>`;
const paper = d('width: 100%; height: 100%; background-color: #1b4d5c'), text = (size, t = 'Magic 9:41') => d(`font-size: ${size}px; line-height: 1.3; color: #1b4d5c`, t);
const back = '<rect x="4" y="4" width="70" height="60" fill="#e9c46a"></rect>', front = '<circle cx="80" cy="66" r="20" fill="#e76f51" fill-opacity="0.6"></circle>';
const icon = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#1b4d5c" stroke-width="2"><path d="M4 12h16M12 4l8 8-8 8"></path></svg>';
const lock = d('display: flex; flex-direction: column; box-sizing: border-box; height: 100%; padding: 8px; background: linear-gradient(to bottom, rgba(255, 255, 255, 0.25), rgba(0, 0, 0, 0.5)); color: #111111', `${d('display: flex; justify-content: space-between; font-size: 12px; line-height: 16px', `<div>Magic</div>${icon}`)}${d('font-size: 30px; line-height: 1; text-align: center; letter-spacing: -2px', '9:41')}${d('margin-top: auto; display: flex; justify-content: space-between', d('width: 28px; height: 28px; border-radius: 14px; background-color: rgba(255, 255, 255, 0.2)') + d('width: 28px; height: 28px; border-radius: 14px; background-color: rgba(255, 255, 255, 0.2)'))}`);
const pages = { 'svg-foreign': [
  S(F('x="10" y="12" width="90" height="60"', paper)), S(F('x="10.4" y="12.7" width="90.3" height="60.6"', paper)), S(F('x="10" y="12" width="100" height="60"', text(14))), S(F('x="10.4" y="12.7" width="100" height="60"', text(14))), S(F('x="10" y="12" width="60" height="80"', text(14, 'one two three four'))),
  S(F('x="20" y="20" width="140" height="100"', text(20)), 'viewBox="0 0 181 151"'), S(F('x="5" y="5" width="70" height="60"', text(9)), 'viewBox="0 0 80 66"'), S(F('x="3" y="3" width="54" height="44"', text(7)), 'viewBox="0 0 60 50"'), S(`<g transform="translate(3.3 4.6) scale(0.66)">${F('x="10" y="8" width="150" height="120"', text(30))}</g>`), S(F('x="10" y="8" width="150" height="130"', lock), 'viewBox="0 0 180.91 150.76"'),
  S(back + F('x="20" y="20" width="80" height="60"', d('height: 100%; background-color: rgba(27, 77, 92, 0.6)')) + front), S(`<defs><clipPath id="a"><rect x="12" y="10" width="90" height="75" rx="16"></rect></clipPath></defs><g clip-path="url(#a)">${back}${F('x="12" y="10" width="90" height="75"', lock)}</g>`), S(F('x="10" y="10" width="100" height="80"', d('width: 50%; height: 40%; padding: 5%; background-color: #1b4d5c'))), S(back + F('x="20" y="20" width="0" height="60"', paper) + F('x="20" y="20" width="60"', paper) + front), S(F('x="5" y="5" width="60" height="50"', paper) + F('x="40" y="30" width="70" height="60"', d('height: 100%; background-color: rgba(231, 111, 81, 0.7)'))),
], 'svg-foreign-more': [
  d('width: 120px; height: 100px', d('width: 120px; height: 100px; transform: scale(0.75)', S(F('x="10" y="12" width="100" height="70"', lock)))), d('width: 120px; height: 100px', d('width: 60px; height: 50px; transform: scale(2); transform-origin: 0 0', `<svg width="60" height="50" viewBox="0 0 90 75">${F('x="6" y="6" width="80" height="60"', text(16))}</svg>`)), d('width: 120px; height: 100px; padding-left: 0.4px; padding-top: 0.6px; box-sizing: border-box', S(F('x="10" y="12" width="90" height="60"', paper))), S(F('x="10" y="10" width="100" height="80"', d('position: absolute; right: 5px; bottom: 5px; width: 40px; height: 30px; background-color: #1b4d5c'))), S(F('x="10" y="10" width="100" height="80"', d('position: relative; z-index: 9; height: 70px; background-color: #1b4d5c')) + front),
  S(F('x="10" y="10" width="100" height="80"', d('margin: 12px; height: 30px; background-color: #1b4d5c'))), S(`<g color="#e76f51" font-size="22">${F('x="10" y="10" width="100" height="80"', 'inside')}</g>`), S(F('x="10" y="10" width="100" height="80"', d('display: flex; justify-content: space-around; align-items: center; height: 100%', icon + icon))), S(F('x="10" y="10" width="60" height="50"', d('font-size: 26px; line-height: 1.2; white-space: nowrap', 'Magic 9:41'))), S(F('x="10" y="10" width="60" height="50"', d('width: 90px; height: 80px; background-color: #1b4d5c'))),
  S(F('x="10" y="10" width="100" height="80"', d('height: 60px; box-sizing: border-box; border: 3px solid #1b4d5c; border-radius: 12px; background-color: #e9c46a')), 'viewBox="0 0 170 142"'), S(F('x="10" y="10" width="150" height="120"', '<img src="lantern.png" style="display: block; width: 100px; height: 80px" />'), 'viewBox="0 0 180 150"'), S(F('x="10" y="10" width="100" height="80"', S(F('x="10" y="10" width="60" height="50"', paper), 'viewBox="0 0 150 125"'))), S(F('x="10" y="10" width="100" height="80"', d('opacity: 0.5', d('width: 60px; height: 40px; background-color: #1b4d5c') + d('margin-top: -20px; margin-left: 20px; width: 60px; height: 40px; background-color: #e76f51')))), S(F('x="10" y="10" width="100" height="80"', d('overflow: hidden; width: 70px; height: 50px; border-radius: 10px; background-color: #1b4d5c', d('margin: 25px 0 0 35px; width: 60px; height: 60px; background-color: #e76f51')))),
] };
for (const [name, cells] of Object.entries(pages)) writeFileSync(`fixtures/layout/${name}.html`, `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>${name}</title>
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

// Records that `object-fit` and `object-position` do nothing on an inline <svg>. As a check, the same picture in an <img> changes.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/scene/testdata/capture_svg_object_fit.mjs    (from the root of the repository)
//
// Linux x86-64, Chrome Headless Shell 161: 225 of 225 equal, control 15 of 15.
import { createRequire } from 'node:module'; const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
const b = await chromium.launch({ args: ['--force-color-profile=srgb'] }); const p = await b.newPage({ viewport: { width: 200, height: 160 } });
const shot = async (h) => { await p.setContent(`<body style="margin:0;background:#fff">${h}`); return (await p.screenshot()).toString('base64'); };
const inner = '<rect width="40" height="20" fill="#1d3557"/><circle cx="30" cy="8" r="7" fill="#e63946"/><path d="M-20 -20H90V50" fill="none" stroke="#2a9d8f" stroke-width="3"/>';
let same = 0, all = 0, seen = 0;
for (const attrs of ['width="40" height="20"', 'viewBox="0 0 40 20"', 'viewBox="0 0 40 20" width="40" height="20"', 'viewBox="0 0 40 20" preserveAspectRatio="none"', 'viewBox="0 0 40 20" preserveAspectRatio="xMinYMin slice"'])
  for (const size of ['width:120px;height:90px', 'width:50px;height:140px', 'width:120px;height:90px;padding:5px;border:3px solid #888']) {
    const s = (more) => `<svg ${attrs} style="display:block;margin:10px;${size};${more}">${inner}</svg>`; const plain = await shot(s(''));
    for (const fit of ['fill', 'contain', 'cover', 'none', 'scale-down']) for (const at of ['', 'object-position:0 0', 'object-position:10px 80%']) { all++; if (await shot(s(`object-fit:${fit};${at}`)) === plain) same++; else console.log('differs', attrs, size, fit, at); }
    // The same on an <img>, so that we see that these forms can change something.
    const img = (more) => `<img src="data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20">' + inner + '</svg>')}" style="display:block;margin:10px;${size};${more}">`; if (await shot(img('object-fit:none;object-position:0 0')) !== await shot(img(''))) seen++;
  }
console.log(`${same} of ${all} equal; control ${seen} of 15`); await b.close();

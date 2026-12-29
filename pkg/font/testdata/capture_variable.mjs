// Records the widths of variable.ttf and variable_map.ttf at many weights, for variable_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_variable.mjs      (from the repository root)
//
// Writes variable.tsv: font, first and last weight in @font-face, font-weight, and the widths of 'A'
// to 'K', the space and 'L' in font units.
// Then variable_damage.tsv: font, how its HVAR is damaged, and the widths at weight 617, 'healthy' for
// those of the healthy font or 'none' for those of one without HVAR. The damage is `cut` and the bytes
// left, or a place and the new value of that byte.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');

const FONTS = ['variable', 'variable_map'];
const every = (step) => Array.from({ length: Math.ceil(1000 / step) }, (_, i) => 1 + i * step);
// The ranges of @font-face: all weights, then some that end inside the axis or outside of it.
const RUNS = [[1, 1000, every(3)], [400, 700, every(50)], [600, 600, every(50)], [700, 400, every(50)], [50, 120, every(50)], [950, 1000, every(50)]];

const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1'] });
const page = await browser.newPage();
const rows = [];
for (const font of FONTS) {
  const data = readFileSync(`pkg/font/testdata/${font}.ttf`, 'base64');
  for (const [from, to, weights] of RUNS) {
    await page.setContent(`<style>@font-face{font-family:T;font-weight:${from} ${to};src:url(data:font/ttf;base64,${data})}
span{position:absolute;white-space:pre;font:256px T;font-synthesis:none}</style><body></body>`);
    const widths = await page.evaluate(async (weights) => {
      await document.fonts.load('256px T');
      return weights.map((weight) => [...'ABCDEFGHIJK L'].map((c) => {
        const span = document.createElement('span');
        span.style.fontWeight = weight;
        span.textContent = c;
        document.body.append(span);
        const width = span.getBoundingClientRect().width * 64;
        span.remove();
        return width;
      }));
    }, weights);
    weights.forEach((w, i) => rows.push([font, from, to, w, widths[i].join(',')].join('\t')));
  }
}
writeFileSync('pkg/font/testdata/variable.tsv', rows.join('\n') + '\n');

await page.setContent('<style>span{position:absolute;white-space:pre;font:617 256px T;font-synthesis:none}</style><body></body>');
const look = (data) => page.evaluate(async (text) => {
  document.fonts.clear();
  document.body.innerHTML = '';
  const face = new FontFace('T', Uint8Array.from(atob(text), (c) => c.charCodeAt(0)), { weight: '1 1000' });
  try { await face.load(); } catch { return 'refused'; }
  document.fonts.add(face);
  return [...'ABCDEFGHIJK L'].map((c) => {
    const span = document.createElement('span');
    span.textContent = c;
    document.body.append(span);
    return span.getBoundingClientRect().width * 64;
  }).join();
}, data.toString('base64'));
const damage = [];
for (const font of FONTS) {
  const whole = readFileSync(`pkg/font/testdata/${font}.ttf`);
  let entry = 12;
  while (whole.toString('latin1', entry, entry + 4) !== 'HVAR') entry += 16;
  const [at, length] = [whole.readUInt32BE(entry + 8), whole.readUInt32BE(entry + 12)];
  const changed = (edit) => {
    const out = Buffer.from(whole);
    edit(out);
    return look(out);
  };
  const healthy = await look(whole);
  // Browsers pass over tables with unknown names.
  const none = await changed((out) => out.write('HVAX', entry, 'latin1'));
  const add = (name, widths) => damage.push([font, name, widths === healthy ? 'healthy' : widths === none ? 'none' : widths].join('\t'));
  for (let left = 0; left < length; left += left < 40 ? 1 : 3) add(`cut ${left}`, await changed((out) => out.writeUInt32BE(left, entry + 12)));
  for (let i = 0; i < length; i++) {
    for (const value of new Set([whole[at + i] ^ 0x80, whole[at + i] ^ 0x01, 0xff, 0])) {
      if (value !== whole[at + i]) add(`${i} ${value}`, await changed((out) => { out[at + i] = value; }));
    }
  }
}
writeFileSync('pkg/font/testdata/variable_damage.tsv', damage.join('\n') + '\n');
console.log(browser.version(), process.arch, rows.length, 'rows,', damage.length, 'damaged fonts');
await browser.close();

// Records the widths of variable.ttf and variable_map.ttf at many weights, for variable_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_variable.mjs      (from the repository root)
//
// Writes variable.tsv: font, first and last weight in @font-face, font-weight, and the widths of 'A'
// to 'K', the space and 'L' in font units.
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
console.log(browser.version(), process.arch, rows.length, 'rows');
await browser.close();

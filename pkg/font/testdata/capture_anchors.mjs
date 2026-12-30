// Records exactly where Chromium puts the marks of anchors_font.py, for marks_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_anchors.mjs      (from the repository root)
//
// Writes anchors.tsv: font, size in 1/100 px, weight, letter, how many U+0304 come before the U+0301, and the
// place of the U+0301 to the right of the start of the text and above the baseline, both in 1/65536 px.
// A canvas gives the upper left corner of the picture without rounding below 256 px. From there on, 32 bits do not hold 1/65536 px.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');
// More than 3% apart, because Chromium can take one font for another of nearly the same size.
const sizes = [0.28, 1.5, 3.1, 5, 6.7, 8.8, 9.69, 11.3, 12.9, 14.1, 16, 17.1, 19.3, 21.57, 24, 28.3, 32.4, 36, 42.3, 49.8, 52.71, 57, 60.9, 63.9, 71.93, 79.3, 84.1, 90.4, 97, 103.2, 113, 122, 128, 200, 256, 257, 300, 512, 1000];
const browser = await chromium.launch({ args: ['--font-render-hinting=none'] });
const page = await browser.newPage();
const rows = [];
for (const [name, weights] of [['anchors', [400]], ['anchors_weight', [144, 271, 400, 401, 617, 912]]]) {
  const file = readFileSync(`pkg/font/testdata/${name}.ttf`, 'base64');
  rows.push(...await page.evaluate(async ([name, file, weights, sizes]) => {
    const font = new FontFace(name, `url(data:font/ttf;base64,${file})`, { weight: '1 1000' });
    document.fonts.add(await font.load());
    const canvas = document.createElement('canvas').getContext('2d');
    return weights.flatMap((weight) => sizes.flatMap((size) => [...'abcdefgh'].flatMap((letter) => [0, 1, 2].map((between) => {
      canvas.font = `${weight} ${size}px ${name}`;
      const { actualBoundingBoxLeft: left, actualBoundingBoxAscent: up } = canvas.measureText(`${letter}${'\u0304'.repeat(between)}\u0301`);
      return [name, Math.round(size * 100), weight, letter, between, 0 - left * 65536, up * 65536].join('\t');
    }))));
  }, [name, file, weights, sizes]));
}
writeFileSync('pkg/font/testdata/anchors.tsv', `${rows.join('\n')}\n`);
console.log(browser.version(), process.arch, rows.length, 'rows');
await browser.close();

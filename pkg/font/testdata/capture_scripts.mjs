// Records text whose letters come from two font files, for reference_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_scripts.mjs      (from the repository root)
//
// One file has the Cyrillic letters and the other everything else, both PT Serif, as with Google's
// `unicode-range`. Spaces and punctuation take the script of the text around them, also from the other
// file. Writes scripts.tsv: PT Serif, 400 or 700, the start of each character in 1/64 px at 60 px, the
// end of the last one, and the text.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.cwd() + '/')('playwright');
const WORDS = ['да', 'у', 'Га', 'ТА', 'мир', 'Т', 'Wave', 'AV', 'To', 'W', 'Ta', 'V', 'Y', 'А'];
const MARKS = ['.', ',', ' ', ')', '”', '»', '-', '. ', ', ', ' “', ' (', ') ', '.”', '1'];
// Every word before every mark, each time with another word behind it.
const texts = ['(да)', '(да) To', 'у.W', 'Т.A', 'мир (Wave) Т.', 'AV,Т,AV', 'V «да» V', '1у.Y7'];
WORDS.forEach((word, i) => MARKS.forEach((mark, k) => texts.push(word + mark + WORDS[(i * 5 + k * 3 + 7) % WORDS.length])));

const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1'] });
const rows = [];
for (const [weight, file] of [[400, 'Regular'], [700, 'Bold']]) {
  const src = `src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/ptserif/PT_Serif-Web-${file}.ttf`, 'base64')})`;
  const page = await browser.newPage();
  await page.setContent(`<html lang="en"><meta charset=utf8><style>@font-face{font-family:F;${src};unicode-range:U+0-3FF,U+530-FFFF}@font-face{font-family:F;${src};unicode-range:U+400-52F}p{position:absolute;margin:0;left:0;top:0;white-space:pre;font:60px F}</style><body>`);
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  for (const text of texts) {
    const x = await page.evaluate((t) => {
      const p = document.createElement('p');
      p.textContent = t;
      document.body.replaceChildren(p);
      const range = document.createRange();
      return [...t].map((_, i) => {
        range.setStart(p.firstChild, i);
        range.setEnd(p.firstChild, i + 1);
        return range.getBoundingClientRect().left;
      }).concat(p.getBoundingClientRect().width).map((v) => Math.round(v * 64));
    }, text);
    rows.push([weight, x.join(' '), text].join('\t'));
  }
}
writeFileSync('pkg/font/testdata/scripts.tsv', rows.join('\n') + '\n');
console.log(`Chromium ${browser.version()}, ${rows.length} rows`);
await browser.close();

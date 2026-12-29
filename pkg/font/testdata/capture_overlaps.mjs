// Records how Chromium fills overlap.ttf and overlap_letters.ttf, for overlap_tests.blood.
//
//   npm install playwright@1.66.1 pngjs@7.0.0 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_overlaps.mjs      (from the repository root)
//
// Writes overlap.bin, all in black: 360 pictures of 16 by 16 pixels with the origin 2 pixels from the
// left and 14 from the top. Then the letters at 16 px and again at 48 px, 64 by 64 pixels with the
// origin at 6 and 48. Stops if the overlap flags change any picture.
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(process.cwd() + '/');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');

const COUNT = 360;
const LETTERS = [...'BPRØøđħþμБВЖКФЫкф'];
const load = (family, file) => `@font-face{font-family:${family};src:url(data:font/ttf;base64,${readFileSync(`pkg/font/testdata/${file}.ttf`, 'base64')})}`;
const browser = await chromium.launch({ args: ['--font-render-hinting=none', '--force-device-scale-factor=1', '--disable-lcd-text', '--force-color-profile=srgb'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
await page.setContent(`<style>${load('O', 'overlap')}${load('L', 'overlap_letters')}
body{margin:0}p{position:absolute;margin:0;white-space:pre;color:#000}</style>`);
await page.evaluate(() => Promise.all([document.fonts.load('64px O', '\uE000'), document.fonts.load('64px L', 'B')]));

// Both fonts have an ascent of one em, which is also the line height, so baseline = top + size.
const capture = async (family, size, texts, box, left, base) => {
  const cell = (i) => [(i % 15) * 80, Math.floor(i / 15) * (box + 4)];
  await page.evaluate(([all, font, up]) => {
    document.body.innerHTML = '';
    for (const [x, y, text] of all) {
      const p = document.createElement('p');
      p.style.cssText = `left:${x}px;top:${y - up}px;font:${font}`;
      p.textContent = text;
      document.body.append(p);
    }
  }, [texts.map((t, i) => [cell(i)[0] + left, cell(i)[1] + base, t]), `${size}px/${size}px ${family}`, size]);
  const png = PNG.sync.read(await page.screenshot({ omitBackground: true }));
  return Buffer.from(texts.flatMap((_, i) => Array.from({ length: box * box }, (_, k) => {
    const [x, y] = cell(i);
    return png.data[((y + Math.floor(k / box)) * png.width + x + (k % box)) * 4 + 3];
  })));
};

const shapes = (first) => capture('O', 64, Array.from({ length: COUNT }, (_, i) => String.fromCharCode(first + i)), 16, 2, 14);
const plain = await shapes(0xe000);
if (!plain.equals(await shapes(0xe800))) throw new Error('the overlap flags change the pictures');
const letters = [await capture('L', 16, LETTERS, 64, 6, 48), await capture('L', 48, LETTERS, 64, 6, 48)];
writeFileSync('pkg/font/testdata/overlap.bin', Buffer.concat([plain, ...letters]));
console.log(browser.version(), COUNT, 'shapes, the same with and without the overlap flags');
await browser.close();

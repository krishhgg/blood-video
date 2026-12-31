// Records `font-variant-numeric: tabular-nums` in Chromium, for tabular_tests.blood.
//
//   npm install playwright@1.66.1 && npx playwright install chromium-headless-shell
//   node pkg/font/testdata/capture_tabular.mjs fonts.json > pkg/font/testdata/tabular.tsv      (see tabular_fonts.py, from the repository root)
//
// Each line has the name of the font, the size, the letter spacing, the language, the text, where its characters start and where the
// last one ends in 1/64 px, first as `normal` and then as `tabular-nums`. The first line of a font also has its bytes in hexadecimal digits, and one of a file its path. "border" has "AV" in two elements,
// of which none, one or both are `tabular-nums`.
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const { chromium } = createRequire(process.env.REQ ?? process.cwd() + '/')('playwright');
const made = JSON.parse(readFileSync(process.argv[2])).map((f) => ({ ...f, sizes: [100], spacings: [0] }));
made.find((f) => f.name === 'by a list').spacings = [0, 2.5];
const files = ['poppins/Poppins-Regular', 'poppins/Poppins-Bold', 'ptserif/PT_Serif-Web-Regular', 'ptserif/PT_Serif-Web-Bold'].map((name) => ({
  name: `fixtures/fonts/${name}.ttf`, font: readFileSync(`fixtures/fonts/${name}.ttf`, 'base64'), texts: ['0123456789', '$1,234.50 +7%', '11:47 AV'], langs: ['en'], sizes: [13.5, 48, 300], spacings: [0, -1],
}));
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--font-render-hinting=none', '--force-device-scale-factor=1'] });
const page = await browser.newPage();
await page.setContent('<html><meta charset=utf8><body style="margin:0">');
for (const [i, f] of [...made, ...files].entries()) {
  const rows = await page.evaluate(async ([i, f]) => {
    document.fonts.add(await new FontFace(`f${i}`, `url(data:font/ttf;base64,${f.font})`).load());
    const out = [];
    const places = (html, lang, style) => {
      const p = document.createElement('p');
      p.lang = lang;
      p.style.cssText = `position:absolute;margin:0;left:0;top:0;white-space:pre;font-family:f${i};${style}`;
      p.innerHTML = html;
      document.body.replaceChildren(p);
      const range = document.createRange(), all = [];
      let end = 0;
      const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) for (let k = 0; k < walk.currentNode.length; k++) {
        range.setStart(walk.currentNode, k);
        range.setEnd(walk.currentNode, k + 1);
        const box = range.getBoundingClientRect();
        all.push(box.left);
        end = box.right;
      }
      return [...all, end].map((v) => Math.round(v * 64)).join(' ');
    };
    for (const size of f.sizes) for (const spacing of f.spacings) for (const lang of f.langs) for (const text of f.texts) {
      const style = `font-size:${size}px;letter-spacing:${spacing}px;font-variant-numeric:`;
      out.push([f.name, size, spacing, lang, text, places(text, lang, style + 'normal'), places(text, lang, style + 'tabular-nums')]);
    }
    if (f.name.endsWith('.ttf')) for (const [a, b] of [['normal', 'normal'], ['tabular-nums', 'normal'], ['normal', 'tabular-nums'], ['tabular-nums', 'tabular-nums']]) {
      out.push(['border', 48, 0, 'en', `${a} ${b}`, places(`<span style="font-variant-numeric:${a}">A</span><span style="font-variant-numeric:${b}">V</span>`, 'en', 'font-size:48px'), '', f.name]);
    }
    return out;
  }, [i, f]);
  for (const [k, row] of rows.entries()) {
    if (f.name.endsWith('.ttf')) console.log((row.length === 7 ? [...row, f.name] : row).join('\t'));
    else console.log([...row, k === 0 ? Buffer.from(f.font, 'base64').toString('hex') : ''].join('\t'));
  }
}
await browser.close();

// Records how wide Chromium sets long lines of text in a page, for reference_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/font/testdata/capture_widths.mjs > pkg/font/testdata/widths.tsv
//
// Each row has the number of the font, the font size in 1/100 px, the width in 1/64 px, how often the
// text is repeated, and the text. The width is rounded up. In a long line, an error of a thousandth
// of 1/64 px in each glyph shows. Uses the browser of the reference pages.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const fonts = [["Poppins", 400], ["Poppins", 700], ["PT Serif", 400], ["PT Serif", 700]];
const sizes = [7.5, 9.6, 12.34, 14, 17.77, 21.05, 29.3, 44.44, 61.21, 99.9, 144.4, 200.02, 255.5, 256, 256.3, 311.1, 500.5];
// Letters by themselves, and pairs that both fonts bring closer together.
const texts = ["m", "Q", "g", "To", "Way, LT. ", "Quick brown jumps 0459"];

const browser = await launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const rows = [];
for (const [i, [family, weight]] of fonts.entries()) {
  for (const size of sizes) {
    for (const text of texts) {
      // Chromium adds up widths in 24 bits, so the line must not be much longer than 1000 px.
      const times = Math.max(1, Math.floor(1000 / size / text.length));
      const width = await page.evaluate(([style, text]) => {
        const line = document.createElement("div");
        line.style.cssText = style;
        line.textContent = text;
        document.body.replaceChildren(line);
        return line.getBoundingClientRect().width * 64;
      }, [`position: absolute; white-space: pre; font: ${weight} ${size}px '${family}'`, text.repeat(times)]);
      rows.push([i, Math.round(size * 100), width, times, text].join("\t"));
    }
  }
}
await browser.close();
console.log(rows.join("\n"));

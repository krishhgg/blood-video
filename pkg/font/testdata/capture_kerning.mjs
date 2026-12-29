// Records how far Chromium moves letters together, for reference_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/font/testdata/capture_kerning.mjs > pkg/font/testdata/kerning.tsv
//
// Each row has the number of the font, the font size in 1/100 px, a pair of letters, and its width in
// 1/65536 px. A canvas gives widths that are not rounded, and below 256 px 32 bits hold them exactly.
// Font 4 is kerning.ttf, which also moves the picture of the second letter. Its rows end with the left
// edge of that picture, and with how far up a rule moves it.
// Uses the browser of the reference pages.
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const fonts = [["Poppins", 400], ["Poppins", 700], ["PT Serif", 400], ["PT Serif", 700]];
const pairs = ["AV", "To", "P.", "LT", "V-", "\u2014T", "Yo", "WA", "Ty", "A\u201d", "r,", "11"];
// More than 3% apart, because Chromium can take one font for another of nearly the same size.
const sizes = [8.8, 9.69, 11.3, 12.9, 14.1, 16, 17.1, 19.3, 21.57, 24, 28.3, 32.4, 36, 42.3, 49.8, 52.71, 57, 60.9, 63.9, 71.93, 79.3, 84.1, 90.4, 97, 103.2, 113, 122, 128];

const own = { pairs: ["ax", "bx", "cx", "dx", "ex", "fx", "gx", "hx"], sizes: [0.28, 1.5, 3.1, 5, 6.7, ...sizes] };

const browser = await launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
const file = readFileSync(`${REPO}/pkg/font/testdata/kerning.ttf`, "base64");
await page.addStyleTag({ content: `@font-face { font-family: Kerning; src: url(data:font/ttf;base64,${file}) }` });
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const rows = await page.evaluate(([fonts, pairs, sizes, own]) => {
  const canvas = document.createElement("canvas").getContext("2d");
  const rows = fonts.flatMap(([family, weight], i) => sizes.flatMap((size) => pairs.map((pair) => {
    canvas.font = `${weight} ${size}px '${family}'`;
    return [i, Math.round(size * 100), pair, canvas.measureText(pair).width * 65536].join("\t");
  })));
  return rows.concat(own.sizes.flatMap((size) => {
    canvas.font = `${size}px Kerning`;
    const top = canvas.measureText("hx").actualBoundingBoxAscent;
    return own.pairs.map((pair) => {
      const { width, actualBoundingBoxLeft: left, actualBoundingBoxAscent: up } = canvas.measureText(pair);
      return [4, Math.round(size * 100), pair, width * 65536, 0 - left * 65536, (up - top) * 65536].join("\t");
    });
  }));
}, [fonts, pairs, sizes, own]);
await browser.close();
console.log(rows.join("\n"));

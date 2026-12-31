// Records whether Chromium kerns two letters over the border of an element whose font size differs a little, for
// text_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_kerning.mjs > pkg/scene/testdata/kerning.tsv
//
// Each line has the font size around, the size of the element, and how far its first letter is from the start of the
// letter before it, in px. PT Serif moves the V of "AV" towards the A. A size has 32 bits in a browser, so the sizes
// go in steps of a fraction of the last one of these bits.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const cases = [];
for (const size of [40, 20, 13.3, 100]) {
  const bit = 2 ** (Math.floor(Math.log2(size)) - 23);
  for (const steps of [0, 0.25, 0.45, 0.55, 1, 1.45, 1.55, 2, 3, 8, 100, 1000]) for (const sign of [1, -1]) if (steps || sign > 0) cases.push([`${size}px`, `${size + sign * steps * bit}px`]);
  for (const by of [0.001, 0.005, 0.01, 0.02, 0.05, 0.1, 1]) for (const sign of [1, -1]) cases.push([`${size}px`, `${Number((size + sign * by).toFixed(3))}px`]);
  cases.push([`${size}px`, "1em"], [`${size}px`, "100%"], [`${size}px`, "1.0000001em"], [`${size}px`, "1.00001em"]);
}
const browser = await launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(REPO + "/fixtures/layout/flex-row.html").href);
const font = (await import("node:fs")).readFileSync(REPO + "/fixtures/fonts/ptserif/PT_Serif-Web-Regular.ttf").toString("base64");
const lines = await page.evaluate(async ([cases, font]) => {
  const face = new FontFace("Kerned", `url(data:font/ttf;base64,${font})`);
  document.fonts.add(await face.load());
  return cases.map(([around, own]) => {
    document.body.innerHTML = `<div style="font: ${around} Kerned; white-space: nowrap">A<span style="font-size: ${own}">V</span></div>`;
    const div = document.body.firstChild;
    const range = document.createRange();
    range.selectNodeContents(div.lastChild.firstChild);
    return [around, own, range.getBoundingClientRect().left - div.getBoundingClientRect().left].join("\t");
  });
}, [cases, font]);
console.log(lines.join("\n"));
await browser.close();

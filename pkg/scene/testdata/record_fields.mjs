// Records how wide Chromium makes an <input> by its `size` and its font, for field_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_fields.mjs 2611 > pkg/scene/testdata/field-widths.tsv
//
// The argument is the seed for the 60 random sizes. Each line has a family, a weight, a font size in px, a `size`, and the width of the content box in px. The browser takes
// new inputs for each line, but the page stays the same, as it does for the frames of a video.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

let state = Number(process.argv[2] ?? 7);
const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
const sizes = ["9", "10", "12", "13", "13.3333", "14", "15", "16", "18", "20", "20.3", "24", "30", "32", "32.1", "40", "48", "55.7", "64", "64.7"];
for (let i = 0; i < 60; i++) sizes.push((9 + next() * 60).toFixed(1 + (i % 4)));

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/image-fixed.html`).href);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const lines = [];
for (const family of ["Poppins", "PT Serif"]) {
  for (const weight of [400, 700]) {
    for (const size of sizes) {
      const columns = ["", 1, 2, 7, 20, 33, 100, 2 + Math.floor(next() * 70)];
      const widths = await page.evaluate(([family, weight, size, columns]) => {
        document.body.innerHTML = columns.map((n) => `<input ${n === "" ? "" : `size="${n}" `}style="display: block; border: 0 solid; padding: 0; font: ${weight} ${size}px '${family}'" />`).join("");
        return [...document.body.children].map((e) => e.getBoundingClientRect().width);
      }, [family, weight, size, columns]);
      for (let i = 0; i < columns.length; i++) lines.push([family, weight, size, columns[i], widths[i]].join("\t"));
    }
  }
}
await browser.close();
console.log(lines.join("\n"));

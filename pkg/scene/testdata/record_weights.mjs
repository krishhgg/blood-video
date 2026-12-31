// Records which file of a family Chromium takes for a weight, for weights_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_weights.mjs > pkg/scene/testdata/weights.tsv
//
// Each row has the `font-weight` of the text, the place of the file that sets it, whether Chromium makes it bolder than
// the file, and the `font-weight` of each file, in the order in which they are added.
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

let state = 7;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// Often one of the weights around which the rules change.
const weight = () => (next() < 0.5 ? [100, 399, 400, 401, 499, 500, 501, 599, 600, 700][Math.floor(next() * 10)] : 1 + Math.floor(next() * 1000));
const face = () => (next() < 0.35 ? `${weight()}` : `${weight()} ${weight()}`);

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 100 }, deviceScaleFactor: 1 });
// Static files with different widths, so the width says which one it is.
const files = ["fixtures/fonts/poppins/Poppins-Regular.ttf", "fixtures/fonts/ptserif/PT_Serif-Web-Regular.ttf", "fixtures/fonts/poppins/Poppins-Bold.ttf"];
await page.evaluate((files) => {
  window.files = files.map((text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0)));
  window.show = async (faces, wanted, synthesis) => {
    document.fonts.clear();
    for (const [i, weight] of faces) {
      const face = new FontFace("T", window.files[i], { weight });
      await face.load();
      document.fonts.add(face);
    }
    document.body.innerHTML = `<span style="font: ${wanted} 40px T; font-synthesis: ${synthesis}">AV Text</span>`;
    return document.querySelector("span").getBoundingClientRect().width;
  };
}, files.map((path) => readFileSync(`${REPO}/${path}`).toString("base64")));
const show = async (faces, wanted, synthesis) => [await page.evaluate(([faces, wanted, synthesis]) => window.show(faces, wanted, synthesis), [faces, wanted, synthesis]), (await page.screenshot()).toString("base64")];

const alone = [];
for (const i of files.keys()) alone.push((await show([[i, "400"]], 400, "none"))[0]);
if (new Set(alone).size !== files.length) throw new Error("two files have the same width");
for (let n = 0; n < 600; n++) {
  const faces = Array.from({ length: next() < 0.6 ? 2 : 3 }, (_, i) => [i, face()]);
  const wanted = weight();
  const [width, plain] = await show(faces, wanted, "none");
  const [, own] = await show(faces, wanted, "weight");
  const place = alone.indexOf(width);
  if (place < 0) throw new Error(`no file has the width ${width}`);
  console.log([wanted, place, plain === own ? 0 : 1, ...faces.map(([, weight]) => weight)].join("\t"));
}
await browser.close();

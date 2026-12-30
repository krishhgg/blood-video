// Records whether Chromium draws the colour behind a picture that covers its box: each box once without a colour and once with red.
// The colour is that of the box itself, or of a box around it with the same size. "in a list" has a `none` over the picture.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_covered_colour.mjs
//
// It prints how many bytes of the two screenshots differ, and by how much at most.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const address = (bytes) => `url(data:image/png;base64,${bytes.toString("base64")})`;
const file = (name) => address(readFileSync(new URL(`backgrounds/${name}.png`, import.meta.url)));
// Opaque in every pixel, but the file can store alpha.
const solid = new PNG({ width: 16, height: 9 });
for (let i = 0; i < solid.data.length; i += 4) solid.data.set([(i * 7) % 256, (i * 3) % 256, 40, 255], i);
const PICTURES = { "without alpha": file("wide"), "with alpha 255": address(PNG.sync.write(solid)), translucent: file("glass") };
const BOXES = ["", "left: 20.4px; top: 20.7px", ...[0.77, 0.9, 1.1, 1.13, 1.25].map((s) => `transform: scale(${s})`), "transform: translate(3.4px, 2.6px)", "border: 3px solid #123456; transform: scale(1.1)", "padding: 5px; transform: scale(1.1)"];

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 240, height: 180 } });
const shot = async (picture, box, colour, around, over) => {
  const own = `${picture} center / cover`;
  const inside = around ? `<div style="height: 100%; background: ${over}${own}"></div>` : "";
  await page.setContent(`<body style="margin: 0; background: #fff"><div style="position: absolute; left: 20px; top: 20px; width: 121px; height: 83px; transform-origin: 0 0; ${box}; background: ${around ? colour || "none" : `${over}${colour}${own}`}">${inside}</div>`);
  await page.waitForTimeout(50);
  return PNG.sync.read(await page.screenshot()).data;
};
console.log(browser.version(), process.arch);
for (const [name, picture] of Object.entries(PICTURES)) for (const over of ["", "none, "]) {
  for (const box of [...BOXES, ...BOXES.slice(0, -1).map((one) => [one])]) {
    const around = Array.isArray(box);
    const [a, b] = [await shot(picture, box, "", around, over), await shot(picture, box, "#ff0000 ", around, over)];
    const gaps = [...a].map((v, i) => Math.abs(v - b[i])).filter((v) => v > 0);
    console.log([over ? `${name}, in a list` : name, around ? "around" : "itself", `${box}` || "nothing else", gaps.length, gaps.reduce((x, y) => Math.max(x, y), 0)].join("\t"));
  }
}
await browser.close();

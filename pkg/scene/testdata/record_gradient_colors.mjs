// Records in which space Chromium mixes a gradient that has `currentcolor`, for css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_gradient_colors.mjs > pkg/scene/testdata/gradient-colors.tsv
//
// Each line has a text colour, how the gradient from it to red is written, and nine pixels of it from left to right in
// hexadecimal digits. The four ways: `currentcolor` as it is, the same colour written out, and `currentcolor` with the
// space sRGB or Oklab named.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const colors = ["oklch(0.7 0.15 150)", "lab(50 60 -40)", "color(display-p3 0.2 0.8 0.3)", "color(srgb 0.2 0.8 0.3)", "rgb(none 200 90)", "rgb(80 200 90)", "#06c", "hsl(200 50% 40%)"];
const ways = { current: () => "90deg, currentcolor, red", written: (c) => `90deg, ${c}, red`, srgb: () => "90deg in srgb, currentcolor, red", oklab: () => "90deg in oklab, currentcolor, red" };
const [WIDE, HIGH, POINTS] = [256, 4, 9];
const browser = await launch();
const page = await browser.newPage({ viewport: { width: WIDE, height: HIGH } });
for (const color of colors) for (const [name, way] of Object.entries(ways)) {
  const css = `linear-gradient(${way(color)})`;
  await page.setContent(`<!doctype html><style>html, body { margin: 0 }</style><div style="width: ${WIDE}px; height: ${HIGH}px; color: ${color}; background-image: ${css}"></div>`);
  if (!(await page.evaluate((css) => CSS.supports("background-image", css), css))) throw new Error(`not taken: ${css}`);
  const picture = (await page.screenshot()).toString("base64");
  const pixels = await page.evaluate(async ({ picture, WIDE, POINTS }) => {
    const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob(), { colorSpaceConversion: "none" });
    const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 1, image.width, 1);
    return Array.from({ length: POINTS }, (_, i) => {
      const at = Math.round((i * (WIDE - 1)) / (POINTS - 1)) * 4;
      return [0, 1, 2].map((k) => data[at + k].toString(16).padStart(2, "0")).join("");
    });
  }, { picture, WIDE, POINTS });
  console.log([color, name, pixels.join(" ")].join("\t"));
}
await browser.close();

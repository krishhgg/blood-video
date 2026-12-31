// Records the pixels of colours with an alpha that can lie outside of sRGB, for bright_colors_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_bright_colors.mjs [count] [seed] > pkg/scene/testdata/bright-colors.tsv
//
// Each line has what is drawn with the colour, the colour, the ground behind it, and the red, green and blue in the middle of a
// flat area of it, in hexadecimal digits. Drawn are a background, a letter, a border, and a shadow without a blur, and then
// the same inside of an element with half the opacity. A tenth of the colours is opaque and a twelfth fully clear.
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [count, first] = [Number(process.argv[2] ?? 2000), Number(process.argv[3] ?? 1)];
let state = first;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const whole = (low, high) => low + Math.floor(random() * (high - low + 1));
const one = (list) => list[whole(0, list.length - 1)];
const fixed = (low, high, digits) => (low + random() * (high - low)).toFixed(digits);

const color = () => {
  const part = random(), alpha = part < 0.1 ? 100 : part < 0.18 ? 0 : whole(2, 98);
  const bright = `oklch(${fixed(30, 95, 1)}% ${fixed(0, 0.3, 3)} ${fixed(0, 360, 2)}`;
  // Tailwind writes the first form, and a hand the others.
  return one([() => `color-mix(in oklab, ${bright}) ${alpha}%, transparent)`, () => `color-mix(in oklab, ${bright}) ${alpha}%, transparent)`, () => `${bright} / ${alpha}%)`,
    () => `color(display-p3 ${fixed(0, 1, 3)} ${fixed(0, 1, 3)} ${fixed(0, 1, 3)} / ${alpha}%)`])();
};
const grey = () => { const g = whole(0, 255); return `rgb(${g}, ${g}, ${g})`; };
const ground = () => one([() => "rgb(255, 255, 255)", () => "rgb(0, 0, 0)", grey, () => `rgb(${whole(0, 255)}, ${whole(0, 255)}, ${whole(0, 255)})`])();
// A stem of this letter is about 9 px wide and goes through the middle.
const drawn = {
  background: (c) => `<div style="width: 24px; height: 24px; background-color: ${c}"></div>`,
  letter: (c) => `<div style="width: 24px; height: 24px; overflow: hidden; text-align: center; font-family: 'Poppins'; font-weight: 700; font-size: 60px; line-height: 24px; color: ${c}">l</div>`,
  border: (c) => `<div style="width: 24px; height: 24px; box-sizing: border-box; border-top: 24px solid ${c}"></div>`,
  shadow: (c) => `<div style="margin-top: -24px; width: 24px; height: 24px; box-shadow: 0 24px ${c}"></div>`,
};
for (const [kind, make] of Object.entries(drawn)) drawn[`faded ${kind}`] = (c) => `<div style="opacity: 0.5">${make(c)}</div>`;
const kinds = Object.keys(drawn);
const cases = Array.from({ length: count }, (_, i) => [kinds[i % kinds.length], color(), ground()]);

const [ACROSS, SIDE] = [50, 24], rows = Math.ceil(count / ACROSS);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: ACROSS * SIDE, height: rows * SIDE } });
const cells = cases.map(([kind, c, g], i) => `<div style="position: absolute; left: ${(i % ACROSS) * SIDE}px; top: ${Math.floor(i / ACROSS) * SIDE}px; width: ${SIDE}px; height: ${SIDE}px; overflow: hidden; background-color: ${g}"><div style="display: flex">${drawn[kind](c)}</div></div>`);
const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Bold.ttf", import.meta.url)).toString("base64");
await page.setContent(`<!doctype html><style>@font-face { font-family: Poppins; font-weight: 700; src: url(data:font/ttf;base64,${font}) } html, body { margin: 0 }</style>${cells.join("")}`);
await page.evaluate(async () => { await document.fonts.load("700 60px Poppins"); await document.fonts.ready; });
const picture = (await page.screenshot()).toString("base64");
const pixels = await page.evaluate(async ({ picture, count, ACROSS, SIDE }) => {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${picture}`)).blob(), { colorSpaceConversion: "none" });
  const context = new OffscreenCanvas(image.width, image.height).getContext("2d");
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, image.width, image.height);
  return Array.from({ length: count }, (_, i) => {
    const at = ((Math.floor(i / ACROSS) * SIDE + SIDE / 2) * image.width + (i % ACROSS) * SIDE + SIDE / 2) * 4;
    return [0, 1, 2].map((k) => data[at + k].toString(16).padStart(2, "0")).join("");
  });
}, { picture, count, ACROSS, SIDE });
for (const [i, c] of cases.entries()) console.log([...c, pixels[i]].join("\t"));
await browser.close();

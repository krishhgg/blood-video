// Records how Chromium fills boxes with rounded corners and turned boxes.
//
//   node pkg/draw/testdata/capture_outlines.mjs > pkg/draw/testdata/outlines.tsv
//
// Run it from the repository root after `npm --prefix tools/reference ci`. Each line has the box, the
// horizontal and vertical radii from the top left clockwise, a transform, and then the covered area of every row in 1/255 px. The page is 256 px
// square, because Chromium draws in tiles of that size and rounds again where a shape crosses a border.
import { createRequire } from "node:module";
import { resolve } from "node:path";

const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const FLAGS = ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"];
const SIZE = 256;

const turned = (degrees, x, y) => {
  const [s, c] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
  return [c, s, -s, c, x, y].map(Math.fround);
};
const moved = (x, y) => [1, 0, 0, 1, x, y].map(Math.fround);
// x, y, width, height, two radii, transform, and which corner is round if only one is, clockwise from
// the top left.
const cases = [
  // Circles around the radii where the number of curves or pieces changes.
  ...[1, 3, 4.1, 4.2, 6, 10.4, 10.8, 14, 16.4, 17, 24, 30, 42.5, 45, 60, 150, 175, 200].map((r) => [0, 10, Math.ceil(r) + 4, Math.ceil(r) + 4, r, r, moved(0, 0), 1]),
  // Ellipses.
  ...[[60, 20], [20, 60], [90, 12], [7, 100]].map(([rx, ry]) => [5, 5, rx * 2 + 10, ry * 2 + 10, rx, ry, moved(0, 0)]),
  // Upright boxes on fractions of a pixel, square and rounded.
  ...[[0.1, 0.1], [0.3, 0.4], [0.45, 0.7], [0.125, 0.875]].flatMap(([x, y]) => [0, 6].map((r) => [10, 10, 40, 30, r, r, moved(x, y)])),
  [10, 10, 40, 30, 0, 0, [1.3, 0, 0, 0.7, 0.2, 0.1].map(Math.fround)],
  [10, 10, 40, 30, 0, 0, [0, 1.3, -0.7, 0, 60, 0.1].map(Math.fround)],
  // Turned and skewed.
  ...[3, 10, 30, 45, 100].flatMap((d) => [0, 8, 25].map((r) => [0, 0, 70, 50, r, r, turned(d, 90, 60)])),
  [0, 0, 70, 50, 12, 20, [1, 0.2, 0.5, 0.8, 40, 30].map(Math.fround)],
];
// Shears, one corner at a time. The half axes of a corner almost cancel out in some of them, although
// the corner is long and flat.
const shear = (w, h, rx, ry, [a, b, c, d]) => {
  const middle = (p, q) => 128 - (Math.max(0, p, q, p + q) + Math.min(0, p, q, p + q)) / 2;
  const matrix = [a, b, c, d, middle(a * w, c * h), middle(b * w, d * h)].map(Math.fround);
  for (const corner of [0, 1, 2, 3]) cases.push([0, 0, w, h, rx, ry, matrix, corner]);
};
for (const way of [1, -1]) {
  for (const r of [3, 4, 5.7, 6]) shear(6, 6, r, r, [1, way * 20, 0, 20]);
  for (const [rx, ry] of [[3, 6], [8, 2]]) shear(8, 8, rx, ry, [1, (way * 14 * ry) / rx, 0, 14]);
  shear(5, 5, 4, 4, [20, 0, way * 20, 1]);
  for (const s of [0.5, 2]) shear(40, 40, 24, 24, [1, 0, way * s, 1]);
  const [s, c] = [Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)];
  shear(9, 9, 8, 8, [10 * c, 10 * s, way * 10 * c - 2 * s, way * 10 * s + 2 * c]);
}
// The same kind, with curves that bend by 14.6 to 15.9 px. Between 15.75 and 16 px a curve becomes 8 pieces.
for (const way of [1, -1]) {
  const [s, c] = [Math.sin(Math.PI / 4), Math.cos(Math.PI / 4)];
  for (const k of [9, 9.3, 9.5, 9.65, 9.72, 9.8]) shear(9, 9, 8, 8, [k * c, k * s, way * k * c - 2 * s, way * k * s + 2 * c]);
}

const browser = await chromium.launch({ headless: true, args: FLAGS });
const page = await browser.newPage({ viewport: { width: SIZE, height: SIZE }, deviceScaleFactor: 1 });
for (const [x, y, w, h, rx, ry, m, only] of cases) {
  const radii = [rx, ry].map((r) => [0, 1, 2, 3].map((i) => (only === undefined || only === i ? r : 0)));
  await page.setContent(`<body style="margin:0;background:#fff"><div style="transform-origin:0 0;transform:matrix(${m})">
    <div style="position:absolute;left:${x}px;top:${y}px;width:${w}px;height:${h}px;border-radius:${radii.map((r) => r.map((v) => `${v}px`).join(" ")).join(" / ")};background:#000"></div></div>`);
  const { data } = PNG.sync.read(await page.screenshot({ animations: "disabled" }));
  const rows = Array.from({ length: SIZE }, (_, row) => {
    let sum = 0;
    for (let i = 0; i < SIZE; i++) sum += 255 - data[(row * SIZE + i) * 4];
    return sum;
  });
  while (rows.at(-1) === 0) rows.pop();
  console.log([[x, y, w, h].join(" "), radii.flat().join(" "), m.join(" "), rows.join(" ")].join("\t"));
}
await browser.close();

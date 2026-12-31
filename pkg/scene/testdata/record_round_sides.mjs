// Records how the sides of a round border meet in Chromium if they have different colours, for paint_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_round_sides.mjs > pkg/scene/testdata/round-sides.tsv
//
// Each line has the letters of the top, right, bottom and left side, and the colours of four pixels on white, from the top
// left one clockwise. Each lies on a diagonal, in the middle of the border, where the side meets the one before it.
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { decode } from "../../../tools/reference/lib/compare.mjs";

const COLORS = { r: [204, 0, 0, 1], g: [0, 170, 0, 1], b: [0, 0, 204, 1], h: [204, 0, 0, 0.5], i: [0, 170, 0, 0.5], j: [0, 0, 204, 0.7], "-": [0, 0, 0, 0] };
const SIZE = 40;
const CELL = 50;
const all = Object.keys(COLORS).flatMap((a) => Object.keys(COLORS).flatMap((b) => Object.keys(COLORS).flatMap((c) => Object.keys(COLORS).map((d) => a + b + c + d))));
const css = (k) => `rgb(${COLORS[k].slice(0, 3).join(" ")} / ${COLORS[k][3]})`;
const browser = await launch();
const page = await browser.newPage({ viewport: { width: CELL * 20, height: CELL * 14 } });
for (let from = 0; from < all.length; from += 280) {
  const part = all.slice(from, from + 280);
  const box = (sides, n) => `<div style="position: absolute; box-sizing: border-box; left: ${(n % 20) * CELL + 5}px; top: ${Math.floor(n / 20) * CELL + 5}px; width: ${SIZE}px; height: ${SIZE}px; border: 8px solid; border-color: ${[...sides].map(css).join(" ")}; border-radius: 50%"></div>`;
  await page.setContent(`<!doctype html><html lang="en"><body style="margin: 0; background: #fff">${part.map(box).join("")}</body></html>`);
  const picture = decode(await page.screenshot());
  part.forEach((sides, n) => {
    const pixels = [[10, 10], [29, 10], [29, 29], [10, 29]].map(([x, y]) => {
      const at = ((Math.floor(n / 20) * CELL + 5 + y) * picture.width + (n % 20) * CELL + 5 + x) * 4;
      return [...picture.data.subarray(at, at + 3)].join(",");
    });
    process.stdout.write(`${sides}\t${pixels.join(" ")}\n`);
  });
}
await browser.close();

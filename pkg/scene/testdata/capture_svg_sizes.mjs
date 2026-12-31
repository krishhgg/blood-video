// Records the size and the place that Chromium gives an <svg>, for page_tests.blood: its attributes, its `viewBox` and its
// style in all combinations, in fifteen kinds of box.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/capture_svg_sizes.mjs > pkg/scene/testdata/svg-sizes.txt
//
//   node pkg/scene/testdata/capture_svg_sizes.mjs insets > pkg/scene/testdata/svg-insets.txt
//
// The second one has absolute ones with `left` and `right`, or at a place that the flow gives them. Two lines for each layout, as in
// record_boxes.mjs. `all` as last argument gives every combination, and not one of twenty.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const around = [
  "width: 300px; height: 200px", "width: 300px", "display: flex; width: 300px; height: 200px", "display: flex; flex-direction: column; width: 300px; height: 200px",
  "display: flex; align-items: center; justify-content: center; width: 300px; height: 200px", "position: absolute; left: 10px; top: 5px", "position: relative; width: 300px; height: 200px",
  // 300 px is also the width of an <svg> that has none, so these are wider.
  "width: 420px", "display: flex; width: 420px", "display: flex; align-items: center; width: 420px; height: 170px", "display: flex; flex-direction: column; width: 420px", "display: flex; flex-direction: column; align-items: center; width: 420px; height: 500px",
  "display: flex; position: absolute; left: 10px; top: 5px", "display: flex; flex-direction: column; position: absolute; left: 10px; top: 5px", "position: relative; width: 420px; height: 170px",
];
const attributes = ["", 'width="100" height="40"', 'width="100"', 'height="40"', 'width="100%" height="100%"'];
const sides = ["", "auto", "120px", "50%"];
const limits = ["", "max-width: 80px", "min-height: 90px", "max-width: 100%", "margin: 3px 11px 2px 5px; padding: 4px 6px 1px 2px", "box-sizing: border-box; border: 2px solid red; padding: 5px", "flex: 1"];
const layouts = [];
// What `left` and `right` do to an absolute one. The last boxes give it another place than their corner, which counts if both are `auto`.
const holders = [
  "position: relative; width: 300px; height: 200px", "position: relative; width: 300px; height: 200px; padding: 12px 30px 7px 21px; border: 3px solid red", "position: relative; display: flex; width: 420px; height: 170px; padding: 9px",
  "position: relative; display: flex; justify-content: center; align-items: center; width: 300px; height: 200px; padding: 0 0 0 25px", "position: relative; display: flex; justify-content: flex-end; width: 300px; height: 200px; padding: 0 17px 0 0", "position: relative; display: flex; flex-direction: column; align-items: center; width: 420px; height: 170px",
  "margin: 0 0 0 33px; width: 200px", "display: flex; flex-direction: column; align-items: flex-end; margin: 0 0 0 33px; width: 200px",
];
const insets = ["", "20px", "10%", "-20px", "200px", "0"];
const more = ["", "", "margin-left: 10px", "margin: 0 auto", "padding: 10px", "box-sizing: border-box; border: 5px solid red", "max-width: 80px", "min-width: 260px", "min-height: 190px", "width: 50%", "height: 40px", "top: 10px; bottom: 5px", "align-self: center"];
if (process.argv[2] === "insets") {
  for (const box of holders) for (const own of ['viewBox="0 0 100 50"', 'viewBox="0 0 70 90"', 'viewBox="0 0 100 50" height="40"', ""]) for (const left of insets) for (const right of insets) for (const rest of more) {
    const style = ["position: absolute", left && `left: ${left}`, right && `right: ${right}`, rest].filter(Boolean).join("; ");
    layouts.push(`<div style="position: relative; width: 640px; height: 360px"><div style="${box}"><svg ${own && `${own} `}style="${style}"></svg><div style="width: 9px; height: 9px"></div></div></div>`);
  }
} else for (const box of around) for (const own of attributes) for (const view of ["", 'viewBox="0 0 90 60"']) for (const width of sides) for (const height of sides) for (const limit of limits) {
  const style = [box.startsWith("position: relative") ? "position: absolute" : "display: block", width && `width: ${width}`, height && `height: ${height}`, limit].filter(Boolean).join("; ");
  const svg = `<svg ${[own, view, `style="${style}"`].filter(Boolean).join(" ")}></svg>`;
  layouts.push(`<div style="position: relative; width: 640px; height: 360px"><div style="${box}">${svg}<div style="width: 9px; height: 9px"></div></div></div>`);
}
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent("<!doctype html><style>body { margin: 0 }</style><body></body>");
const lines = await page.evaluate((layouts) => layouts.flatMap((html) => {
  document.body.innerHTML = html;
  return [html, [...document.body.querySelectorAll("*")].map((e) => { const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(","); }).join(" ")];
}), layouts);
await browser.close();
// One of twenty, chosen by a fixed sequence, so that the choice does not follow the order of the lists.
console.log(lines.filter((_, i) => process.argv.at(-1) === "all" || ((Math.imul(i >> 1, 0x9e3779b1) ^ 0x5bd1e995) >>> 0) % 1009 % 20 === 0).join("\n"));

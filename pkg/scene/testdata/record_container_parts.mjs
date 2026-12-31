// Records whether a `::before` or `::after` that is a container keeps margins apart in Chromium, for contained_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_container_parts.mjs > pkg/scene/testdata/container-parts.tsv
//
// The part is alone in a box, and the box after it has a margin of 6 px. Each line has the style of the part, and y and height of the
// box around both, of the box of the part, and of the one after it, in px.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const extras = ["", "width: 50px", "height: 0", "height: 5px", "min-height: 5px", "padding-top: 1px", "border-top: 1px solid red", "margin: 3px 0 8px", "overflow: hidden", "position: absolute", "position: relative", "white-space: pre"];
const cases = [];
for (const type of ["normal", "inline-size", "size"]) for (const display of ["block", "flex"]) for (const extra of extras)
  for (const part of ["before", "after"]) for (const content of ["", " ", "x"]) cases.push(`#c::${part} { content: '${content}'; display: ${display}; container-type: ${type}; ${extra} }`);
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><style></style><body style="margin: 0"><div id="o" style="position: absolute; top: 0; width: 300px; font: 16px/20px Arial"><div id="a"><div id="c"></div><div id="b" style="margin-top: 6px; height: 9px"></div></div></div>`);
const lines = await page.evaluate((cases) => cases.map((css) => {
  document.querySelector("style").textContent = css;
  return [css, ...["a", "c", "b"].map((id) => { const r = document.getElementById(id).getBoundingClientRect(); return `${r.y},${r.height}`; })].join("\t");
}), cases);
await browser.close();
console.log(lines.join("\n"));

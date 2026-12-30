// Records what a container changes besides its own size, for contained_tests.blood and docs/css.md.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_containers.mjs > pkg/scene/testdata/container-effects.tsv
//
// Each line has a type, what was looked at, and whether it is as without the container. `containers.txt`
// has layouts. This is for what those do not show: what lies on top, `position: fixed`, and boxes in lines of text,
// and what `offsetLeft` counts from.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const box = (css, inner = "", more = "") => `<div style="${css}"${more}>${inner}</div>`;
const small = (css) => box(`width: 50px; height: 50px; ${css}`);
// The size is fixed in all of them, so that only the other effects are left.
const fixed = "width: 50px; height: 50px";
const cases = {
  "z-index of a child counts outside": (c) => box(`${c}; ${fixed}`, small("position: relative; z-index: 5; background: red")) + small("position: relative; z-index: 1; margin-top: -50px; background: blue"),
  "negative z-index of a child counts outside": (c) => box("position: relative; z-index: 0; background: lime", box(`${c}; ${fixed}; background: blue`, small("position: relative; z-index: -1; background: red"))),
  "the box lies below positioned ones": (c) => box("position: relative; width: 50px; height: 50px; background: red") + box(`${c}; ${fixed}; margin-top: -50px; background: blue`),
  "order among plain boxes": (c) => box(`${c}; ${fixed}; background: red`) + small("margin-top: -50px; background: blue"),
  "contents beyond the box are seen": (c) => box(`${c}; width: 9px; height: 9px`, small("background: red")),
  "fixed children": (c) => box("padding: 30px", box(`${c}; ${fixed}`, box("position: fixed; top: 3px; left: 4px; width: 9px; height: 9px"))),
  "absolute children": (c) => box("position: relative; padding: 30px", box(`${c}; ${fixed}`, box("position: absolute; top: 3px; left: 4px; width: 50%; height: 9px"))),
  "offsetParent of a child": (c) => box("padding: 30px", box(`${c}; ${fixed}; padding: 5px`, small("margin: 3px"))),
  "baseline of a block in a line": (c) => box("font: 20px/30px Arial", `x${box(`display: inline-block; ${c}; ${fixed}`, "y")}z<span>w</span>`),
  "baseline of a flex box in a line": (c) => box("font: 20px/30px Arial", `x${box(`display: inline-flex; ${c}; ${fixed}`, "y")}z<span>w</span>`),
  "baseline of an item in a row": (c) => box("font: 20px/30px Arial; display: flex; align-items: baseline", box(`${c}; ${fixed}; padding-top: 9px`, "y") + box("", "w")),
  "margins of the last child": (c) => box("width: 90px", box(c + "; width: 50px", box("height: 9px; margin: 5px 0 20px")) + small("")),
  "an image": (c) => box("position: absolute", `<img src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='10'/%3E" style="display: block; ${c}">`),
  "an inline element": (c) => box("font: 20px/30px Arial", `a <span style="${c}">b <span>c</span></span> d`),
};
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
async function look(html) {
  await page.setContent(`<!doctype html><body style="margin: 0">${html}`);
  await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
  return page.evaluate(() => {
    const boxes = [...document.body.querySelectorAll("*")].map((e) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join(); });
    const parents = [...document.body.querySelectorAll("div")].map((e) => `${e.offsetLeft},${e.offsetTop},${[...document.querySelectorAll("*")].indexOf(e.offsetParent)}`);
    return [...boxes, ...parents, ...[5, 25, 45].map((at) => { const top = document.elementFromPoint(at, at); return top ? getComputedStyle(top).backgroundColor : "none"; })].join(" ");
  });
}
for (const type of ["inline-size", "size"]) {
  for (const [name, make] of Object.entries(cases)) console.log([type, name, (await look(make("top: auto"))) === (await look(make(`container-type: ${type}`))) ? "same" : "different"].join("\t"));
}
await browser.close();

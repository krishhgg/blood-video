// Records what `inherit`, `initial`, `unset` and `revert` stand for in Chromium, for keyword_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_keywords.mjs > pkg/scene/testdata/keywords.tsv
//
// Each line has a tag, the style of its parent, its own style, and the computed values of the element that the
// last declaration of its own style changed. The page has `box-sizing: border-box` for everything, as the page
// of a Remotion project. The browser writes `flow-end` for `flex-end`, and here it is `flex-end` again. The boxes are in one that is not displayed, so that a `%` stays as it is.
import { launch } from "../../../tools/reference/lib/browser.mjs";

// Two parents, and an element that has something else.
const parents = [
  "color: rgb(200, 0, 0); font-family: Poppins; font-size: 20px; font-weight: 300; font-kerning: none; line-height: 1.5; letter-spacing: 1px; text-align: right; white-space: nowrap; position: relative; z-index: 3; box-sizing: content-box; width: 50%; height: 2em; min-width: 5px; min-height: 6px; max-width: 70px; max-height: calc(1px + 80%); margin: 1px 2% 3px auto; padding: 5px 6px 7% 8px; inset: 9px auto 10% 11px; border-top: 3px solid rgb(0, 0, 9); border-right: 4px solid; border-bottom: 2.5px solid rgb(0, 9, 0); border-left: 5px hidden rgb(9, 0, 0); border-radius: 1px 2px 3% 4px / 5px; flex: 2 3 40px; flex-direction: column-reverse; flex-wrap: wrap; gap: 3px 4%; justify-content: center; align-content: space-between; align-items: flex-end; align-self: center; overflow: hidden; opacity: 0.5; background-color: rgb(0, 0, 90); box-shadow: 1px 2px 3px rgb(7, 8, 9); transform: translate(10%, 2px) scale(2); transform-origin: 1px 20%",
  "display: flex; color: rgb(0, 0, 200); font-size: 2em; line-height: 150%; background-image: linear-gradient(90deg, rgb(1, 2, 3), rgb(4, 5, 6) 30%); background-color: rgb(1, 1, 1); font-weight: bold; margin: 1em; border: 1em solid rgb(5, 5, 5)",
  "",
];
const names = [
  "color", "font-size", "font-weight", "font-kerning", "line-height", "letter-spacing", "text-align", "white-space", "display", "position", "z-index",
  "box-sizing", "width", "height", "min-width", "min-height", "max-width", "max-height", "margin", "margin-top", "margin-right", "margin-bottom", "margin-left",
  "padding", "padding-top", "padding-right", "padding-bottom", "padding-left", "inset", "top", "right", "bottom", "left", "border", "border-top", "border-right",
  "border-bottom", "border-left", "border-width", "border-style", "border-color", "border-top-width", "border-right-style", "border-bottom-color", "border-left-width",
  "border-radius", "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "flex", "flex-grow", "flex-shrink",
  "flex-basis", "flex-direction", "flex-wrap", "gap", "row-gap", "column-gap", "justify-content", "align-content", "align-items", "align-self", "overflow", "opacity",
  "background", "background-color", "background-image", "box-shadow", "transform", "transform-origin", "filter", "text-transform",
];
const other = "color: rgb(0, 100, 0); font-size: 30px; font-weight: 500; font-kerning: normal; line-height: 9px; letter-spacing: 2px; text-align: center; white-space: normal; display: inline; position: relative; z-index: 1; width: 1px; height: 2px; min-width: 3px; min-height: 4px; max-width: 5px; max-height: 6px; margin: 7px; padding: 8px; inset: 9px; border: 1px solid rgb(1, 1, 1); border-radius: 11px; flex: 5 6 7px; flex-direction: row-reverse; flex-wrap: wrap-reverse; gap: 12px; justify-content: flex-end; align-content: flex-end; align-items: baseline; align-self: baseline; overflow: visible; opacity: 0.25; background-color: rgb(2, 2, 2); background-image: linear-gradient(rgb(3, 3, 3), rgb(4, 4, 4)); box-shadow: 0 0 1px rgb(1, 1, 1); transform: scale(3); transform-origin: 5px 5px";

const cases = [];
for (const name of names) {
  for (const word of ["inherit", "initial", "unset", "revert"]) {
    for (const parent of word === "inherit" || name === "font-size" ? [0, 1, 2] : [0]) cases.push(["div", parents[parent], other, `${name}: ${word}`]);
  }
}
for (const word of ["INHERIT", "Initial", "unset", "revert"]) {
  for (const [tag, list] of [["h1", ["font-size", "font-weight", "margin", "margin-top", "margin-left", "display"]], ["h5", ["font-size", "margin-bottom"]], ["p", ["margin", "margin-bottom"]], ["blockquote", ["margin", "margin-left", "margin-top"]], ["strong", ["font-weight", "color"]], ["mark", ["color", "background", "background-color", "background-image"]]]) {
    for (const name of list) for (const own of ["", "font-size: 30px; font-weight: 300; margin: 5px; background: rgb(8, 8, 8); color: rgb(9, 9, 9)"]) cases.push([tag, parents[0], own, `${name}: ${word}`]);
  }
}
// A border without a colour takes that of the element that has it in the end.
for (const name of ["border", "border-top", "border-color", "border-top-color"]) cases.push(["div", "color: rgb(200, 0, 0); border: 2px solid", "color: rgb(0, 0, 7); border: 3px solid rgb(1, 1, 1)", `${name}: inherit`]);
for (const more of ["border-style: solid", "border-width: 9px"]) cases.push(["div", "border: 7.6px hidden rgb(1, 2, 3)", more, "border-width: inherit"], ["div", "", more, "border: initial"]);

const browser = await launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html lang="en"><style>* { box-sizing: border-box }</style><body><div style="display: none"><div id="parent"></div></div></body></html>');
const lines = await page.evaluate((cases) => {
  const parent = document.getElementById("parent");
  const sides = ["top", "right", "bottom", "left"];
  const all = [
    "color", "font-size", "font-weight", "font-kerning", "line-height", "letter-spacing", "text-align", "white-space", "display", "position", "z-index", "box-sizing", "width", "height",
    "min-width", "min-height", "max-width", "max-height", ...sides.flatMap((s) => [s, `margin-${s}`, `padding-${s}`, `border-${s}-width`, `border-${s}-style`, `border-${s}-color`]),
    "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "flex-grow", "flex-shrink", "flex-basis", "flex-direction", "flex-wrap",
    "row-gap", "column-gap", "justify-content", "align-content", "align-items", "align-self", "overflow", "opacity", "background-color", "background-image", "box-shadow", "transform", "transform-origin",
  ];
  const values = (tag, own) => {
    const e = parent.appendChild(document.createElement(tag));
    e.style.cssText = own;
    const style = getComputedStyle(e);
    const out = all.map((name) => (name.startsWith("transform") ? e.computedStyleMap().get(name).toString() : style.getPropertyValue(name).replace(/^flow-(start|end)$/, "flex-$1")));
    e.remove();
    return out;
  };
  return cases.map(([tag, outside, own, last]) => {
    parent.style.cssText = outside;
    const before = values(tag, own);
    const after = values(tag, own ? `${own}; ${last}` : last);
    const changed = all.map((name, i) => (after[i] === before[i] ? "" : `${name}: ${after[i]}`)).filter(Boolean).join("; ");
    return [tag, outside, own, last, changed].join("\t");
  });
}, cases);
await browser.close();
// The long styles once at the top, and then by number.
const styles = [...new Set(lines.flatMap((line) => line.split("\t").slice(1, 3)))];
console.log([...styles.map((s) => `style\t${s}`), ...lines.map((line) => line.split("\t").map((v, i) => (i === 1 || i === 2 ? styles.indexOf(v) : v)).join("\t"))].join("\n"));

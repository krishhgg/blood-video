// Records what `inherit`, `initial`, `unset` and `revert` stand for in Chromium, for keyword_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_keywords.mjs > pkg/scene/testdata/keywords.tsv
//   node pkg/scene/testdata/record_keywords.mjs shorthands > pkg/scene/testdata/shorthands.tsv
//   node pkg/scene/testdata/record_keywords.mjs digits > pkg/scene/testdata/digits.tsv
//   node pkg/scene/testdata/record_keywords.mjs wraps > pkg/scene/testdata/wraps.tsv
//
// The last one is for `text-wrap` and its parts. The third one is for digits of one width. The second one is for properties such as `margin-inline` and `flex-flow`, with values and with these words.
//
// Each line has a tag, the style of its parent, its own style, and the computed values of the element that the
// last declaration of its own style changed, or `-` if the browser does not take that one. The page has `box-sizing: border-box` for everything, as the page
// of a Remotion project. The browser writes `flow-end` for `flex-end`, and here it is `flex-end` again. The boxes are in one that is not displayed, so that a `%` stays as it is.
import { launch } from "../../../tools/reference/lib/browser.mjs";

// Two parents, and an element that has something else.
const parents = [
  "color: rgb(200, 0, 0); font-family: Poppins; font-size: 20px; font-weight: 300; font-kerning: none; line-height: 1.5; letter-spacing: 1px; text-align: right; white-space: nowrap; position: relative; z-index: 3; box-sizing: content-box; width: 50%; height: 2em; min-width: 5px; min-height: 6px; max-width: 70px; max-height: calc(1px + 80%); margin: 1px 2% 3px auto; padding: 5px 6px 7% 8px; inset: 9px auto 10% 11px; border-top: 3px solid rgb(0, 0, 9); border-right: 4px solid; border-bottom: 2.5px solid rgb(0, 9, 0); border-left: 5px hidden rgb(9, 0, 0); border-radius: 1px 2px 3% 4px / 5px; flex: 2 3 40px; flex-direction: column-reverse; flex-wrap: wrap; gap: 3px 4%; justify-content: center; align-content: space-between; align-items: flex-end; align-self: center; justify-items: flex-end; justify-self: flex-start; overflow: hidden; opacity: 0.5; background-color: rgb(0, 0, 90); box-shadow: 1px 2px 3px rgb(7, 8, 9); transform: translate(10%, 2px) scale(2); transform-origin: 1px 20%",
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
const other = "color: rgb(0, 100, 0); font-size: 30px; font-weight: 500; font-kerning: normal; line-height: 9px; letter-spacing: 2px; text-align: center; white-space: normal; display: inline; position: relative; z-index: 1; width: 1px; height: 2px; min-width: 3px; min-height: 4px; max-width: 5px; max-height: 6px; margin: 7px; padding: 8px; inset: 9px; border: 1px solid rgb(1, 1, 1); border-radius: 11px; flex: 5 6 7px; flex-direction: row-reverse; flex-wrap: wrap-reverse; gap: 12px; justify-content: flex-end; align-content: flex-end; align-items: baseline; align-self: baseline; justify-items: center; justify-self: center; overflow: visible; opacity: 0.25; background-color: rgb(2, 2, 2); background-image: linear-gradient(rgb(3, 3, 3), rgb(4, 4, 4)); box-shadow: 0 0 1px rgb(1, 1, 1); transform: scale(3); transform-origin: 5px 5px";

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

if (process.argv[2] === "shorthands") {
  cases.length = 0;
  let state = 20261229;
  const pick = (list) => {
    state = (Math.imul(state, 48271) >>> 0) % 2147483647;
    return list[state % list.length];
  };
  const some = (...makes) => () => makes.map((make) => make()).join(" ");
  const length = () => pick(["0", "3px", "1em", "12.5%", "calc(1px + 5%)", "2rem"]);
  const offset = () => pick([length(), length(), "-4px", "auto"]);
  const box = () => pick(["center", "flex-start", "flex-end", "stretch", "normal", "baseline"]);
  const spread = () => pick(["center", "flex-start", "flex-end", "stretch", "normal", "space-between", "space-around", "space-evenly"]);
  const flow = () => pick(["row", "row-reverse", "column", "column-reverse", "wrap", "nowrap", "wrap-reverse"]);
  const table = [];
  for (const [name, one] of [["inset", offset], ["margin", offset], ["padding", length]]) {
    for (const way of ["block", "inline"]) table.push([`${name}-${way}`, [one, some(one, one), some(one, one, one)], 8], [`${name}-${way}-start`, [one, some(one, one)], 4], [`${name}-${way}-end`, [one], 4]);
  }
  for (const name of ["inline-size", "block-size", "min-inline-size", "min-block-size"]) table.push([name, [() => pick([length(), "auto", "none", "-1px"])], 8]);
  for (const name of ["max-inline-size", "max-block-size"]) table.push([name, [() => pick([length(), "auto", "none"])], 6]);
  table.push(["flex-flow", [flow, some(flow, flow), some(flow, flow), some(flow, flow, flow)], 40]);
  table.push(["place-content", [spread, some(spread, spread), some(spread, box), some(spread, spread, spread)], 24]);
  table.push(["place-items", [box, some(box, box), some(box, spread), () => "auto"], 24], ["place-self", [box, some(box, box), () => pick(["auto", "auto center", "center auto"]), some(box, box, box)], 24]);
  table.push(["justify-items", [box, () => "auto"], 10], ["justify-self", [box, () => "auto", some(box, box)], 10]);
  for (const [name, makes, count] of table) {
    for (let i = 0; i < count; i++) cases.push(["div", "", other, `${name}: ${makes[i % makes.length]()}`]);
    for (const word of ["inherit", "initial", "unset", "revert"]) cases.push(["div", parents[0], other, `${name}: ${word}`]);
    cases.push(["p", parents[0], "font-size: 30px; margin: 3px; padding: 4px", `${name}: revert`]);
  }
}

if (process.argv[2] === "digits") {
  cases.length = 0;
  const wide = "font-variant-numeric: tabular-nums";
  const words = ["normal", "tabular-nums", "TABULAR-NUMS", "Normal", "tabular-nums tabular-nums", "normal tabular-nums", "tabular-nums normal", "tabular-nums, normal", "none", "auto", "tnum", "0", "ordinal", "slashed-zero", "lining-nums", "oldstyle-nums", "proportional-nums", "diagonal-fractions", "stacked-fractions", "ordinal tabular-nums", "tabular-nums slashed-zero", "proportional-nums tabular-nums", "lining-nums tabular-nums ordinal", "small-caps", "small-caps tabular-nums", "common-ligatures tabular-nums", "inherit", "initial", "unset", "revert", "inherit normal"];
  const fonts = ["20px Poppins", "bold 20px/2 Poppins", "tabular-nums 20px Poppins", "20px tabular-nums Poppins", "inherit", "initial", "unset"];
  for (const parent of ["", wide, "font-variant: tabular-nums"]) for (const own of ["", wide, "font-variant-numeric: normal", "font-variant: tabular-nums", "font: 9px Poppins"]) {
    for (const name of ["font-variant-numeric", "font-variant"]) for (const word of words) cases.push(["div", parent, own, `${name}: ${word}`]);
    for (const font of fonts) cases.push(["div", parent, own, `font: ${font}`]);
  }
}

const wraps = process.argv[2] === "wraps";
if (wraps) {
  cases.length = 0;
  const modes = ["wrap", "nowrap"], ways = ["auto", "stable", "balance", "pretty"], wrong = ["normal", "none", "0", "avoid-short-last-line", "pre", "wrap, nowrap"];
  const both = [...modes, ...ways].flatMap((a) => [...modes, ...ways].map((b) => `${a} ${b}`));
  const list = [
    ["text-wrap", [...modes, ...ways, ...both, ...wrong, "NoWrap", "Wrap STABLE", "nowrap auto wrap", "auto nowrap auto"]],
    ["text-wrap-mode", [...modes, ...ways, ...wrong, "NOWRAP", "wrap nowrap"]],
    ["text-wrap-style", [...modes, ...ways, ...wrong, "Stable", "auto auto"]],
    ["white-space", ["normal", "nowrap"]],
  ];
  for (const parent of ["", "text-wrap: nowrap", "white-space: nowrap"]) for (const own of ["", "text-wrap: nowrap stable", "white-space: nowrap", "text-wrap-mode: wrap"]) {
    for (const [name, words] of list) for (const word of [...words, "inherit", "initial", "unset"]) cases.push(["div", parent, own, `${name}: ${word}`]);
  }
}

const browser = await launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html lang="en"><style>* { box-sizing: border-box }</style><body><div style="display: none"><div id="parent"></div></div></body></html>');
const lines = await page.evaluate(([cases, more]) => {
  const parent = document.getElementById("parent");
  const sides = ["top", "right", "bottom", "left"];
  const all = [
    "color", "font-size", "font-weight", "font-kerning", "font-variant-numeric", "line-height", "letter-spacing", "text-align", "white-space", "display", "position", "z-index", "box-sizing", "width", "height",
    "min-width", "min-height", "max-width", "max-height", ...sides.flatMap((s) => [s, `margin-${s}`, `padding-${s}`, `border-${s}-width`, `border-${s}-style`, `border-${s}-color`]),
    "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "flex-grow", "flex-shrink", "flex-basis", "flex-direction", "flex-wrap",
    ...more, "row-gap", "column-gap", "justify-content", "align-content", "align-items", "align-self", "justify-items", "justify-self", "overflow", "opacity", "background-color", "background-image", "box-shadow", "transform", "transform-origin",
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
    const [name, value] = last.split(": ");
    if (!CSS.supports(name, value)) return [tag, outside, own, last, "-"].join("\t");
    const changed = all.map((name, i) => (after[i] === before[i] ? "" : `${name}: ${after[i]}`)).filter(Boolean).join("; ");
    return [tag, outside, own, last, changed].join("\t");
  });
}, [cases, wraps ? ["text-wrap-mode", "text-wrap-style"] : []]);
await browser.close();
// The long styles once at the top, and then by number.
const styles = [...new Set(lines.flatMap((line) => line.split("\t").slice(1, 3)))];
console.log([...styles.map((s) => `style\t${s}`), ...lines.map((line) => line.split("\t").map((v, i) => (i === 1 || i === 2 ? styles.indexOf(v) : v)).join("\t"))].join("\n"));

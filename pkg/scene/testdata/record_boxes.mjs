// Records where Chromium puts the boxes of random layouts, for page_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_boxes.mjs block > pkg/scene/testdata/blocks.txt
//   node pkg/scene/testdata/record_boxes.mjs flex > pkg/scene/testdata/flex.txt
//   node pkg/scene/testdata/record_boxes.mjs words 1 300 > pkg/scene/testdata/words.txt
//   node pkg/scene/testdata/record_boxes.mjs page > pkg/scene/testdata/page.txt
//   node pkg/scene/testdata/record_boxes.mjs tables 1 450 > pkg/scene/testdata/tables.txt
//   node pkg/scene/testdata/record_boxes.mjs table-widths 1 500 > pkg/scene/testdata/table-widths.txt
//   node pkg/scene/testdata/record_boxes.mjs images 1 5000 > new.txt
//   node pkg/scene/testdata/record_boxes.mjs shares 1 300 > pkg/scene/testdata/flex-rounding.txt
//   node pkg/scene/testdata/record_boxes.mjs again pkg/scene/testdata/reduced.txt > new.txt
//
// "words" is "flex" with every other word and spelling that docs/css.md lists and that can move a box.
// "page" has what can be outermost in a composition, in elements like those of the page of a video: a column of
// the size of the frame. The others are in a block.
// "tables" is "flex" with `display: table` around the children of many boxes, most of them as docs/css.md lists it.
// "table-widths" is the same with tables that have any width, limits and margins, without a height.
// "images" has only columns with images that follow a height. "shares" has only rows and columns whose items share what is
// too much or too little, to show how that is rounded. The last one records the layouts of a
// file again. The others take more arguments: the seed, the
// number of layouts, and how deep they go.
//
// Each layout takes two lines: the HTML, and x,y,width,height of every border box in 1/64 px, or -
// for an element without a box. Uses the browser of the reference pages.
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const again = process.argv[2] === "again";
const withWords = process.argv[2] === "words";
const ownWidths = process.argv[2] === "table-widths";
const withTables = process.argv[2] === "tables" || ownWidths;
const inPage = process.argv[2] === "page";
const withFlex = process.argv[2] === "flex" || withWords || inPage || withTables;
const seed = Number(process.argv[3] ?? 1);
const count = Number(process.argv[4] ?? 400);
const deepest = Number(process.argv[5] ?? 2);
let state = seed >>> 0;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;

const size = () => pick(["0", "13px", "40px", "77.7px", "120px", "260px", "10%", "33.3%", "50%", "100%", "auto"]);
const limit = () => pick(["0", "30px", "90px", "150.3px", "20%", "60%"]);
const side = () => pick(["0", "5px", "12.4px", "-9px", "7%", "-5%", "auto"]);
const space = () => pick(["0", "3px", "11.3px", "4%"]);
const inset = () => pick(["0", "10px", "-6.6px", "15%", "auto"]);
const align = ["stretch", "flex-start", "flex-end", "center", "baseline"];
const spread = ["flex-start", "flex-end", "center", "space-between", "space-around", "space-evenly"];

const list = (value, most) => Array.from({ length: 1 + Math.floor(next() * most) }, value).join(" ");
const em = () => pick(["0.5em", "2em", "-1em", "1rem", "3rem", "0"]);
const emSize = () => pick(["0.5em", "2em", "1rem", "5rem", "0em"]);
const line = () => pick(["thin", "medium", "thick", "0", "4px", "0.4em", "0.3px"]);
const lineStyle = () => pick(["solid", "solid", "none", "hidden"]);

// Words that the lists in `style` leave out. They come last, so they also replace what is there.
function words(parentIsFlex, isFlex, isAbsolute) {
  const out = [];
  const add = (chance, name, value) => some(chance) && out.push(`${name}: ${value()}`);
  const every = [...align, "normal", "normal"];
  add(isAbsolute ? 0.5 : parentIsFlex ? 0.3 : 0.05, "align-self", () => pick([...every, "auto"]));
  add(isFlex ? 0.3 : 0.1, "align-items", () => pick(every));
  add(isFlex ? 0.3 : 0.1, "justify-content", () => pick([...spread, "normal", "stretch"]));
  add(isFlex ? 0.2 : 0.05, "align-content", () => pick(isFlex ? [...spread, "normal"] : ["normal", "stretch"]));
  add(isFlex ? 0.2 : 0.1, "gap", () => pick(["normal", "normal 7px", "7px normal", "1em", "0.5rem 3%"]));
  add(isFlex ? 0.2 : 0.05, "row-gap", () => pick(["normal", "8px", "1em", "4%"]));
  add(isFlex ? 0.2 : 0.05, "column-gap", () => pick(["normal", "8px", "1em", "4%"]));
  add(parentIsFlex ? 0.3 : 0.05, "flex", () => pick(["none", "auto", "1", "2 3", "1 1 40px", "0 0 30%", "50px", "3em 1", "0 1 auto", "0", "1 1 0", "40px 2 3", "0px", "0%"]));
  if (parentIsFlex) add(0.1, "flex-basis", () => pick(["2em", "3rem", "0.5em"]));
  add(0.06, "font-size", () => pick(["20px", "0.5em", "150%", "2rem", "0"]));
  if (parentIsFlex && isFlex && some(0.1)) out.push("flex-direction: column", "flex-wrap: wrap", `width: ${pick(["100px", "33.3px", "240px"])}`);
  add(0.08, "width", emSize);
  add(0.08, "height", emSize);
  add(0.06, "min-width", () => pick(["auto", emSize()]));
  add(0.06, "min-height", () => pick(["auto", emSize()]));
  add(0.06, "max-width", () => pick(["none", emSize()]));
  add(0.06, "max-height", () => pick(["none", emSize()]));
  add(0.08, "margin", () => list(() => pick([side(), em()]), 4));
  add(0.08, "padding", () => list(() => pick([space(), emSize()]), 4));
  for (const name of ["top", "right", "bottom", "left"]) {
    add(0.04, `margin-${name}`, () => pick([side(), em()]));
    add(0.04, `padding-${name}`, () => pick([space(), emSize()]));
    add(0.03, `border-${name}`, () => `${line()} ${lineStyle()} red`);
    add(0.02, `border-${name}-width`, line);
    add(0.02, `border-${name}-style`, lineStyle);
    add(0.06, name, () => pick([inset(), em()]));
  }
  add(0.06, "inset", () => list(() => pick([inset(), em()]), 4));
  add(0.05, "border-width", () => list(line, 4));
  add(0.05, "border-style", () => list(lineStyle, 4));
  add(0.05, "border", () => pick(["solid", "none", "red solid thin", "hidden 9px", "6px", "red", "2em solid"]));
  add(0.08, "box-sizing", () => pick(["content-box", "border-box"]));
  add(0.05, "overflow", () => pick(["visible", "hidden"]));
  add(0.05, "transform", () => pick(["none", "translate(0)", "scale(1)", "rotate(0deg)", "skewX(0)", "matrix(1, 0, 0, 1, 0, 0)"]));
  add(0.05, "z-index", () => pick(["auto", "0", "-1", "3"]));
  add(0.05, "opacity", () => pick(["0.5", "20%"]));
  add(0.05, "text-align", () => pick(["start", "end"]));
  if (!isAbsolute) add(0.06, "position", () => "static");
  // After lengths in em, which it changes all the same.
  add(0.06, "font-size", () => pick(["20px", "0.5em", "2rem", "0"]));
  return out;
}

function style(parentIsFlex) {
  const out = [];
  const add = (chance, name, value) => some(chance) && out.push(`${name}: ${value()}`);
  const flex = withFlex && some(0.4);
  if (flex) {
    out.push("display: flex");
    add(0.5, "flex-direction", () => pick(["row", "column", "row-reverse", "column-reverse"]));
    add(0.4, "flex-wrap", () => pick(["wrap", "wrap-reverse", "nowrap"]));
    add(0.4, "justify-content", () => pick(spread));
    add(0.4, "align-items", () => pick(align));
    add(0.3, "align-content", () => pick([...spread, "stretch"]));
    add(0.3, "gap", () => pick(["6px", "10.7px 3px", "5%"]));
  } else {
    add(0.03, "display", () => "none");
    add(0.01, "align-content", () => pick(spread));
  }
  if (parentIsFlex) {
    add(0.3, "flex-grow", () => pick(["1", "2", "0.3"]));
    add(0.3, "flex-shrink", () => pick(["0", "3", "0.5"]));
    add(0.3, "flex-basis", () => pick(["0", "50px", "30%", "auto"]));
  }
  add(0.45, "width", size);
  add(0.45, "height", size);
  add(0.1, "min-width", limit);
  add(0.1, "max-width", limit);
  add(0.1, "min-height", limit);
  add(0.1, "max-height", limit);
  if (some(0.35)) out.push(`margin: ${side()} ${side()} ${side()} ${side()}`);
  if (some(0.3)) out.push(`padding: ${space()} ${space()} ${space()} ${space()}`);
  add(0.15, "border", () => pick(["2px solid red", "5.5px solid red"]));
  add(0.3, "box-sizing", () => "border-box");
  add(0.12, "overflow", () => "hidden");
  add(0.03, "transform", () => "translate(0px)");
  const position = next();
  const isAbsolute = position < (withFlex ? 0.25 : 0.4);
  if (isAbsolute) {
    out.push("position: absolute");
    for (const name of ["top", "right", "bottom", "left"]) add(0.65, name, inset);
  } else if (position < 0.35) {
    out.push("position: relative");
    for (const name of ["top", "right", "bottom", "left"]) add(0.3, name, inset);
  }
  add(isAbsolute ? 0.4 : parentIsFlex ? 0.25 : 0.05, "align-self", () => pick(align));
  add(0.1, "text-align", () => pick(["center", "right", "left"]));
  if (withWords) {
    // Each name once, as in the style object of a React element.
    const last = new Map();
    for (const one of [...out, ...words(parentIsFlex, flex, isAbsolute)]) {
      const name = one.slice(0, one.indexOf(":"));
      last.delete(name);
      last.set(name, one);
    }
    out.splice(0, out.length, ...last.values());
  }
  return [out.join("; "), flex, isAbsolute && some(0.4)];
}

let depthHere = deepest;
function element(depth, parentIsFlex) {
  // An absolute element is a block even if it would be inline. The place it starts from differs.
  const [css, flex, isInline] = style(parentIsFlex);
  if (some(0.08)) return `<img src="../title-card/public/river.png" style="${isInline ? "" : "display: block; "}${css.replace("display: flex; ", "")}" />`;
  let inner = "";
  if (depth < depthHere) for (let n = Math.floor(next() * 4); n > 0; n--) inner += element(depth + 1, flex);
  if (withTables && inner !== "" && !flex && some(0.6)) inner = box(table(), ownWidths && some(0.25) ? writing() : inner);
  const tag = isInline && some(0.5) ? "span" : "div";
  return `<${tag} style="${isInline && tag === "div" && !flex ? "display: inline; " : ""}${css}">${inner}</${tag}>`;
}

// Text in a table, right in it or in blocks of its own.
function writing() {
  const font = `font-family: Poppins; font-size: ${pick(["10px", "16px", "23.5px"])}`;
  const words = pick(["The river", "The river keeps its own time, and the ferry waits for nobody", "Unbreakableword", "A <span style=\"font-size: 20px\">larger</span> word"]);
  return some(0.4) ? `<span style="${font}">${words}</span>` : box(`${font}; ${css([0.3, "margin", () => list(side, 4)], [0.2, "padding", () => list(space, 4)], [0.2, "width", size])}`, words) + (some(0.4) ? box(`width: ${size()}; height: 9px`) : "");
}

function table() {
  if (ownWidths) {
    const width = () => pick([size(), size(), "min-content", "max-content", "fit-content"]);
    const own = [[0.35, "width", width], [0.25, "min-width", () => pick(["100%", limit()])], [0.2, "max-width", limit], [0.1, "min-height", limit], [0.07, "max-height", limit], [0.3, "margin", () => list(side, 4)], [0.2, "padding", () => list(space, 4)], [0.12, "border", () => "2px solid red"], [0.3, "box-sizing", () => "border-box"]];
    const place = some(0.15) ? ["position: absolute", css([0.5, "left", inset], [0.5, "right", inset], [0.5, pick(["top", "bottom"]), inset])] : [some(0.1) ? "position: relative" : ""];
    return ["display: table", css(...own), ...place].filter(Boolean).join("; ");
  }
  const own = [[0.12, "margin", side], [0.12, "padding", space], [0.1, "border", () => "2px solid red"], [0.08, "max-width", limit], [0.08, "min-height", limit], [0.05, "width", size], [0.05, "box-sizing", () => "border-box"], [0.05, "position", () => pick(["relative", "absolute"])]];
  return ["display: table", some(0.95) ? "min-width: 100%" : "min-width: 50%", css(...own), some(0.05) ? "height: 90px" : ""].filter(Boolean).join("; ");
}

// Rules that random layouts rarely meet, one per layout.
const box = (css, inner = "") => `<div style="${css}">${inner}</div>`;
const small = "width: 40px; height: 40px";
const blockRules = [
  // With border-box, a box is at least as large as its padding.
  box("position: absolute", box("box-sizing: border-box; width: 5px; padding: 0 20px")),
  // Auto margins of a box that is too long keep it at the left, but not at the top.
  box("position: absolute; left: 20px; right: 20px; top: 0; width: 900px; height: 10px; margin: 0 auto"),
  box("position: absolute; top: 20px; bottom: 20px; width: 10px; height: 500px; margin: auto 0"),
  // Insets that cross leave no space, and not a negative one.
  box("position: relative; width: 100px; height: 100px", box("position: absolute; left: 80px; right: 80px; top: 80px; bottom: 80px; margin: -20px")),
  // An aligned box that is too long is refused.
  box("position: relative; height: 200px", box("position: absolute; top: 10px; bottom: -5px; width: 9px; height: 198px; align-self: center")),
  box("position: relative; height: 200px", box("position: absolute; top: 10px; bottom: -5px; width: 9px; height: 300px; align-self: flex-end")),
  // Without insets it is aligned to its place in the flow, whatever its margins are.
  box("padding: 9px", box("height: 90px") + box("position: absolute; width: 9px; height: 31px; margin: 3px 0 8px; align-self: center")),
  box("padding: 9px", box("height: 90px") + box("position: absolute; width: 9px; height: 31px; margin: 3px 0 auto; align-self: flex-end")),
  // An image is stretched only if it says so.
  `<img src="../title-card/public/river.png" style="display: block; position: absolute; top: 10px; bottom: 10px; align-self: stretch" />`,
  // Every absolute element is a block.
  '<span style="position: absolute; width: 40px; height: 20px"></span>',
  // But one that would be inline is not aligned to its place, and that place is where a line starts.
  '<div style="height: 30px"></div><span style="position: absolute; width: 40px; height: 20px; align-self: flex-end"></span>',
  '<div style="height: 30px"></div><img src="../title-card/public/river.png" style="position: absolute; width: 40px; height: 20px; align-self: center" />',
  box("text-align: center; width: 200px", box("display: inline; position: absolute; width: 40px; height: 20px") + box("height: 9px")),
  box("text-align: right; width: 200px", '<span style="position: absolute; height: 20px"><div style="width: 90px"></div></span>' + box("position: absolute; width: 40px; height: 20px")),
  // An image with a limit in % can become narrow even if it has a width in px.
  box("position: relative; width: 40px; height: 100px", box("position: absolute; right: 0", '<img src="../title-card/public/river.png" style="display: block; width: 110px; height: 11px; max-width: 12%" />')),
  // The margin of the last child stays in a box with a height of its own.
  box("height: 40px", box("width: 40px; height: 40px; margin-bottom: 70px")) + box(small),
  // The space of a box without insets starts where it would be in the flow.
  box("padding-left: 500px", box("position: absolute", '<img src="../title-card/public/river.png" style="display: block; width: 50%" />')),
];
const flexRules = [
  box("display: flex; flex-direction: column", box("", box("height: 50%", box("width: 40px; height: 10px")))),
  box("display: flex; flex-direction: column", box("flex-basis: 80px", box("height: 50%", box("width: 40px; height: 10px")))),
  box("display: flex; flex-direction: column; height: 200px", box("flex-grow: 1", box("height: 50%", box("width: 40px; height: 10px")))),
  box("display: flex", box("flex: 0.5 1 300px; max-width: 100px; height: 9px") + box("flex: 0.3 1 50px; height: 9px")),
  box("display: flex; width: 200px", box("flex: 0 0.5 50px; min-width: 150px; height: 9px") + box("flex: 0 0.3 300px; height: 9px")),
  box("display: flex; align-items: baseline", box("width: 40px; height: 70px") + box("display: flex; flex-direction: column-reverse", box(small) + box("width: 40px; height: 25px"))),
  box("display: flex; align-items: baseline", box("width: 40px; height: 70px") + box("display: flex; flex-direction: column", box(small) + box("width: 40px; height: 25px"))),
  box("display: flex; flex-wrap: wrap-reverse; align-items: baseline; height: 200px", box("width: 40px; height: 70px", box(small)) + box("display: flex; padding-bottom: 9px", box(small)) + box(small)),
  box("position: absolute; display: flex", box("flex-basis: 50px; width: 120px; height: 9px; overflow: hidden") + box(small)),
  box("position: absolute; display: flex", box("flex: 1 1 50px; width: 120px; height: 9px; overflow: hidden") + box(small)),
  box("position: absolute; display: flex", box("flex: 1 0 150px; width: 120px; height: 9px; overflow: hidden") + box(small)),
  box("position: absolute; display: flex; flex-wrap: wrap", box("flex-basis: 50px; width: 120px; height: 9px; overflow: hidden")),
  box("width: 90px", box("position: absolute; left: 600px; display: flex; flex-wrap: wrap", box("flex-basis: 50px; width: 120px; height: 9px; overflow: hidden") + box(small))),
];
// `normal` stretches an absolute box between `top` and `bottom`, but not an image.
const wordRules = [];
for (const parent of ["", "display: flex", "display: flex; align-items: normal", "display: flex; align-items: stretch", "display: flex; align-items: center"]) {
  for (const own of ["", "auto", "normal", "stretch"]) {
    const css = `position: absolute; top: 0; bottom: 0; width: 100px${own && `; align-self: ${own}`}`;
    const image = (more) => `<img src="../title-card/public/river.png" style="display: block; ${css}${more}" />`;
    wordRules.push(box(`position: relative; height: 200px; ${parent}`, image("") + image("; max-height: 60px") + image("; bottom: auto") + box(css) + box("width: 9px; height: 9px")));
  }
}
wordRules.push(
  // The space is shared out as in Chromium: 120 and 80 px. The specification would give 100 and 100.
  box("display: flex; width: 200px", box("box-sizing: border-box; flex: 1 1 0px; padding: 0 20px; height: 9px") + box("box-sizing: border-box; flex: 1 1 0px; height: 9px")),
  // A column that wraps, with a width of its own, in a row.
  box("display: flex", box("display: flex; flex-direction: column; flex-wrap: wrap; width: 100px; height: 100px", box("width: 50%; height: 20px"))),
  box("display: flex", box("display: flex; flex-direction: column; flex-wrap: wrap; width: 100px; height: 100px", box("width: 50%; height: 60px") + box("width: 50%; height: 60px") + box("height: 10%"))),
  // Lengths that together are longer than the longest one are refused. These are not.
  box("display: flex", box("width: 9000000px; height: 9px; flex-shrink: 0").repeat(3)),
);
// What a table has besides `min-width: 100%`, around different contents and in different boxes. They come after the random ones.
const tableRules = [];
for (const parent of ["position: relative; width: 100px; height: 100px", "position: relative; width: 100px", "position: absolute"]) {
  const lengths = ["min-height: 20px", "min-height: 90px", "min-height: 50%", "min-height: 90px; padding: 9px", "min-height: 90px; padding: 9px; box-sizing: border-box", "padding: 5%", "padding: 5%; box-sizing: border-box", "padding-top: 10%", "margin: auto", "margin: 5%", "border: 2px solid red"];
  const widths = ["30px", "300px", "50%", "100%", "200%", "min-content", "max-content", "fit-content"].map((one) => `width: ${one}`);
  const places = ["", "top: 10px; bottom: 10px", "top: 10px; bottom: 10px; margin: auto 0", "top: 0; bottom: 0; padding: 9px", "left: 10px; right: 10px", "left: 0; right: 0; margin: 0 auto", "left: 0; right: 0; margin: auto", "inset: 0", "inset: 0; margin: auto", "inset: 0; width: 30px; margin: auto", "inset: 10px; min-height: 90px", "right: 0; bottom: 0", "bottom: 0; min-height: 50%"].map((one) => `position: absolute; ${one}`);
  for (const own of [...lengths, ...widths, ...places]) for (const inner of ["", box("width: 40px; height: 20px"), box("width: 40px; height: 20px") + box("height: 50%", box("height: 9px")), box("width: 50%; height: 200px; margin: 9px 0")]) {
    tableRules.push(box(parent, box(`display: table; min-width: 100%; ${own}`, inner) + box("width: 9px; height: 9px")));
  }
}
// What the random ones do not have: a table around a grid, in an item of a grid, and right in another table.
const widthRules = [];
for (const own of ["", "min-width: 100%", "min-width: 100%; padding: 7px", "width: 50%", "width: 30px", "max-width: 90px", "margin: 0 auto", "margin-left: 40.4px", "width: max-content", "width: min-content"]) {
  const item = "width: 40.3px; height: 9.7px";
  const grid = (columns) => box(`display: grid; grid-template-columns: ${columns}; gap: 4px`, box(item).repeat(3));
  const inners = [grid("auto auto"), grid("1fr 1fr"), grid("30px minmax(0, 1fr)"), grid("repeat(3, max-content)"), box("display: table", box(item)), box("display: table; width: 50%", box(item)), box("display: table; min-width: 100%", box("display: flex; flex-wrap: wrap", box(item).repeat(4)))];
  for (const inner of inners) widthRules.push(box("width: 210px; overflow: hidden", box(`display: table; ${own}`, inner)));
  widthRules.push(box("display: grid; grid-template-columns: 1fr 1fr", box("", box(`display: table; ${own}`, box(item).repeat(2))) + box("height: 9px")));
  widthRules.push(box("display: flex; width: 210px", box("", box(`display: table; ${own}`, box(item))) + box("flex: 1; height: 9px")));
  widthRules.push(box("display: flex; width: 90px", box("", box(`display: table; ${own}`, box("width: 120px; height: 9px"))) + box("flex: 1; height: 9px; min-width: 20px")));
  widthRules.push(box("position: absolute; left: 9px", box(`display: table; ${own}`, box(item)) + box("width: 55px; height: 9px")));
}
// An absolute one gets no more room than the area has, also if it starts to the left of it or reaches out on both sides.
for (const own of ["", "margin: 0 7px", "padding: 0 4px", "min-width: 50%", "width: fit-content", "display: block; width: fit-content"]) {
  const inner = box("display: flex; flex-wrap: wrap", box("width: 40.3px; height: 9.7px").repeat(6));
  for (const place of ["", "left: -20px; right: -30px", "left: 20px; right: -30px", "left: -20px", "right: -20px", "left: 30px; right: 90px"]) {
    widthRules.push(box("position: relative; width: 210px", box("margin: 0 -19px", box(`display: table; ${own}; position: absolute; ${place}`, inner))));
  }
}
const rules = { "table-widths": widthRules, images: [], words: wordRules, flex: flexRules }[process.argv[2]] ?? blockRules;

// A column with items that may have to shrink, and images in them that follow a height.
const high = () => pick(["20px", "60px", "100px", "300px", "1500px", "20%", "50%", "100%", "200%"]);
function css(...list) {
  return list.filter(([chance]) => some(chance)).map(([, name, value]) => `${name}: ${value()}`).join("; ");
}
function image() {
  const limits = [[0.3, "min-height", high], [0.4, "max-height", high]];
  return `<img src="../title-card/public/river.png" style="display: block; ${css([0.7, "height", high], ...limits, [0.15, "width", size], [0.1, "max-width", limit], [0.1, "padding", space])}" />`;
}
function inItem(depth) {
  let out = "";
  for (let n = 1 + Math.floor(next() * 2); n > 0; n--) {
    if (some(depth === 3 ? 1 : 0.5)) out += image();
    else {
      const flex = [[1, "display", () => "flex"], [0.5, "flex-direction", () => "column"], [0.3, "align-items", () => pick(align)]];
      out += box(css([0.7, "height", high], [0.1, "min-height", high], [0.1, "max-height", high], [0.1, "width", size], ...(some(0.25) ? flex : [])), inItem(depth + 1));
    }
  }
  return out + (some(0.5) ? box(`padding-top: ${pick(["50%", "10%"])}`) : "");
}
function column() {
  const place = () => pick(["flex-start", "flex-end", "center", "stretch"]);
  const items = [];
  for (let n = 1 + Math.floor(next() * 2); n > 0; n--) {
    const own = css([0.7, "height", high], [0.1, "min-height", high], [0.1, "max-height", high], [0.1, "flex-basis", () => pick(["0", "80px", "30%"])], [0.2, "flex-shrink", () => pick(["0", "3"])], [0.6, "align-self", place], [0.1, "width", size], [0.1, "overflow", () => "hidden"], [0.1, "padding", space]);
    items.push(some(0.1) ? image() : box(own, inItem(1)));
  }
  const own = css([0.7, "width", () => pick(["240px", "100px", "50%"])], [0.4, "height", () => pick(["50px", "200px", "50%"])], [0.4, "max-height", () => pick(["50px", "120px"])], [0.3, "align-items", place], [0.1, "flex-wrap", () => "wrap"], [0.2, "position", () => "absolute"]);
  return box(`display: flex; flex-direction: ${pick(["column", "column", "column-reverse"])}; ${own}`, items.join(""));
}

// What a component can return: one element, or a fragment with several.
const POPPINS = "font-family: Poppins";
const LANTERN = '<img src="lantern.png"';
const cells = [
  box("position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; display: flex; flex-direction: column", box("height: 40px")),
  box("position: absolute; width: 100px; height: 20px"), box("position: absolute; right: 10px; bottom: 5%; width: 100px; height: 20px") + box("height: 30px"),
  box("margin: 20px 0; height: 30px").repeat(2), box("height: 300px").repeat(2), box("height: 300px; overflow: hidden").repeat(3), box("height: 300px", box("height: 250px")).repeat(2),
  box("height: 30px") + box("height: 40px") + box("height: 50px"), box("") + box("height: 40px"), box("width: 200px; height: 40px"), box("width: 200px; height: 40px; margin: 0 auto"),
  box("margin: auto; width: 200px; height: 40px"), box("margin: auto", box("width: 80px; height: 40px")), box("margin: 0 auto", box("width: 80px; height: 40px")), box("margin-top: auto; height: 40px"),
  box("flex: 1"), box("flex: 1") + box("height: 60px"), box("flex: 1") + box("flex: 2"), box("flex: 1", box("height: 50%")), box("height: 100%"), box("height: 100%") + box("height: 60px"), box("height: 100%", box("height: 50%; width: 50%")), box("width: 100%; height: 100%; display: flex", box("flex: 1") + box("width: 90px")),
  box("align-self: center", box("width: 80px; height: 40px")), box("align-self: flex-end; width: 80px; height: 40px"), box("min-height: 100%"), box("max-width: 50%; height: 20px"), box("position: relative; top: 10px; height: 40px") + box("height: 40px"),
  `${LANTERN} />`, `${LANTERN} style="display: block" />`, `${LANTERN} style="width: 100%" />`, `${LANTERN} style="width: 300px" />`, `${LANTERN} style="height: 60px" />`, `${LANTERN} style="width: 100%; height: 100%" />`, `${LANTERN} style="width: 50px; height: 60px" />`, `${LANTERN} style="align-self: flex-start" />`,
  `${LANTERN} style="max-width: 100px" />`, `${LANTERN} style="margin: auto" />`, `${LANTERN} />${LANTERN} />`, `${LANTERN} style="position: absolute; top: 5px" />`,
  '<img src="../title-card/public/river.png" />', '<img src="../title-card/public/river.png" style="align-self: flex-start" />', '<img src="../title-card/public/river.png" style="height: 100%" />', '<img src="../title-card/public/river.png" style="flex-shrink: 0" />', box("", '<img src="../title-card/public/river.png" />'), box("height: 100%", '<img src="../title-card/public/river.png" style="display: block" />'),
  box(POPPINS, "The river keeps its own time"), box(`${POPPINS}; margin: 0 auto`, "The river"), box(`${POPPINS}; text-align: center`, "The river"), `<span style="${POPPINS}">The</span><span style="${POPPINS}">river</span>`, `<span style="${POPPINS}">The <span style="font-weight: 700">river</span> keeps</span>`,
  `<span style="${POPPINS}">The</span>${box("height: 20px")}<span style="${POPPINS}">river</span>`, box(`${POPPINS}; margin: auto; font-size: 40px`, "The river keeps its own time, and the ferry waits for nobody"), box(`${POPPINS}; height: 400px`, "The river") + box(`${POPPINS}; height: 100px`, "keeps"),
];
function outermost() {
  let out = "";
  for (let n = pick([1, 1, 2, 2, 3]); n > 0; n--) {
    out += some(0.3) ? `${LANTERN} style="${css([0.3, "display", () => "block"], [0.4, "width", size], [0.4, "height", size], [0.15, "max-width", limit], [0.15, "max-height", limit], [0.15, "min-width", limit], [0.2, "margin", () => list(side, 4)], [0.2, "align-self", () => pick(align)], [0.15, "flex", () => pick(["1", "none", "0 1 auto"])], [0.1, "padding", space], [0.1, "position", () => "absolute"], [0.1, "top", inset])}" />` : element(0, true);
  }
  return out;
}

// Sizes are whole numbers of 1/64 px, so that only the shares have to be rounded.
const units = (from, to) => `${Math.floor(from * 64 + next() * (to - from) * 64) / 64}px`;
function shares() {
  const [length, thick, side] = pick([["width", "height", "left"], ["height", "width", "top"]]);
  const grows = some(0.4);
  const isEven = some(0.4);
  const factor = () => (isEven ? 1 : pick(some(0.15) ? [0, 0.1, 0.2] : [1, 1, 2, 0.7, 3]));
  const kinds = pick([0, 0, 1, 2]);
  // Equal items often have a share that ends on half a unit.
  const same = some(0.25) && (grows ? units(3, 40) : units(50, 200));
  let items = "";
  for (let n = pick([2, 3, 3, 4, 5, 7]); n > 0; n--) {
    const own = [`${length}: ${same || (grows ? units(3, 40) : units(50, 200))}`, `${thick}: 5px`, `min-${length}: ${kinds === 1 && some(0.4) ? units(20, 60) : 0}`, `flex-grow: ${factor()}`, `flex-shrink: ${factor()}`];
    if (kinds === 1 && some(0.4)) own.push(`max-${length}: ${units(40, 120)}`);
    if (kinds === 2 && some(0.6)) own.push(`padding-${side}: ${units(0, 9)}`, `margin-${side}: ${units(-5, 9)}`);
    if (kinds === 2 && some(0.4)) own.push("border: 1px solid #000", "box-sizing: content-box");
    items += `<div style="${own.join("; ")}"></div>`;
  }
  return `<div style="display: flex; flex-direction: ${pick(length === "width" ? ["row", "row", "row-reverse"] : ["column", "column", "column-reverse"])}; ${length}: ${grows ? units(150, 340) : units(60, 300)}${some(0.3) ? `; gap: ${units(0, 9)}` : ""}">${items}</div>`;
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/image-fixed.html`).href);
const lines = [];
const last = withTables && !ownWidths ? tableRules : [];
if (inPage) rules.splice(0, rules.length, ...cells);
if (process.argv[2] === "shares") rules.length = 0;
if (inPage || ownWidths) await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const pages = again ? readFileSync(process.argv[3], "utf8").split("\n").filter((line) => line.startsWith("<")) : [];
for (let i = 0; i < (again ? pages.length : rules.length + count + last.length); i++) {
  depthHere = pick([1, deepest]);
  const html = pages[i] ?? (inPage ? rules[i] ?? outermost() : `<div style="position: relative; width: 640px; height: 360px">${rules[i] ?? last[i - rules.length - count] ?? (process.argv[2] === "images" ? column() : process.argv[2] === "shares" ? shares() : element(0, false) + element(0, false))}</div>`);
  const boxes = await page.evaluate(async ([html, inPage]) => {
    // The elements around a composition, recorded from the output of an installed copy, version 4.0.550.
    document.body.innerHTML = inPage ? '<div><div style="width: 640px; height: 360px; display: flex"><div id="page" style="position: absolute; inset: 0px; width: 100%; height: 100%; display: flex; flex-direction: column"></div></div></div>' : "";
    const host = inPage ? document.getElementById("page") : document.body;
    host.innerHTML = html;
    await Promise.all([...document.images].map((image) => image.decode()));
    return [...host.querySelectorAll("*")].map((e) => {
      if (e.getClientRects().length === 0) return "-";
      const b = e.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(",");
    }).join(" ");
  }, [html, inPage]);
  lines.push(html, boxes);
}
await browser.close();
console.log(lines.join("\n"));

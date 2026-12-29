// Records where Chromium puts the boxes of random layouts, for page_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_boxes.mjs block > pkg/scene/testdata/blocks.txt
//   node pkg/scene/testdata/record_boxes.mjs flex > pkg/scene/testdata/flex.txt
//   node pkg/scene/testdata/record_boxes.mjs images 1 5000 > new.txt
//   node pkg/scene/testdata/record_boxes.mjs again pkg/scene/testdata/reduced.txt > new.txt
//
// "images" has only columns with images that follow a height. The last one records the layouts of a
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
const withFlex = process.argv[2] === "flex";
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
  return [out.join("; "), flex, isAbsolute && some(0.4)];
}

let depthHere = deepest;
function element(depth, parentIsFlex) {
  // An absolute element is a block even if it would be inline. The place it starts from differs.
  const [css, flex, isInline] = style(parentIsFlex);
  if (some(0.08)) return `<img src="../title-card/public/river.png" style="${isInline ? "" : "display: block; "}${css.replace("display: flex; ", "")}" />`;
  let inner = "";
  if (depth < depthHere) for (let n = Math.floor(next() * 4); n > 0; n--) inner += element(depth + 1, flex);
  const tag = isInline && some(0.5) ? "span" : "div";
  return `<${tag} style="${isInline && tag === "div" && !flex ? "display: inline; " : ""}${css}">${inner}</${tag}>`;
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
const rules = process.argv[2] === "images" ? [] : withFlex ? flexRules : blockRules;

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

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/image-fixed.html`).href);
const lines = [];
const pages = again ? readFileSync(process.argv[3], "utf8").split("\n").filter((line) => line.startsWith("<")) : [];
for (let i = 0; i < (again ? pages.length : rules.length + count); i++) {
  depthHere = pick([1, deepest]);
  const html = pages[i] ?? `<div style="position: relative; width: 640px; height: 360px">${rules[i] ?? (process.argv[2] === "images" ? column() : element(0, false) + element(0, false))}</div>`;
  const boxes = await page.evaluate(async (html) => {
    document.body.innerHTML = html;
    await Promise.all([...document.images].map((image) => image.decode()));
    return [...document.body.querySelectorAll("*")].map((e) => {
      if (e.getClientRects().length === 0) return "-";
      const b = e.getBoundingClientRect();
      return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(",");
    }).join(" ");
  }, html);
  lines.push(html, boxes);
}
await browser.close();
console.log(lines.join("\n"));

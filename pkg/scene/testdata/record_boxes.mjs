// Records where Chromium puts the boxes of random layouts, for page_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_boxes.mjs block > pkg/scene/testdata/blocks.txt
//   node pkg/scene/testdata/record_boxes.mjs flex > pkg/scene/testdata/flex.txt
//   node pkg/scene/testdata/record_boxes.mjs words > pkg/scene/testdata/words.txt
//   node pkg/scene/testdata/record_boxes.mjs sums 1 > pkg/scene/testdata/sums.txt
//   node pkg/scene/testdata/record_boxes.mjs places 1 0 > pkg/scene/testdata/places.txt
//   node pkg/scene/testdata/record_boxes.mjs page > pkg/scene/testdata/page.txt
//   node pkg/scene/testdata/record_boxes.mjs buttons 1 200 > pkg/scene/testdata/buttons.txt
//   node pkg/scene/testdata/record_boxes.mjs fields 2612 600 > pkg/scene/testdata/fields.txt
//   node pkg/scene/testdata/record_boxes.mjs ratios 1 400 > pkg/scene/testdata/ratios.txt
//   node pkg/scene/testdata/record_boxes.mjs containers 1 300 > pkg/scene/testdata/containers.txt
//   node pkg/scene/testdata/record_boxes.mjs shares 1 400 3 > pkg/scene/testdata/shares.txt
//   node pkg/scene/testdata/record_boxes.mjs images 1 5000 > new.txt
//   node pkg/scene/testdata/record_boxes.mjs again pkg/scene/testdata/reduced.txt > new.txt
//
// "words" is "flex" with every other word and spelling that docs/css.md lists and that can move a box.
// "sums" is "words" with many lengths written as `calc()`, `min()`, `max()` or `clamp()`, and before them
// lengths that end on a whole 1/64 px, where the last bit decides.
// "places" has no random layouts, but one for each way in which `justify-items` or `justify-self` could move a box.
// "page" has what can be outermost in a composition, in elements like those of the page of a video: a column of
// the size of the frame. The others are in a block.
// "buttons" is "words" where many elements are a <button>, without the browser's own look of it.
// "fields" is "words" where many elements are an <input> for text, with a border and a font of their own.
// "ratios" is "flex" where many elements have an `aspect-ratio`.
// "containers" is "flex" where many elements have a `container-type`, and some a ratio.
// "shares" is "containers" with many lengths in `cqw`, `cqh` and the like.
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
const inPage = process.argv[2] === "page";
const withSums = process.argv[2] === "sums";
const withButtons = process.argv[2] === "buttons";
const withFields = process.argv[2] === "fields";
const withWords = process.argv[2] === "words" || withSums || withButtons || withFields;
const withRatios = process.argv[2] === "ratios";
const withShares = process.argv[2] === "shares";
const withContainers = process.argv[2] === "containers" || withShares;
const withFlex = process.argv[2] === "flex" || withRatios || withContainers || withWords || inPage;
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

// What the reset sheets of most projects say about a button.
const PLAIN_BUTTON = ["background-color: transparent", "border: 0 solid", "padding: 0"];

function style(parentIsFlex, isButton = false) {
  const out = isButton ? [...PLAIN_BUTTON] : [];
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
    if (isButton && !out.includes("display: none")) out.push(parentIsFlex && some(0.5) ? `display: ${pick(["inline-block", "inline"])}` : "display: block");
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
  if (withRatios) add(0.45, "aspect-ratio", () => pick(["1", "1 / 1", "16/9", "2 / 3", "0.4", "3 / 1", "auto"]));
  if (withContainers) {
    add(0.45, "container-type", () => pick(["inline-size", "inline-size", "size", "normal"]));
    add(0.1, "aspect-ratio", () => pick(["1", "16/9", "0.4"]));
  }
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
  return [(withSums ? out.map(summed) : withShares ? out.map(shared) : out).join("; "), flex, isAbsolute && some(0.4)];
}

// The same declaration with some of its lengths as a sum.
function summed(declaration) {
  const [name, value] = declaration.split(": ");
  if (!/^(width|height|m..-|margin|padding|gap|row-gap|column-gap|inset|top|right|bottom|left|border$|border-.*width|flex)/.test(name)) return declaration;
  const canShare = !name.startsWith("border");
  const other = () => pick(["7px", "0.3em", "12.4px", "-6.6px", ...(canShare ? ["8%", "-5%", "33.3%"] : [])]);
  const fixed = () => pick(["9px", "31.7px", "1.5em", "80px"]);
  return `${name}: ${value.replace(/(?<![\w.-])-?[\d.]+(px|%|em|rem)(?![\w(])/g, (one) =>
    some(0.4) ? one : pick([
      () => `calc(${one} + ${other()})`,
      () => `calc(${one} - ${other()})`,
      () => `calc((${one} + ${other()}) * ${pick(["0.5", "1.5", "0.33"])})`,
      () => `calc(${one} / 3)`,
      () => `min(${one}, ${fixed()})`,
      () => `max(${one}, ${fixed()})`,
      () => `clamp(${fixed()}, ${one}, ${fixed()})`,
      () => `calc(${other().replace("%", "px")} - min(${one}, ${fixed()}))`,
    ])())}`;
}

// The same declaration with some of its lengths as shares of a container.
function shared(declaration) {
  const [name, value] = declaration.split(": ");
  if (!/^(width|height|m..-|margin|padding|gap|top|right|bottom|left|border$|flex-basis)/.test(name)) return declaration;
  return `${name}: ${value.replace(/(?<![\w.-])-?[\d.]+(px|%)/g, (one) => (some(0.6) ? one : `${one.startsWith("-") ? "-" : ""}${pick(["5", "20", "33.3", "50", "50", "100"])}${pick(["cqw", "cqh", "cqi", "cqb", "cqmin", "cqmax"])}`))}`;
}

let depthHere = deepest;
function element(depth, parentIsFlex, inButton = false) {
  // An absolute element is a block even if it would be inline. The place it starts from differs.
  // A button cannot be in another one: the browser would close the first.
  const isButton = withButtons && !inButton && some(0.5);
  const [css, flex, isInline] = style(parentIsFlex, isButton);
  if (withFields && some(depth === 0 ? 0.1 : 0.6)) return field(css, parentIsFlex);
  if (!isButton && some(0.08)) return `<img src="../title-card/public/river.png" style="${isInline ? "" : "display: block; "}${css.replace("display: flex; ", "")}" />`;
  let inner = "";
  if (depth < depthHere) for (let n = Math.floor(next() * 4); n > 0; n--) inner += element(depth + 1, flex, inButton || isButton);
  if (isButton) return `<button style="${css}">${inner}</button>`;
  const tag = isInline && some(0.5) ? "span" : "div";
  return `<${tag} style="${isInline && tag === "div" && !flex ? "display: inline; " : ""}${css}">${inner}</${tag}>`;
}

// An <input> in a block is always a block here, because one in a line of text is not supported. Chosen like
// everything else, so that the other kinds of layouts stay the same.
const fieldLooks = ["border: 0 solid; padding: 0", "border: 1px solid red; padding: 4px 12px", "border: none", "border: 2px solid red; border-radius: 4px"];
function field(css, parentIsFlex) {
  const text = pick(["", 'value="Ada"', 'value="The river keeps its own time, and the ferry waits for nobody"', 'placeholder="Type here"', 'placeholder=""']);
  const kind = pick(["", 'type="text" ', 'type="email" ', 'type="password" ', 'type="tel" ']);
  const columns = pick(["", "", "", 'size="4" ', 'size="33" ', 'size="1" ']);
  const own = [pick(fieldLooks), `font-family: ${pick(["Poppins", "'PT Serif'"])}`];
  // Under 9 px and for sizes in %, the width is not known.
  const rest = css.split("; ").filter((one) => one && !one.startsWith("font-size"));
  if (some(0.7)) rest.push(`font-size: ${pick(["14px", "20px", "33.5px", "13.25px", "9px"])}`);
  if (some(0.4)) rest.push(`line-height: ${pick(["20px", "1", "1.5", "40px", "normal", "10px"])}`);
  if (some(0.1)) rest.push("font-weight: 700");
  if (!parentIsFlex && !rest.some((one) => one === "display: none" || one === "display: flex")) rest.unshift("display: block");
  // Each name once, as in the style object of a React element. `align-content` is an error in all boxes that are not flex boxes.
  const last = new Map();
  for (const one of [...own.join("; ").split("; "), ...rest]) {
    const name = one.slice(0, one.indexOf(":"));
    last.delete(name);
    if (name !== "align-content") last.set(name, one);
  }
  return `<input ${kind}${columns}${text} style="${[...last.values()].join("; ")}" />`;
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
// Shares of a box that are a whole number of 1/64 px if nothing is rounded on the way.
const exact = (hasPx, css) => {
  for (;;) {
    const box = pick([64, 100, 333, 640, 777, 1000, 1920, 57]) * 64 + pick([0, 0, 0, 1, 7, 20, 32, 33]);
    const share = 1 + Math.floor(next() * 15000);
    const more = hasPx ? Math.floor(next() * 80000) - 20000 : 0;
    const whole = BigInt(box) * BigInt(share) + BigInt(more) * 6400n;
    if (whole > 0n && whole % 10000n === 0n) return `<div style="width: ${box / 64}px"><div style="height: 1px; ${css(`${share / 100}%`, `${more / 100}px`)}"></div></div>`;
  }
};
const sumRules = [];
if (withSums) {
  for (const [hasPx, css] of [
    [false, (share) => `width: ${share}`],
    [false, (share) => `width: calc(${share})`],
    [false, (share) => `margin-left: -${share}`],
    [false, (share) => `width: calc(${share} + 0px)`],
    [false, (share) => `width: min(${share}, 9000px)`],
    [true, (share, px) => `width: calc(${share} + ${px})`],
    [true, (share, px) => `margin-left: calc(${share} + ${px})`],
    [true, (share, px) => `width: calc(max(${share}, 1px) + ${px})`],
  ]) for (let i = 0; i < 2; i++) sumRules.push(Array.from({ length: 40 }, () => exact(hasPx, css)).join(""));
}
// A share of something that is not known, where 0% is at times a length.
const inside = '<div style="width: 50px; height: 50px"></div>';
for (const value of ["clamp(24px, 0%, 24px)", "clamp(24px, 5%, 24px)", "max(24px, 0%)", "max(24px, 1%)", "min(24px, 0%)", "max(24px, 0% + 5px)", "max(24px, 0% + 25px)", "max(24px, 5% - 5%)", "calc(max(24px, 0%) * 2)", "max(min(5px, 0%), 24px)", "calc(0%)", "calc(5% - 5% + 10px)", "calc(0% + 10px)", "max(0%, 5%)", "max(0%)", "max(24px, 0%, 30px)", "calc(24px - max(3px, 0%))", "clamp(0%, 24px, 50px)", "clamp(3px, 24px, 0%)", "clamp(10%, 4px, 50px)", "calc(20px + 5%)"]) {
  const column = box("position: absolute; left: 300px; display: flex; flex-direction: column", box(`display: flex; flex-direction: column; flex: 2 1 0; row-gap: ${value}`, box(`flex: 0 1 ${value}; width: 100px`) + box("height: 9px")));
  const rows = box(`position: absolute; left: 450px; display: flex; flex-wrap: wrap; width: 100px; row-gap: ${value}`, box("width: 60px; height: 9px").repeat(2));
  sumRules.push(box("position: absolute", box(`width: ${value}`, inside)) + ["height", "max-height", "min-height"].map((name) => box("", box(`${name}: ${value}; width: 100px`, inside))).join("") + column + rows);
}
const placeRules = [];
for (const parent of ["", "display: flex; ", "display: flex; flex-direction: column; "]) {
  for (const own of ["", "width: 40px; ", "width: 40px; margin: auto; ", "display: flex; ", "position: relative; ", ...["", "left: 10px; ", "right: 10px; ", "left: 10px; right: 10px; ", "left: 10px; right: 10px; width: 40px; "].map((v) => `position: absolute; ${v}`)]) {
    for (const [items, self] of [["normal", "auto"], ["center", "auto"], ["baseline", "auto"], ["stretch", "stretch"], ["normal", "center"], ["normal", "baseline"], ["normal", "flex-start"]]) {
      placeRules.push(box(`position: relative; width: 200px; height: 50px; ${parent}justify-items: ${items}`, box(`${own}height: 9px; justify-self: ${self}`, box("width: 15px; height: 5px"))));
    }
  }
}
const button = (css, inner = "") => `<button style="${[...PLAIN_BUTTON, css].join("; ")}">${inner}</button>`;
const [bar, dot] = [box("width: 40px; height: 10px"), box("position: absolute; width: 5px; height: 5px")];
const buttonRules = [["display: block", ""], ["display: flex", ""], ["display: inline-block", "display: flex; align-items: flex-start"], ["display: block", "display: flex; flex-direction: column"], ["display: inline-flex", "display: flex; height: 90px; align-items: baseline"]].flatMap(([own, parent]) =>
  [
    ["", bar], ["height: 60px", dot + bar], ["height: 60px", bar + dot], ["height: 61px", box("width: 40px; height: 10.03px")], ["height: 20px", box("width: 40px; height: 30px")], ["min-height: 60px", bar], ["height: 100px; max-height: 60px", bar],
    ["height: 60px", box("width: 40px; height: 50%")], ["height: 60px", box("width: 40px; height: 10px; margin: 7px 0 3px")], ["height: 60px", box("width: 50%; height: 10px") + bar], ["margin: 7px auto", bar], ["margin-left: auto; padding: 3px", bar],
    ["max-width: 30px", bar], ["min-width: 70px", bar], ["width: 100%; height: 50%", bar], ["position: relative; height: 40px", bar + box("position: absolute; inset: 0")], ["height: 60px", ""],
  ].map(([css, inner]) => box(`width: 300px; position: relative; ${parent}`, box("width: 9px; height: 9px") + button(`${own}; ${css}`, inner)))).concat(
  ["left: 10px; right: 30px; height: 40px", "left: 10px; top: 5px; bottom: 15px", "inset: 0", "inset: 0; margin: auto", "left: 0; right: 0; display: flex", "right: 9px"].map((css) => box("width: 300px; height: 200px; position: relative", button(`position: absolute; ${css}`, bar))),
  '<div style="width: 90px">' + button("display: block", '<img src="../title-card/public/river.png" style="display: block; width: 50%" />') + "</div>",
);
const input = (css, more = "") => `<input ${more} style="border: 1px solid red; padding: 4px 12px; font-family: Poppins; font-size: 14px; ${css}" />`;
const fieldRules = [["display: block", ""], ["display: inline-block", "display: flex"], ["display: inline-block", "display: flex; align-items: flex-start"], ["display: block", "display: flex; flex-direction: column"], ["display: flex", "display: flex; height: 90px; align-items: baseline"], ["display: flex", "width: 90px; display: flex"], ["display: block", "width: 90px"]].flatMap(([own, parent]) =>
  [
    "", "height: 36px", "height: 7px", "height: 60%", "min-height: 60px", "height: 100px; max-height: 50px", "line-height: 20px", "line-height: 40px", "line-height: 40px; height: 60px", "line-height: 40px; height: 30px", "line-height: 40px; height: 60px; max-height: 20px", "line-height: 1", "line-height: 15px", "line-height: 1.5", "line-height: 2; min-height: 90px",
    "line-height: 40px; height: 50%", "width: 100%", "width: 50%", "max-width: 50%", "width: 100%; min-width: 0", "max-width: 30px", "min-width: 70%", "margin: 7px auto", "flex: 1", "flex: 1; min-width: 0", "flex: none", "width: 60px", "box-sizing: border-box", "box-sizing: border-box; width: 100%; height: 36px", "aspect-ratio: 2; width: 100px", "aspect-ratio: 2; height: 40px", "font-size: 13.3333px", "overflow: visible", "align-self: baseline; line-height: 40px; height: 10px",
  ].map((css) => box(`width: 300px; position: relative; ${parent}`, box("width: 9px; height: 9px") + input(`${own}; ${css}`, css.length % 2 ? 'value="Ada"' : "")))).concat(
  ["left: 10px; right: 30px; height: 40px", "left: 10px; top: 5px; bottom: 15px", "inset: 0", "inset: 0; margin: auto", "left: 0; right: 0; display: flex", "right: 9px", "right: 290px", "left: 0; width: 50%"].map((css) => box("width: 300px; height: 200px; position: relative", input(`position: absolute; ${css}`))),
  // What is around an <input> and as wide as its contents.
  ["", "width: 100%", "width: 50%", "max-width: 50%", "width: 100%; min-width: 40px", "flex: 1", "min-width: 0", "width: 60px"].flatMap((css) => ["position: absolute", "position: absolute; display: flex", "position: absolute; display: flex; flex-wrap: wrap", "position: absolute; display: flex; flex-direction: column", "position: absolute; left: 500px; display: flex", "position: absolute; left: 500px"].map((outer) => box(outer, input(`display: block; ${css}`) + box("width: 30px; height: 5px")))),
);
// A box of each type in many places.
const containerRules = [];
const card = box("width: 80px; height: 20px");
for (const type of ["normal", "inline-size", "size"]) {
  const c = `container-type: ${type}`;
  const two = (outer, css, inner = card) => containerRules.push(box(outer, box(`${c}${css && `; ${css}`}`, inner) + card));
  two("width: 300px", ""); two("position: absolute", ""); two("position: absolute", "padding: 7px"); two("position: absolute", "width: 120px"); two("position: absolute", "min-width: 30px"); two("position: absolute", "display: flex");
  two("position: relative; width: 300px; height: 90px", "position: absolute"); two("position: relative; width: 300px; height: 90px", "position: absolute; inset: 9px");
  two("display: flex; width: 300px", ""); two("display: flex; width: 300px", "flex: 1"); two("display: flex; width: 100px", "width: 90px"); two("display: flex; width: 300px", "align-self: flex-start");
  for (const more of ["", "; height: 200px", "; align-items: center", "; min-height: 200px"]) for (const own of ["", "flex: 1", "min-height: 0", "min-height: 30px", "height: 50%"]) two(`display: flex; flex-direction: column; width: 300px${more}`, own);
  // Margins of the children, and shares of a height that nothing gives.
  two("width: 300px", "", box("margin: 20px 0; width: 80px; height: 20px")); two("width: 300px; padding-top: 1px", "margin: 9px 0", box("margin: 20px 0 30px; height: 20px")); two("width: 300px", "", box("height: 50%", card)); two("width: 300px", "height: 50px", box("height: 50%", card));
  two("width: 300px", "min-height: 40px", box("height: 50%", card)); two("width: 300px", "max-height: 9px"); two("width: 300px", "display: flex; flex-direction: column; justify-content: center"); two("width: 300px", "display: flex; align-items: center"); two("width: 300px", "display: flex; flex-wrap: wrap; align-content: flex-end; min-height: 60px");
  // Absolute boxes in it, which look for another box to refer to.
  for (const place of ["top: 5px; left: 5px", "inset: 0", "width: 50%; height: 50%", ""]) two("position: relative; width: 300px; padding: 30px", "", box(`position: absolute; ${place}`, card)); two("position: relative; width: 300px; padding: 30px", "position: relative", box("position: absolute; inset: 0"));
  two("width: 300px", "aspect-ratio: 3"); two("width: 300px", "aspect-ratio: 30"); two("display: flex; align-items: baseline; width: 300px; height: 90px", "width: 90px; padding-top: 9px"); two("display: flex; align-items: baseline; width: 300px; height: 90px", "width: 90px; height: 40px");
}
const shareRules = containerRules.map((rule) => rule.replaceAll(card, box("width: 50cqw; height: 50cqh")));
// The width of an item with a ratio, when its height comes from `height`, `flex-basis` or a limit, and the contents ask for more.
for (const height of ["height: 50px", "flex-basis: 50px", "height: 30px; flex-basis: 50px", "flex: 1 1 10px; max-height: 50px", "height: 30px; flex-grow: 1", "min-height: 50px"]) {
  for (const display of ["flex", "block"]) {
    for (const inner of ["border: 2px solid; aspect-ratio: 0.4", "border: 2px solid; aspect-ratio: 0.4; height: 100%", "width: 22px; flex-shrink: 0"]) {
      shareRules.push(box("display: flex; flex-direction: column; align-items: flex-start; width: 200px; height: 120px", box(`display: ${display}; aspect-ratio: 0.4; ${height}`, box(inner))));
    }
  }
}
// An item with a ratio in an item with a ratio that its contents make higher, in a row or column that can stretch it again.
for (const outer of ["display: flex", "display: flex; height: 120px", "display: flex; height: 200px", "display: flex; min-height: 150px", "display: flex; flex-wrap: wrap; height: 120px", "display: flex; flex-direction: column", "display: block"]) {
  for (const beside of ["", box("width: 10px; height: 120px"), box("width: 10px; height: 240px")]) {
    for (const inner of ["width: 80px; aspect-ratio: 2/3", "aspect-ratio: 2/3", "width: 80px"]) {
      shareRules.push(box(outer, box("display: flex; width: 40px; aspect-ratio: 3; flex-shrink: 0", box(inner) + box("width: 200px; height: 120px")) + beside));
    }
  }
}
const rules = { images: [], containers: containerRules, shares: shareRules, buttons: buttonRules, fields: fieldRules, places: placeRules, sums: sumRules, words: wordRules, flex: flexRules }[process.argv[2]] ?? blockRules;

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

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/image-fixed.html`).href);
const lines = [];
if (inPage) rules.splice(0, rules.length, ...cells);
if (inPage || withFields) await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const pages = again ? readFileSync(process.argv[3], "utf8").split("\n").filter((line) => line.startsWith("<")) : [];
for (let i = 0; i < (again ? pages.length : rules.length + count); i++) {
  depthHere = pick([1, deepest]);
  const html = pages[i] ?? (inPage ? rules[i] ?? outermost() : `<div style="position: relative; width: 640px; height: 360px">${rules[i] ?? (process.argv[2] === "images" ? column() : element(0, false) + element(0, false))}</div>`);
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

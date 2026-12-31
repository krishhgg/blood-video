// Records what Chromium makes of CSS values, for css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_css.mjs > pkg/scene/testdata/css.tsv
//
// Each line has a property, a value, 1 if Chromium takes the value or 0 if not, and for colours
// the computed value. The values are put together from pieces, with a fixed seed.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(new URL("../../../tools/reference/package.json", import.meta.url));
const { chromium } = require("playwright");

let state = 20261229;
const random = () => {
  state = Math.imul(state ^ (state >>> 15), state | 1);
  state ^= state + Math.imul(state ^ (state >>> 7), state | 61);
  state = (state + 0x6d2b79f5) | 0;
  return ((state ^ (state >>> 14)) >>> 0) / 2 ** 32;
};
const below = (n) => Math.floor(random() * n);
const pick = (list) => list[below(list.length)];
const some = (least, most, make, separator) => Array.from({ length: least + below(most - least + 1) }, make).join(separator);

const number = () => pick(["0", "1", "2", "-1", ".5", "1.25", "+3", "-0.75", "12", "100", "7e1", "250", "0.0"]);
const length = () => pick([`${number()}px`, `${number()}px`, `${number()}%`, `${number()}em`, `${number()}rem`, "0", number(), "auto", "none", "normal", `${number()}deg`]);
const angle = () => pick([`${number()}deg`, `${number()}turn`, `${number()}rad`, `${number()}grad`, "0", number()]);
const names = ["red", "Tomato", "rebeccapurple", "transparent", "currentcolor", "grayish", "tan", "darkslategrey"];
const percent = () => `${pick([0, 10, 33.3, 50, 87.5, 100, 120, -5])}%`;
const channel = () => pick([0, 1, 12.5, 77, 127.49, 128, 254.5, 255, 300, -4]);
const alpha = () => pick(["0", "0.25", ".5", "55%", "1", "1.5"]);
const hue = () => pick([0, 17, 90, 200.5, 359, 400, -40, "0.3turn", "2rad", "120deg"]);
const separated = (parts, a) => {
  const comma = below(2) === 0;
  const last = below(2) === 0 ? "" : `${comma ? ", " : " / "}${a}`;
  return parts.join(comma ? ", " : " ") + last;
};
const color = () =>
  pick([
    () => pick(names),
    () => `#${some(3, 8, () => pick([..."0123456789abcdefAF"]), "")}`,
    () => `${pick(["rgb", "rgba", "RGB"])}(${separated([channel(), channel(), channel()], alpha())})`,
    () => `rgb(${separated([percent(), percent(), pick([percent(), channel()])], alpha())})`,
    () => `${pick(["hsl", "hsla"])}(${separated([hue(), percent(), percent()], alpha())})`,
    () => `hsl(${separated([hue(), channel(), percent()], alpha())})`,
  ])();
const word = (...words) => () => pick([...words, "nonsense", words[0].toUpperCase()]);
const lineStyle = word("solid", "none", "hidden");
const width = () => pick([`${number()}px`, "thin", "medium", "thick", "0", "2%"]);
const shuffled = (parts) => parts.map((p) => [random(), p]).sort((a, b) => a[0] - b[0]).map(([, p]) => p);
const place = () => pick(["left", "right", "top", "bottom", "center", length()]);
const stop = () => some(1, 1, () => `${color()} ${pick(["", "", percent(), length(), `${percent()} ${percent()}`])}`, "");

const kinds = {
  color,
  "background-color": color,
  background: () => pick([color(), "none", kinds["background-image"]()]),
  "background-image": () =>
    `linear-gradient(${pick(["", "", `${angle()}, `, `to ${some(1, 2, () => pick(["left", "right", "top", "bottom"]), " ")}, `])}${some(1, 4, stop, ", ")})`,
  "font-size": length,
  "font-family": () => some(1, 3, () => pick(["Poppins", "'PT Serif'", '"A b"', "sans-serif", "PT Serif", "7up"]), ", "),
  "font-weight": () => pick(["normal", "bold", "400", "0", "1", "1000", "1001", number()]),
  "font-kerning": word("auto", "normal", "none"),
  "line-height": length,
  "letter-spacing": length,
  "text-align": word("left", "right", "center", "start", "end"),
  "white-space": word("normal", "nowrap"),
  display: word("none", "block", "inline", "flex"),
  position: word("static", "relative", "absolute"),
  "z-index": () => pick(["auto", number(), "2147483647"]),
  "box-sizing": word("content-box", "border-box"),
  "flex-direction": word("row", "row-reverse", "column", "column-reverse"),
  "flex-wrap": word("nowrap", "wrap", "wrap-reverse"),
  "justify-content": word("normal", "flex-start", "flex-end", "center", "stretch", "space-between", "space-around", "space-evenly", "baseline"),
  "align-content": word("normal", "flex-start", "flex-end", "center", "stretch", "space-between", "space-around", "space-evenly"),
  "align-items": word("normal", "stretch", "flex-start", "flex-end", "center", "baseline", "auto"),
  "align-self": word("auto", "normal", "stretch", "flex-start", "flex-end", "center", "baseline"),
  "flex-grow": number,
  "flex-shrink": number,
  "flex-basis": length,
  flex: () => pick(["none", "auto", some(1, 4, () => pick([number(), number(), length()]), " ")]),
  overflow: word("visible", "hidden"),
  opacity: () => pick([number(), percent()]),
  "box-shadow": () => some(1, 3, () => shuffled([some(1, 5, length, " "), ...(below(2) ? [color()] : [])]).join(" "), ", "),
  transform: () =>
    some(1, 3, () => {
      const name = pick(["translate", "translateX", "translateY", "scale", "scaleX", "scaleY", "rotate", "rotateZ", "skew", "skewX", "skewY", "matrix"]);
      const make = /^translate/.test(name) ? length : /^(rotate|skew)/.test(name) ? angle : () => pick([number(), percent()]);
      return `${name}(${name === "matrix" ? some(6, 6, number, ", ") : some(1, 2, make, ", ")})`;
    }, " "),
  "transform-origin": () => some(1, 2, place, " "),
};
for (const name of ["width", "height", "min-width", "min-height", "max-width", "max-height", "margin-top", "padding-left", "top", "left", "row-gap", "column-gap"]) kinds[name] = length;
for (const name of ["margin", "padding", "inset"]) kinds[name] = () => some(1, 5, length, " ");
kinds.gap = () => some(1, 3, length, " ");
kinds["border-radius"] = () => some(1, 4, length, " ") + pick(["", "", ` / ${some(1, 4, length, " ")}`]);
kinds["border-top-left-radius"] = () => some(1, 3, length, " ");
for (const name of ["border", "border-top", "border-left"]) kinds[name] = () => shuffled([width(), lineStyle(), color(), width()].slice(below(3))).join(" ");
kinds["border-width"] = () => some(1, 4, width, " ");
kinds["border-style"] = () => some(1, 4, lineStyle, " ");
kinds["border-color"] = () => some(1, 4, color, " ");
kinds["border-right-width"] = width;
kinds["border-right-style"] = lineStyle;
kinds["border-right-color"] = color;

const cases = new Map();
for (const [name, make] of Object.entries(kinds)) {
  const count = name === "color" ? 300 : 40;
  for (let i = 0; i < count; i++) {
    const value = make().replace(/ +/g, " ").trim();
    cases.set(`${name}\t${value}`, [name, value]);
  }
}
// Numbers need no space between them where a sign or a second dot starts the next one.
const joined = (least, most) => some(least, most, () => pick([".5", ".25", "1", "1.5", "-.5", "+.5", "-2", "1e-1", ".5e-1", "0.5"]), "");
for (let i = 0; i < 60; i++) {
  for (const [name, value] of [["color", `${pick(["rgb", "hsl"])}(${joined(1, 4)})`], ["flex", joined(1, 3)]]) cases.set(`${name}\t${value}`, [name, value]);
}
// Some words are no name of a font, alone or as the first of several.
const special = ["serif", "sans-serif", "monospace", "cursive", "fantasy", "system-ui", "math", "-webkit-body", "ui-serif", "emoji", "generic", "none", "auto", "normal", "default", "inherit", "initial", "unset", "revert", "revert-layer", "revert-rule"];
for (const word of special) {
  for (const value of [word, word.toUpperCase(), `${word} Foo`, `Foo ${word}`, `${word}, Arial`, `Arial, ${word}`, `Arial, ${word} Foo`, `"${word}"`, `"${word}" Foo`]) cases.set(`font-family\t${value}`, ["font-family", value]);
}
for (const [name, value] of [["line-height", "-1"], ["box-shadow", "0 0 -1px red"], ...["baseline", "middle", "super", "sub", "text-top", "text-bottom", "top", "bottom", "MIDDLE", "3.5px", "-1em", "25%", "0", "7", "auto", "center", "normal", "top left"].map((v) => ["vertical-align", v])]) cases.set(`${name}\t${value}`, [name, value]);
const source = readFileSync(new URL("../src/color.blood", import.meta.url), "utf8");
for (const name of source.match(/NAMED: str = "(.*)"/)[1].split(" ").filter((_, i) => i % 2 === 0)) cases.set(`color\t${name}`, ["color", name]);
// How a picture lies in its box. The values stand after all others, so that those stay as they are.
for (const [name, make] of [["object-fit", word("fill", "contain", "cover", "none", "scale-down")], ["object-position", () => some(1, 4, place, " ")]]) {
  for (let i = 0; i < 150; i++) {
    const value = make();
    cases.set(`${name}\t${value}`, [name, value]);
  }
}
for (const value of ["right 10px bottom 20px", "top 3px left 10%", "left 1em center"]) cases.set(`object-position\t${value}`, ["object-position", value]);
// Shapes that cut an element.
const reach = () => pick([length(), length(), "closest-side", "farthest-side", "closest-corner"]);
const middle = () => pick(["", "", ` at ${some(1, 3, place, " ")}`]);
const shapes = [
  () => `inset(${some(1, 5, length, " ")}${pick(["", ` round ${some(1, 4, length, " ")}`, ` round ${some(1, 4, length, " ")} / ${some(1, 4, length, " ")}`])})`,
  () => `circle(${pick(["", reach()])}${middle()})`, () => `ellipse(${pick(["", some(1, 3, reach, " ")])}${middle()})`,
];
for (const make of shapes) {
  for (let i = 0; i < 120; i++) {
    const value = make();
    cases.set(`clip-path\t${value}`, ["clip-path", value]);
  }
}
for (const value of ["none", "inset(0)", "INSET(5PX)", "inset(50%)", "inset()", "inset(auto)", "inset(1px, 2px)", "inset(1px round)", "inset(round 1px)", "inset(1px round 2px round 3px)", "inset(0) border-box", "inset(0) content-box", "border-box", "content-box", "circle(at)", "circle(5px at left 5px top 6px)", "circle(5px) circle(5px)", "circle(5px", "polygon(0 0, 5px 5px, 0 5px)", 'path("M0 0")', "url(#a)", "rect(0 5px 5px 0)", "xywh(0 0 5px 5px)", "auto", "none none", "5px"]) cases.set(`clip-path\t${value}`, ["clip-path", value]);
// The older property for a rectangle.
const edge = () => pick(["auto", "0", "1", "10%", "1em", length(), length()]);
for (let i = 0; i < 150; i++) {
  const value = `rect(${Array.from({ length: pick([3, 4, 4, 4, 4, 4, 5]) }, edge).join(pick([", ", ", ", " "]))})`;
  cases.set(`clip\t${value}`, ["clip", value]);
}
for (const value of ["auto", "none", "rect(0, 0, 0, 0)", "RECT(0 0 0 0)", "rect(1px, 1px, 1px, 1px)", "rect(1px 2px, 3px 4px)", "rect(1px, 2px 3px, 4px)", "rect(1px, 2px, 3px, 4px,)", "rect()", "rect(0, 0, 0, 0) auto", "auto auto", "inset(0)", "rect(calc(1px + 2px), 0, 0, 0)", "rect(calc(1px + 1%), 0, 0, 0)"]) cases.set(`clip\t${value}`, ["clip", value]);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
await page.setContent("<!doctype html><body></body>");
const lines = await page.evaluate((cases) => {
  document.body.style.color = "rgb(1, 2, 3)";
  const box = document.body.appendChild(document.createElement("div"));
  return cases.map(([name, value]) => {
    box.style.cssText = "";
    box.style.setProperty(name, value);
    const taken = box.style.length > 0;
    return [name, value, taken ? 1 : 0, taken && name === "color" ? getComputedStyle(box).color : ""].join("\t");
  });
}, [...cases.values()]);
console.log(lines.join("\n"));
await browser.close();

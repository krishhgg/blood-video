// Records what `inherit` and its like, sums, `hsl()` and the newer colours give for the properties of shapes in an `<svg>`, for
// svg_values_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_svg_values.mjs > pkg/scene/testdata/svg-values.tsv
//
// A `<rect>` is in an `<svg>`, which is in a `<div>`. A line that starts with "value" has the style of the `<div>`, the attributes of
// the `<rect>`, its style, the property, and the computed value of that. A line that starts with "paint" has the attributes, the
// style, and a pixel in the `<rect>`, on white and on black. A script sets every style, as React does. A line that starts with "sheet"
// has a style sheet, the attributes and the style of the `<rect>`, and its computed values. There the `<div>` has the class "a", the
// `<svg>` "b" and the `<rect>` "c".
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");

// For each property the value outside, the one of an attribute, and one of a style.
const NAMES = {
  "fill": ["rgb(200, 0, 0)", "rgb(0, 200, 0)", "rgb(0, 0, 200)"], "fill-opacity": ["0.25", "0.5", "0.75"], "fill-rule": ["evenodd", "evenodd", "nonzero"],
  "stroke": ["rgb(90, 0, 0)", "rgb(0, 90, 0)", "currentcolor"], "stroke-opacity": ["0.25", "0.5", "0.75"], "stroke-width": ["3px", "5", "7px"],
  "stroke-dasharray": ["3px, 4px", "5 6", "7px"], "stroke-dashoffset": ["3px", "5", "7px"], "stroke-linecap": ["round", "square", "round"],
  "stroke-linejoin": ["round", "bevel", "round"], "stroke-miterlimit": ["3", "5", "7"], "color": ["rgb(1, 2, 3)", "rgb(4, 5, 6)", "rgb(7, 8, 9)"],
  "opacity": ["0.25", "0.5", "0.75"], "display": ["flex", "block", "inline"],
};
const WORDS = ["inherit", "initial", "unset", "revert"];
const cases = [];
for (const [name, [outside, attribute, own]] of Object.entries(NAMES)) {
  for (const word of WORDS) {
    for (const around of ["", `${name}: ${outside}`]) {
      cases.push([around, `${name}: ${word}`, "", name], [around, "", `${name}: ${word}`, name], [around, `${name}: ${attribute}`, `${name}: ${word}`, name]);
      cases.push([around, `${name}: ${word}`, `${name}: ${own}`, name], [around, `${name}: ${attribute}`, `${name}: ${own}; ${name}: ${word}`, name]);
    }
  }
}
// The word `currentcolor` is taken over, and not the colour that it had there.
for (const own of ["", "fill: inherit"]) cases.push(["color: rgb(1, 2, 3); fill: currentcolor", "", `color: rgb(7, 8, 9); ${own}`, "fill"]);
const SUMS = {
  "stroke-width": ["calc(1px + 2px)", "calc(2)", "calc(1px * 3)", "calc(1em + 1px)", "min(3px, 4px)", "max(3px, 4px)", "clamp(1px, 9px, 4px)", "calc(1px - 3px)", "calc(1 + 1px)", "calc(2px + 1%)", "0.1em", "3e0", "-1px", "1e1px"],
  "stroke-dashoffset": ["calc(1px + 2px)", "calc(2)", "calc(1px - 3px)", "min(3px, 4px)"], "stroke-dasharray": ["calc(1px + 2px) 4px", "calc(2) 4", "min(3px, 4px), 2px"],
  "stroke-miterlimit": ["calc(1 + 2)", "calc(0.5)", "min(3, 4)"], "fill-opacity": ["calc(0.5)", "calc(50%)", "min(0.3, 1)", "calc(2)", "150%"], "stroke-opacity": ["calc(0.25 * 2)", "calc(-1)"], "opacity": ["calc(0.5)", "calc(50%)"],
};
for (const [name, values] of Object.entries(SUMS)) for (const value of values) cases.push(["", `${name}: ${value}`, "", name], ["", "", `${name}: ${value}`, name]);

const COLORS = [
  "hsl(90 150% 40%)", "hsl(90, 150%, 40%)", "hsl(90 150 40)", "hsla(200deg 180% 60%)", "hsl(90 150% 40% / 0.5)", "hsl( 90  150%  40%  )", "HSL(90 150% 40%)", "hsl(calc(90) 150% 40%)", "hsl(17 50% 120%)", "hsl(17 -20% 40%)",
  "hsl(210 40% 96.1%)", "hwb(200 20% 30%)", "oklch(0.7 0.1 200)", "oklch(62.3% 0.214 259.815)", "oklch(0.7 0.4 140)", "oklab(0.6 0.1 -0.1)", "lab(60 40 -30)", "lab(50% 120 100)", "lch(60 40 300)",
  "color(srgb 0.2 0.5 0.9)", "color(display-p3 0.2 0.9 0.1)", "color(srgb-linear 0.2 0.5 0.9)", "oklch(0.7 0.1 200 / 0.5)", "color(srgb 0.2 0.5 0.9 / 30%)", "rgb(12.6 99.5 200.4)", "rgb(10% 45.5% 80%)",
  "color-mix(in srgb, red 30%, blue)", "color-mix(in oklab, #112233, #eeddcc 25%)", "color-mix(in srgb, #123456 50%, transparent)", "color-mix(in srgb, currentcolor, blue)", "rgb(from #336699 r g b / 0.5)", "oklch(from #336699 calc(l * 1.2) c h)",
];

// Random rules on few properties, so that they meet: the attribute, layers, `!important`, `var()` and words that take back others.
let state = 20261231;
const pick = (list) => list[(state = Math.imul(state, 48271) >>> 0) % 2147483647 % list.length];
const chance = (percent) => (state = Math.imul(state, 48271) >>> 0) % 2147483647 % 100 < percent;
const SOME = { "fill": ["rgb(1, 1, 1)", "rgb(2, 2, 2)", "rgb(3, 3, 3)", "currentcolor", "var(--c)", "hsl(90 150% 40%)", "none"], "stroke-width": ["1px", "2", "3px", "0.5em", "var(--w)"], "color": ["rgb(4, 4, 4)", "rgb(5, 5, 5)"], "opacity": ["0.25", "0.5"] };
const BACK = ["inherit", "initial", "unset", "revert", "revert-layer", "revert-rule"];
const declaration = (words) => {
  if (chance(4)) return `all: ${pick(BACK)}`;
  const name = pick(["fill", "fill", "fill", "stroke-width", "stroke-width", "color", "opacity"]);
  return `${name}: ${chance(words) ? pick(BACK) : pick(SOME[name])}`;
};
const rule = () => `${pick(["rect", ".c", "*", ".b .c", ".b", ".a", "svg > rect", "body", ":where(.c)"])} { ${Array.from({ length: pick([1, 1, 2]) }, () => declaration(35) + (chance(15) ? " !important" : "")).join("; ")} }`;
const sheets = Array.from({ length: 400 }, () => {
  const rules = Array.from({ length: pick([1, 2, 3, 4]) }, () => (chance(30) ? `@layer ${pick(["l", "m"])} { ${rule()} }` : rule()));
  if (chance(50)) rules.unshift(".a { --c: rgb(6, 6, 6); --w: 6px }");
  const attributes = Object.keys(SOME).filter(() => chance(45)).map((name) => `${name}: ${chance(10) ? pick(BACK) : pick(SOME[name].filter((v) => !v.startsWith("var")))}`);
  const style = chance(35) ? declaration(60).replace(/^all: .*/, "opacity: revert") : "";
  return [rules.join(" "), attributes.join("; "), style];
});

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 400, height: 600 }, deviceScaleFactor: 1 });
await page.setContent('<!doctype html><style>* { box-sizing: border-box } body { margin: 0; background: white }</style><div id="outside"></div>');
await page.evaluate(() => {
  // One `<rect>`, made as React does it: attributes with `setAttribute`, and each declaration by itself.
  window.make = (parent, attributes, style) => {
    const svg = parent.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "svg"));
    svg.setAttribute("width", "10");
    svg.setAttribute("height", "10");
    svg.style.setProperty("display", "block");
    const rect = svg.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "rect"));
    const each = (text, set) => text.split("; ").filter(Boolean).forEach((one) => set(one.slice(0, one.indexOf(": ")), one.slice(one.indexOf(": ") + 2)));
    each(attributes, (name, value) => rect.setAttribute(name, value));
    each(style, (name, value) => rect.style.setProperty(name, value));
    return rect;
  };
});
const values = await page.evaluate((cases) => cases.map(([around, attributes, style, name]) => {
  const outside = document.getElementById("outside");
  outside.style.cssText = around;
  const value = getComputedStyle(make(outside, attributes, style)).getPropertyValue(name);
  outside.replaceChildren();
  return ["value", around, attributes, style, name, value].join("\t");
}), cases);
const matched = await page.evaluate((sheets) => sheets.map(([css, attributes, style]) => {
  const outside = document.getElementById("outside");
  const sheet = document.head.appendChild(document.createElement("style"));
  sheet.textContent = css;
  outside.className = "a";
  const rect = make(outside, attributes, style);
  rect.parentElement.setAttribute("class", "b");
  rect.setAttribute("class", "c");
  const values = ["fill", "stroke-width", "color", "opacity"].map((name) => `${name}: ${getComputedStyle(rect).getPropertyValue(name)}`).join("; ");
  outside.replaceChildren();
  outside.className = "";
  sheet.remove();
  return ["sheet", css, attributes, style, values].join("\t");
}), sheets);
const paints = COLORS.flatMap((value) => [[`fill: ${value}`, ""], ["", `fill: ${value}`]]);
await page.evaluate((paints) => {
  const outside = document.getElementById("outside");
  outside.style.cssText = "color: rgb(200, 100, 0)";
  for (const [attributes, style] of paints) {
    const rect = make(outside, attributes, style);
    rect.setAttribute("width", "10");
    rect.setAttribute("height", "10");
  }
}, paints);
const shots = [];
for (const color of ["white", "black"]) {
  await page.evaluate((color) => void (document.body.style.background = color), color);
  shots.push(PNG.sync.read(await page.screenshot({ clip: { x: 0, y: 0, width: 10, height: 10 * paints.length }, fullPage: true })));
}
const pixels = paints.map(([attributes, style], i) => {
  const at = (i * 10 + 5) * 10 * 4 + 5 * 4;
  return ["paint", attributes, style, ...shots.map((shot) => shot.data.subarray(at, at + 3).toString("hex"))].join("\t");
});
await browser.close();
console.log([...values, ...matched, ...pixels].join("\n"));

// Records what Chromium makes of `calc()` and other computed values, for css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_values.mjs > pkg/scene/testdata/values.tsv
//
// Each line has a property, a value, 1 if Chromium takes the value or 0 if not, and the computed value.
// At times a fifth part has a declaration that comes before it. The parent has no box, so that a `%` stays as it is. The values come from a fixed seed.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 20261229;
const random = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
};
const pick = (list) => list[Math.floor(random() * list.length)];
const some = (chance) => random() < chance;
const list = (most, make, separator = " ") => Array.from({ length: 1 + Math.floor(random() * most) }, make).join(separator);

const number = () => pick(["2", "3", "0.5", "1.25", "-1", "+4", ".1", "10"]);
const px = () => pick(["5px", "12.5px", "-3px", "1em", "0.25rem", "40px", "0px", "2EM"]);
const share = () => pick(["10%", "50%", "33.3%", "-20%", "100%"]);
const gap = () => pick(["", " "]);
const numbers = (depth) => (depth > 1 || some(0.7) ? number() : pick([`(${numbers(depth + 1)} + ${numbers(depth + 1)})`, `(${numbers(depth + 1)}${gap()}*${gap()}${numbers(depth + 1)})`]));
// Sums of the type `leaf`, at times with a fault: a number, a lost space.
const sum = (leaf, depth = 0) => {
  const inner = () => sum(leaf, depth + 1);
  if (depth > 2 || some(0.25)) return some(0.03) ? number() : leaf();
  return pick([
    () => `${inner()} + ${inner()}`,
    () => `${inner()} - ${inner()}`,
    () => `(${inner()})`,
    () => `calc(${inner()})`,
    () => `${leaf()}${gap()}*${gap()}${numbers(1)}`,
    () => `${numbers(1)}${gap()}*${gap()}(${inner()})`,
    () => `(${inner()})${gap()}/${gap()}${numbers(1)}`,
    () => `${leaf()}${pick([" +", "+ ", "+", "-", "- ", "  -  "])}${leaf()}`,
  ])();
};
const either = () => (some(0.5) ? px() : share());
const limited = (leaf) => pick([
  () => `min(${sum(leaf, 2)}, ${sum(px, 2)})`,
  () => `max(${sum(px, 2)}, ${sum(leaf, 2)})`,
  () => `clamp(${sum(px, 2)}, ${sum(leaf, 2)}, ${sum(px, 2)})`,
  () => `calc(${number()} * min(${sum(leaf, 2)}, ${sum(px, 2)}) + ${px()})`,
  () => `calc(100px - clamp(${sum(px, 2)}, ${sum(leaf, 2)}, ${sum(px, 2)}))`,
  () => `min(${list(3, () => sum(px, 2), ", ")})`,
])();
const length = () => (some(0.6) ? `calc(${sum(px)})` : limited(px));
const mixed = () => (some(0.6) ? `calc(${sum(either)})` : limited(either));

const cases = [];
const add = (name, make, count) => { for (let i = 0; i < count; i++) cases.push([name, make()]); };
for (const name of ["width", "margin-left", "left"]) add(name, mixed, 150);
for (const name of ["height", "min-width", "max-height", "flex-basis", "row-gap", "column-gap", "padding-top", "top", "margin-bottom"]) add(name, mixed, 30);
for (const name of ["font-size", "line-height"]) add(name, () => (some(0.2) ? `calc(${numbers(0)})` : mixed()), 80);
add("letter-spacing", length, 40);
for (const name of ["margin", "padding", "inset"]) add(name, () => list(4, () => (some(0.5) ? mixed() : px())), 30);
add("gap", () => list(2, mixed), 30);
add("flex", () => `${pick(["1", "2 3", "0 1"])} ${mixed()}`, 40);
add("border-radius", () => list(4, mixed) + pick(["", ` / ${list(2, mixed)}`]), 40);
add("border-top-left-radius", () => list(2, mixed), 30);
add("transform", () => pick([() => `translate(${list(2, mixed, ", ")})`, () => `translateX(${mixed()})`, () => `translateY(${mixed()}) scale(2)`])(), 60);
add("transform-origin", () => list(2, mixed), 40);
add("box-shadow", () => `${length()} ${length()} ${pick(["", length()])} red`, 60);
add("background-image", () => `linear-gradient(red ${mixed()}, blue ${mixed()})`, 40);
for (const name of ["border-left-width", "border-width"]) add(name, () => `calc(${number()} * ${pick(["2px", "4px", "1em"])})`, 20);
add("border", () => `${pick(["calc(1px + 2px)", "calc(1em / 2)", "calc(2)", "min(4px, 1em)"])} solid red`, 12);

// One rule each, all on `width`.
for (const value of [
  "calc(5)", "calc(0)", "calc()", "calc(1px+2px)", "calc(1px +2px)", "calc(1px+ 2px)", "calc(1px +(2px))", "calc((1px)+ 2px)", "calc(1px + )",
  "calc(1px + 1)", "calc(1px + 0)", "calc(- 5px)", "calc(-(5px))", "calc(+5px)", "calc(1px --2px)", "calc(1px - - 2px)", "calc(1px - -2px)", "calc(1px 2px)",
  "calc(1px * 2px)", "calc(1px / 2px)", "calc(2 / 1px)", "calc(2*3px)", "calc(3px*2)", "calc(4px/2)", "calc(1px /2)", "calc(9px*-2 + 90px)", "calc((1px) + 2px)",
  "calc(((((5px)))))", "calc(calc(5px))", "CALC(5PX + 1Px)", "calc (5px)", "calc(5px) 3px", "(1px + 2px)", "calc(1px,2px)", "calc(1px + 1deg)", "calc(5px", "calc((5px",
  "calc(5px))", "calc(1px\t+\n2px)", "calc(1px/**/+/**/2px)", "calc(1px + 2px * 3)", "calc((1px + 2px) * 3)", "calc(20px - 5px - 3px)", "calc(80px / 2 / 4)", "calc(8px / 2 * 4)",
  "calc(-5px)", "calc(-5%)", "calc(5% - 5%)", "calc(5% * 0)", "calc(0px + 5%)", "calc(5%)", "min()", "min(1px)", "min(5, 1px)", "min(1,2)", "min(1px 2px)", "min(1px,2px,)",
  "min(,1px)", "min(3px,2px,4px)", "max(3px,2px,4px)", "clamp(1px, 2px)", "clamp(1px,2px,3px,4px)", "clamp(5px,2px,3px)", "clamp(1px,2px,3px)", "clamp(1px 2px 3px)",
  "calc(min(1,2) * 1px)", "calc(max(1px,2px) * 3)", "min(50%, 100px)", "max(50%, 100px)", "min(50%)", "max(10%, 20%)", "clamp(10px, 50%, 100px)", "clamp(100px, 50%, 10px)",
  "calc(100px - max(50%, 10px))", "calc(-1 * clamp(100px, 50%, 10px))", "calc(min(50%, 100px) + 10%)", "calc(min(50%, 100px) * 0)", "calc(1px / 0)", "calc(1px / 0.0)", "calc(1px * infinity)",
  "calc(1px * pi)", "calc(1px * NaN)", "clamp(none, 5px, 9px)", "abs(-5px)", "round(5.5px, 1px)", "sin(1)", "calc(5px + 1vw)", "-webkit-calc(5px + 1px)", "calc(1e2px + 1e-1px)", "calc(5px !)",
  "calc(auto)", "calc(1px * auto)", "calc(1px + (2px - 3px) * -1)", "calc(2 + 3 * 1px)", "calc((2 + 3) * 1px)", "calc(1px * (2 - 5) / -3)", "calc(1 / 3 * 100%)", "calc(100% / 3)", "calc(100% / 3 - 2px)",
]) cases.push(["width", value]);

// A type with a `%` where none is allowed, also if the value does not depend on it.
for (const sum of ["max(0%, 12px)", "calc(0% + 12px)", "calc(12px + 0% * 2)", "min(12px, max(0%, 20px))", "clamp(0%, 12px, 0%)", "calc(max(0%, 6px) * 2)", "calc(max(0%, 6px) + 6px)", "max(0px, 12px)"]) {
  for (const [name, value] of [["border", `${sum} solid red`], ["border-left-width", sum], ["border-width", `1px ${sum}`], ["box-shadow", `${sum} 4px red`], ["box-shadow", `1px 4px ${sum} red`], ["box-shadow", `1px 4px 0 ${sum} red`], ["letter-spacing", sum], ["width", sum], ["padding", sum], ["border-radius", sum], ["font-size", sum], ["line-height", sum]]) cases.push([name, value]);
}
// Long flat sums: numbers that get large and small again, and terms that take each other away.
for (const sum of ["9000000px - 9000000px + 5px", "9000000000px - 9000000000px + 5px", "5px + 9000000000px - 9000000000px", "1px * 1000000000 * 1000000000 / 1000000000 / 1000000000", "0.1px + 0.2px - 0.3px + 5px", `5px${" + 10000000px".repeat(400)}${" - 10000000px".repeat(400)}`, `0px${" + 0.01px".repeat(1000)}`, `100px${" - 0.01px".repeat(1000)}`]) cases.push(["width", `calc(${sum})`]);

// A size that is only a share of the page's own one is at least 6 px.
for (const value of ["10%", "0.2em", "3px", "0.1rem", "0", "0%", "5.9px", "calc(3px)", "calc(0.1em)", "calc(10%)", "calc(10% + 0px)", "min(1px, 1em)", "1e4em", "2e4px"]) cases.push(["font-size", value]);
// Two declarations: `em` and the numbers of `line-height` in such an element.
for (const value of ["2", "2em", "200%", "calc(200% + 0px)", "calc(2)"]) cases.push(["line-height", value, "font-size: 0.25em"], ["line-height", value, "font-size: 4px"]);
cases.push(["width", "10em", "font-size: 0.25em"], ["letter-spacing", "1em", "font-size: 0.25em"]);

const browser = await launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><body><div id="none" style="display: none; color: rgb(1, 2, 3)"><div></div></div></body>');
const lines = await page.evaluate((cases) => {
  const box = document.querySelector("#none > div");
  return cases.map(([name, value, first]) => {
    box.style.cssText = name.startsWith("border") && name.endsWith("width") ? "border-style: solid" : "";
    if (first) box.style.cssText = first;
    const before = box.style.length;
    box.style.setProperty(name, "");
    if (name.endsWith("width") && name.startsWith("border")) box.style.setProperty("border-style", "solid");
    const start = box.style.getPropertyValue(name);
    box.style.setProperty(name, value);
    const taken = box.style.length > before || box.style.getPropertyValue(name) !== start;
    return [name, value.replace(/[\t\n]/g, " "), taken ? 1 : 0, taken ? (name === "transform" ? box.computedStyleMap().get(name).toString() : getComputedStyle(box).getPropertyValue(name)) : "", ...(first ? [first] : [])].join("\t");
  });
}, cases);
await browser.close();
console.log([...new Set(lines)].join("\n"));

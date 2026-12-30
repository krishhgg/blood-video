// Records what `getComputedStyle` says for `display` and `animation-name`, for computed_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_computed_names.mjs > pkg/scene/testdata/computed-names.tsv
//
// Each line has a tag, the style of the element around it, its own style, that of an empty `div` in it or `-`, and the two answers.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const cases = [];
const displays = ["", "display: block", "display: inline", "display: flex", "display: inline-block", "display: inline-flex", "display: list-item"];
const places = ["", "position: relative", "position: absolute"];
const around = ["", "display: flex", "display: inline-flex; flex-direction: column", "display: inline-block", "display: inline"];
for (const tag of ["div", "span", "a", "strong", "p", "h1", "ul", "li", "button", "br", "img", "svg"]) {
  for (const outer of tag === "div" || tag === "span" ? around : around.slice(0, 2)) for (const display of displays) for (const place of places) {
    cases.push([tag, outer, [display, place].filter(Boolean).join("; "), "-"]);
  }
}
// An element that a line holds, with a block in it.
for (const outer of around) for (const display of displays) for (const inner of ["", "display: inline", "position: absolute"]) cases.push(["span", outer, display, inner]);
for (const value of [
  "animation: none", "animation: 1s", "animation: a", "animation: a 1s", "animation: a 0s", "animation: A 1s infinite", "animation: a 1s, b 2s", "animation: none 1s, b 2s", "animation: missing 1s",
  "animation-name: a", "animation-name: none", "animation-name: none, none", "animation-name: a, a", "animation-name: -a, _b, --c", "animation-name: a1-b_c", 'animation-name: "a"', "animation-name: 'a b'", 'animation-name: "none"', 'animation-name: "initial"', 'animation-name: ""', 'animation-name: "1a"', "animation-name: \\31 a", "animation-name: ä",
  "animation-name: a; animation: 1s", "animation: a 1s; animation-name: none", "animation: a 1s; animation-name: inherit", "animation: a 1s; animation-name: initial", "animation: a 1s; animation-name: 5", "animation-duration: 1s", "transition: all 1s", "animation: ease 1s", "animation: a 1s forwards", "animation: a 1s paused",
]) for (const tag of ["div", "span"]) cases.push([tag, "", value, "-"], [tag, "animation-name: b, c", value, "-"]);

// The value of a box that is alone in its parent goes to its children as it was written.
for (const outer of [...around, ...around.slice(1).map((one) => `${one}; position: absolute`)]) for (const own of ["display: inherit", "display: inherit; position: absolute", "all: inherit"]) for (const tag of ["div", "span"]) cases.push([tag, outer, own, "-"]);

const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!DOCTYPE html><style>@keyframes a { to { opacity: 0.5 } } @keyframes b { to { top: 1px } }</style><body></body>");
const answers = await page.evaluate((all) => all.map(([tag, outer, style, inner]) => {
  const parent = document.body.appendChild(document.createElement("div"));
  const e = parent.appendChild(tag === "svg" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag));
  parent.style.cssText = outer;
  e.style.cssText = style;
  if (inner !== "-") e.appendChild(document.createElement("div")).style.cssText = inner;
  const { display, animationName } = getComputedStyle(e);
  parent.remove();
  return [display, animationName];
}), cases);
console.log(cases.map((c, i) => [...c, ...answers[i]].join("\t")).join("\n"));
await browser.close();

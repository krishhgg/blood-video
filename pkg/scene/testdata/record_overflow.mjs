// Records what Chromium makes of `overflow-x` and `overflow-y`, for keyword_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_overflow.mjs > pkg/scene/testdata/overflow.tsv
//
// Each line has the style of a parent, the style of the element, and the computed values of both properties of the element.
// First comes every pair of values, then declarations with a fixed seed.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const words = ["visible", "hidden", "clip", "scroll", "auto"];
const cases = words.flatMap((x) => words.flatMap((y) => [["", `overflow-x: ${x}; overflow-y: ${y}`], ["", `overflow: ${x} ${y}`], [`overflow: ${x} ${y}`, "overflow: inherit"]]));

let state = 20261230;
const below = (n) => {
  state = (Math.imul(state, 48271) >>> 0) % 2147483647;
  return state % n;
};
const pick = (list) => list[below(list.length)];
// Mostly the two that we support, so that most lines are not about a refused word.
const word = () => pick(["visible", "visible", "visible", "hidden", "hidden", "hidden", "hidden", "clip", "scroll", "auto", "nonsense", "HIDDEN"]);
const wide = () => pick(["inherit", "initial", "unset", "revert"]);
const one = () => {
  const name = pick(["overflow", "overflow", "overflow-x", "overflow-x", "overflow-y", "overflow-y", "overflow-inline", "overflow-block", "all"]);
  const value = name === "all" ? wide() : below(5) === 0 ? wide() : name === "overflow" && below(2) === 0 ? `${word()} ${word()}` : word();
  return `${name}: ${value}${below(6) === 0 ? " !important" : ""}`;
};
const style = (most) => Array.from({ length: below(most + 1) }, one).join("; ");
for (let i = 0; i < 600; i++) cases.push([style(2), `${one()}; ${style(3)}`.replace(/; $/, "")]);

const browser = await launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html lang="en"><body><div id="parent"><div id="own"></div></div></body></html>');
const lines = await page.evaluate((cases) => {
  const [parent, own] = ["parent", "own"].map((id) => document.getElementById(id));
  return cases.map(([outside, inside]) => {
    parent.style.cssText = outside;
    own.style.cssText = inside;
    const { overflowX, overflowY } = getComputedStyle(own);
    return [outside, inside, overflowX, overflowY].join("\t");
  });
}, cases);
console.log(lines.join("\n"));
await browser.close();

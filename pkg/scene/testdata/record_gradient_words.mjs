// Records which gradients Chromium takes, for css_tests.blood. A browser drops a declaration that it does not take, so we must not draw it.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_gradient_words.mjs > pkg/scene/testdata/gradient-words.tsv
//
// Each line has a value of `background-image`, and 1 if the browser takes it. Shapes, sizes, places, directions and spaces are put together at random,
// also in orders and numbers that are wrong. The linear and radial ones
// have two colours, except for the last ones.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let seed = 5;
const next = (n) => { seed = (seed * 48271) % 2147483647; return seed % n; }, pick = (l) => l[next(l.length)];
const sizes = ["20px", "20px", "30%", "0px", "0", "-5px", "1.5em", "calc(10px + 5px)", "calc(10px * 2)", "calc(20%)", "calc(10px + 5%)", "calc(5)", "calc(3px - 9px)"];
const words = {
  shape: ["circle", "ellipse"], reach: ["closest-side", "farthest-side", "closest-corner", "farthest-corner"], size: sizes, two: sizes.map((s) => `${s} ${pick(sizes)}`),
  place: ["at center", "at left", "at top right", "at right top", "at 20px 30%", "at 0 0", "at -10% calc(50% - 5px)", "at", "at left left", "at top 20px", "at 20px top", "at 1px 2px 3px", "at 45deg"],
  space: ["in oklab", "in srgb", "in", "in srgb in srgb", "in red"],
  way: ["45deg", "0", "45", "0.25turn", "100grad", "1rad", "-90deg", "calc(45deg * 2)", "calc(45)", "calc(1turn - 90deg)", "to left", "to top", "to left top", "to bottom right", "to left right", "to top top", "to", "left", "to center"],
};
const cases = [];
for (let i = 0; i < 360; i++) {
  const is_oval = i % 3 > 0, parts = [];
  if (is_oval) for (const kind of ["shape", "reach", "size", "two", "place", "space"]) { if (next(kind === "shape" || kind === "place" ? 2 : 4) === 0) parts.push(pick(words[kind])); } else for (const kind of ["way", "space"]) if (next(3) > 0) parts.push(pick(words[kind]));
  // One in three has two of its parts the other way round.
  if (parts.length > 1 && next(3) === 0) parts.unshift(parts.splice(1 + next(parts.length - 1), 1)[0]);
  cases.push(`${next(4) === 0 ? "repeating-" : ""}${is_oval ? "radial" : "linear"}-gradient(${[parts.join(" "), "red, blue"].filter((x) => x).join(", ")})`);
}
for (const stops of ["red", "", ",", "red,", ", red", "red blue", "red 10%", "red 10% 20%", "red 10% 20% 30%", "10% red", "10% 20% red", "red 45deg", "red 5", "red 0", "red 1px, blue 0 9px", "red calc(10% + 3px), blue", "red calc(3), blue", "red, blue, ", "red,, blue", "red none", "none, red", "oklch(0.7 0.1 none), red", "currentcolor, red"]) for (const name of ["linear", "radial", "repeating-radial"]) cases.push(`${name}-gradient(${stops})`);
// Conic ones, with the parts in every order.
Object.assign(words, { turn: ["from 45deg", "from 0", "from 45", "from 10%", "from", "from 1turn", "from calc(45deg * 2)", "45deg", "from 45deg from 45deg"], angle: ["45deg", "0", "0px", "10px", "5", "20%", "-10deg", "0.5turn", "0 90deg", "10% 90deg", "10deg 20deg 30deg", "calc(10deg * 2)", "calc(10% * 2)", "calc(5)"] });
for (let i = 0; i < 160; i++) {
  const parts = [];
  for (const kind of ["turn", "place", "space"]) if (next(kind === "space" ? 4 : 2) === 0) parts.push(pick(words[kind]));
  if (parts.length > 1 && next(3) === 0) parts.unshift(parts.splice(1 + next(parts.length - 1), 1)[0]);
  cases.push(`${next(4) === 0 ? "repeating-" : ""}conic-gradient(${[parts.join(" "), next(3) ? "red, blue" : `red ${pick(words.angle)}, blue ${pick(words.angle)}`].filter((x) => x).join(", ")})`);
}
const all = [...new Set(cases)], browser = await launch(), page = await browser.newPage();
const taken = await page.evaluate((all) => all.map((value) => CSS.supports("background-image", value)), all);
all.forEach((c, i) => console.log(`${c}\t${taken[i] ? 1 : 0}`));
await browser.close();

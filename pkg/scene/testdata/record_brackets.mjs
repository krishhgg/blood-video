// Records where Chromium takes brackets without a function in front, for css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_brackets.mjs > pkg/scene/testdata/brackets.tsv
//
// Each line has a property, a value, and 1 if the browser takes it. The last ones are the same values inside of a function.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const cases = [
  ["width", "(5px)"], ["width", "((5px))"], ["height", "(50%)"], ["margin", "1px (2px)"], ["padding", "(1px) 2px"], ["top", "(0)"], ["gap", "(1px + 2px)"],
  ["font-size", "(20px)"], ["line-height", "(1.5)"], ["line-height", "(20px)"], ["letter-spacing", "(1px)"], ["border-radius", "(5px)"], ["border-width", "(2px)"],
  ["translate", "((5px))"], ["transform", "translateX((5px))"], ["rotate", "(20deg)"], ["box-shadow", "(1px) 1px red"], ["background", "linear-gradient(red (10%), blue)"],
  ["color", "rgb((255) 0 0)"], ["color", "rgb((255), 0, 0)"], ["color", "rgb(1 (2) 3)"], ["color", "rgb(1 2 (3%))"], ["color", "rgb(1 2 3 / (0.5))"], ["color", "rgb((none) 0 0)"], ["color", "rgb((1 + 2) 0 0)"],
  ["color", "hsl((20) 50% 50%)"], ["color", "hsl((20deg) 50% 50%)"], ["color", "hwb((20deg) 10% 10%)"], ["color", "lab((50) 0 0)"], ["color", "lch(50 (20) 0)"], ["color", "oklab(0.5 (0.1) 0)"], ["color", "oklch((0.5) 0.1 20)"],
  ["color", "oklch(0.5 0.1 (20deg))"], ["color", "color(srgb 0 (1) 0)"], ["color", "color(srgb 0 1 0 / (50%))"], ["color", "((red))"],
  ["width", "calc((5px))"], ["width", "min((5px), 6px)"], ["line-height", "calc((1.5))"], ["translate", "calc((5px))"], ["font-size", "max(((20px)), 1px)"],
  ["color", "rgb(calc((255)) 0 0)"], ["color", "rgb(min((2), 3) 0 0)"], ["color", "rgb(1 2 3 / calc((0.5)))"], ["color", "hsl(calc((20deg)) 50% 50%)"], ["color", "oklch(clamp(0, (0.5), 1) 0.1 20)"],
];
const browser = await launch();
const page = await browser.newPage();
const taken = await page.evaluate((cases) => cases.map(([name, value]) => CSS.supports(name, value)), cases);
cases.forEach((c, i) => console.log([...c, taken[i] ? 1 : 0].join("\t")));
await browser.close();

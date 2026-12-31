// Records what Chromium makes of a third value in `transform-origin`, for css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_origins.mjs > pkg/scene/testdata/origins.tsv
//
// Each line has a value, 1 if Chromium takes it or 0 if not, and the computed value in a box of 100 by 60 px. What we expect was written down before the
// first run: https://drafts.csswg.org/css-transforms-1/#transform-origin-property, where the third value is a length and never a percentage. The
// computed value was expected to leave out a depth of 0. It also compares pictures: with a flat transform, a depth of 0 must not change any pixel.
import { createRequire } from "node:module";

const require = createRequire(new URL("../../../tools/reference/package.json", import.meta.url));
const { chromium } = require("playwright");

const EXPECTED = {
  "50% 50% 0": "50px 30px", "center center 0px": "50px 30px", "0 0 0": "0px 0px", "left top 0": "0px 0px", "top left 0": "0px 0px", "bottom right 0px": "100px 60px",
  "10px bottom 0": "10px 60px", "10% 7.5px 0em": "10px 7.5px", "center 20% 0rem": "50px 12px", "0 0 -0px": "0px 0px", "0 0 calc(0px)": "0px 0px", "0 0 calc(5px - 5px)": "0px 0px",
  "0 0 3px": "0px 0px 3px", "50% 50% -1px": "50px 30px -1px", "left top 0.5em": "0px 0px 8px", "center 0": "50px 0px",
  "50% 50% 0%": null, "0 0 calc(0%)": null, "0 0 center": null, "0 0 left": null, "0 0 auto": null, "0 0 0deg": null, "0 0 0 0": null, "0 0, 0": null, "bottom 10px 0": null, "left right 0": null, "0 center left": null,
};
const TRANSFORMS = ["rotate(17deg)", "scale(1.3, 0.8)", "skewX(12deg)", "matrix(0.9, 0.2, -0.3, 1.1, 5, 3)", "translate(3.3px, 2.7px)"];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 400 } });
await page.setContent('<!doctype html><style>body { margin: 0; font-size: 16px } div { box-sizing: border-box }</style><div id="a" style="width: 100px; height: 60px"></div>');
const wrong = [];
for (const [value, expected] of Object.entries(EXPECTED)) {
  const got = await page.evaluate((text) => {
    const element = document.getElementById("a");
    element.style.transformOrigin = "";
    element.style.transformOrigin = text;
    return element.style.transformOrigin === "" ? null : getComputedStyle(element).transformOrigin;
  }, value);
  if (got !== expected) wrong.push(`${value}: expected ${expected}, got ${got}`);
  console.log([value, got === null ? 0 : 1, got ?? ""].join("\t"));
}
let pictures = 0;
for (const transform of TRANSFORMS) {
  for (const place of ["50% 50%", "left top", "10px 47.3px", "80% bottom"]) {
    const shots = [];
    for (const depth of ["", " 0", " 0px"]) {
      await page.setContent(`<!doctype html><body style="margin: 0"><div style="position: absolute; left: 120.3px; top: 90.7px; width: 200px; height: 130px; background: linear-gradient(30deg, #d42, #26c); border: 3px solid #123; border-radius: 9px; font: 20px sans-serif; transform-origin: ${place}${depth}; transform: ${transform}">Text</div>`);
      shots.push((await page.screenshot()).toString("base64"));
    }
    pictures++;
    if (shots[1] !== shots[0] || shots[2] !== shots[0]) wrong.push(`${transform} around ${place}: another picture with a depth of 0`);
  }
}
console.error(browser.version(), process.platform, process.arch, `${Object.keys(EXPECTED).length} values and ${pictures} pictures, ${wrong.length} not as expected`, ...wrong.map((line) => `\n${line}`));
await browser.close();

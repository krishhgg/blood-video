// Records how Chromium moves transforms with a depth, and `translate`, `rotate` and `scale`, for space_motion_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_space_motion.mjs > pkg/scene/testdata/space-motion.tsv
//
// A line `start` has a property, two values, and the transitions that start from the first to the second. A line `way` has
// a property, the values of two keyframes, and the computed value at 0, a quarter, the half and 0.9 of the way.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const VALUES = {
  translate: ["none", "0", "10px", "10px 20%", "calc(10% + 3px) 2px", "1px 2px 3px", "0 0 -8px"],
  rotate: ["none", "0deg", "30deg", "x 40deg", "y 40deg", "1 1 0 70deg", "2 2 0 100deg", "200deg"],
  scale: ["none", "1", "2", "50% 3", "1 1 2", "-1 1 1"],
  transform: ["none", "translateZ(0)", "translateZ(9px)", "translate3d(10%, 2px, 4px)", "rotateX(50deg)", "rotateX(200deg)", "rotate3d(1, 1, 0, 30deg)", "scale3d(2, 1, 3)", "scale3d(1, 1, 1)", "translate3d(9px, 0, 0) rotateY(30deg) scale3d(.5, .5, .5)", "translateX(5px)", "matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1)"],
  "transform-style": ["flat", "preserve-3d"],
  "backface-visibility": ["visible", "hidden"],
};
const cases = [];
for (const [name, list] of Object.entries(VALUES)) for (const a of list) for (const b of list) if (a !== b) cases.push([name, a, b]);

const browser = await launch();
const page = await browser.newPage();
await page.setContent('<!doctype html><html lang="en"><body style="font: 16px serif"></body></html>');
const lines = await page.evaluate((cases) => cases.flatMap(([name, a, b]) => {
  const make = (style) => { const e = document.createElement("div"); e.style.cssText = `width: 200px; height: 100px; box-sizing: border-box; ${style}`; document.body.append(e); return e; };
  const e = make(`${name}: ${a}; transition: all 1s`);
  void getComputedStyle(e).opacity;
  e.style.setProperty(name, b);
  void getComputedStyle(e).opacity;
  const starts = e.getAnimations().map((one) => one.transitionProperty).sort().join(" ");
  const f = make("");
  const move = f.animate([{ [name.replace(/-(.)/g, (_, c) => c.toUpperCase())]: a }, { [name.replace(/-(.)/g, (_, c) => c.toUpperCase())]: b }], { duration: 1000 });
  move.pause();
  const way = [0, 250, 500, 900].map((time) => { move.currentTime = time; return getComputedStyle(f).getPropertyValue(name); });
  e.remove();
  f.remove();
  return [["start", name, a, b, starts].join("\t"), ["way", name, a, b, ...way].join("\t")];
}), cases);
await browser.close();
console.log(lines.join("\n"));

// Records what `clip-path` and `clip` leave of an element, and the shapes between two keyframes, for clip_shape_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_clips.mjs > pkg/scene/testdata/clips.tsv
//
// `cut` has the width and the height of a box, a shape, and a line of 0 and 1 for each row of points: whether a click there
// hits the box. The points are 3 px apart, from 0.5 px. `mix` has the shapes of two keyframes, how far the animation is, and the
// shape that the browser computes. `rect` and `between` are the same for `clip`.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 7;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (most, make) => Array.from({ length: 1 + Math.floor(next() * most) }, make).join(" ");
const side = () => pick(["0", "5px", "12.4px", "-6px", "10%", "33.3%", "60%", "calc(10% + 3px)"]);
const extent = () => pick(["0", "5px", "17.5px", "40px", "10%", "50%", "120%", "calc(20% + 3px)"]);
const reach = () => pick([extent(), extent(), "closest-side", "farthest-side"]);
const middle = () => pick(["", ` at ${some(2, side)}`, ` at ${pick(["left", "right", "center"])} ${pick(["top", "bottom", "center"])}`, " at 90px 20px", " at -10px 50%"]);
const inset = () => `inset(${some(4, side)}${pick(["", ` round ${some(4, extent)}${pick(["", ` / ${some(4, extent)}`])}`])})`;
const circle = (one = reach) => `circle(${pick(["", one()])}${middle()})`;
const ellipse = (one = reach) => `ellipse(${pick(["", `${one()} ${one()}`])}${middle()})`;

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 200, height: 200 }, deviceScaleFactor: 1 });
await page.setContent('<!doctype html><style id="css"></style><body style="margin: 0"><div id="box"></div>');
const lines = [];
for (let i = 0; i < 360; i++) {
  const [w, h] = pick([[60, 36], [36, 60], [48, 48], [90, 24]]);
  const shape = pick([inset, circle, ellipse])();
  const rows = await page.evaluate(([w, h, shape]) => {
    const box = document.getElementById("box");
    box.style.cssText = `position: absolute; left: 30px; top: 30px; width: ${w}px; height: ${h}px; clip-path: ${shape}`;
    if (box.style.clipPath === "") throw new Error(shape);
    const out = [];
    for (let y = 0.5; y < h; y += 3) {
      let row = "";
      for (let x = 0.5; x < w; x += 3) row += document.elementFromPoint(30 + x, 30 + y) === box ? "1" : "0";
      out.push(row);
    }
    return out.join(" ");
  }, [w, h, shape]);
  lines.push(["cut", w, h, shape, rows].join("\t"));
}
for (let i = 0; i < 400; i++) {
  const make = pick([inset, () => circle(extent), () => ellipse(extent), circle, ellipse]);
  const [a, b, at] = [make(), next() < 0.1 ? inset() : make(), pick([0.2, 0.5, 0.75])];
  const shape = await page.evaluate(([a, b, at]) => {
    const box = document.getElementById("box");
    box.style.cssText = "width: 60px; height: 36px";
    const animation = box.animate([{ clipPath: a }, { clipPath: b }], { duration: 1000 });
    animation.pause();
    animation.currentTime = at * 1000;
    const out = getComputedStyle(box).clipPath;
    animation.cancel();
    return out;
  }, [a, b, at]);
  lines.push(["mix", a, b, at, shape].join("\t"));
}
const edge = () => pick(["auto", "0", "5px", "12.4px", "-6px", "30px", "50px"]);
const rect = () => `rect(${Array.from({ length: 4 }, edge).join(", ")})`;
for (let i = 0; i < 120; i++) {
  const [w, h] = pick([[60, 36], [36, 60]]);
  const value = rect();
  const rows = await page.evaluate(([w, h, value]) => {
    const box = document.getElementById("box");
    box.style.cssText = `position: absolute; left: 30px; top: 30px; width: ${w}px; height: ${h}px; clip: ${value}`;
    if (box.style.clip === "") throw new Error(value);
    const out = [];
    for (let y = 0.5; y < h; y += 3) {
      let row = "";
      for (let x = 0.5; x < w; x += 3) row += document.elementFromPoint(30 + x, 30 + y) === box ? "1" : "0";
      out.push(row);
    }
    return out.join(" ");
  }, [w, h, value]);
  lines.push(["rect", w, h, value, rows].join("\t"));
}
for (let i = 0; i < 120; i++) {
  const a = pick([rect, rect, rect, () => "auto"])();
  // Often with `auto` in the same places.
  const b = next() < 0.6 ? a.replace(/-?[0-9.]+(px)?/g, () => pick(["0", "8px", "33.3px", "-4px"])) : rect();
  const at = pick([0.2, 0.5, 0.75]);
  const value = await page.evaluate(([a, b, at]) => {
    const box = document.getElementById("box");
    box.style.cssText = "position: absolute";
    const animation = box.animate([{ clip: a }, { clip: b }], { duration: 1000 });
    animation.pause();
    animation.currentTime = at * 1000;
    const out = getComputedStyle(box).clip;
    animation.cancel();
    return out;
  }, [a, b, at]);
  lines.push(["between", a, b, at, value].join("\t"));
}
await browser.close();
console.log(lines.join("\n"));

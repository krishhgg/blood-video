// Records what `clip-path: polygon()` leaves of an element, and the polygons between two keyframes, for clip_shape_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_polygons.mjs > pkg/scene/testdata/polygons.tsv
//
// `read` has a value and what the browser computes, or nothing if it drops the value. `cut` and `mix` are as in record_clips.mjs.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 23;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];
const place = () => pick(["0", "0px", "100%", "50%", "5px", "12.4px", "-6px", "33.3%", "75%", "120%", "calc(10% + 3px)", "calc(100% - 7.5px)", "30px"]);
const point = () => `${place()} ${place()}`;
const rule = () => pick(["", "", "nonzero, ", "evenodd, ", "evenodd, "]);
const polygon = (count, first = rule()) => `polygon(${first}${Array.from({ length: count }, point).join(", ")})`;

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 200, height: 200 }, deviceScaleFactor: 1 });
await page.setContent('<!doctype html><body style="margin: 0; font-size: 20px"><div id="box"></div>');
const lines = [];
const values = [
  "polygon(0 0, 5px 5px, 0 5px)", "polygon(0 0)", "polygon(0 0, 5px 5px)", "polygon()", "polygon(nonzero)", "polygon(evenodd)", "polygon(evenodd, 0 0, 1px 0, 1px 1px)",
  "polygon(nonzero, 0 0, 1px 0, 1px 1px)", "POLYGON(EVENODD, 0 0, 1PX 0, 1px 1px)", "polygon(evenodd 0 0, 1px 0, 1px 1px)", "polygon(0 0, 1px 0, 1px 1px,)", "polygon(, 0 0, 1px 0, 1px 1px)",
  "polygon(0 0 1px 0 1px 1px)", "polygon(0, 1px 0, 1px 1px)", "polygon(0 0 0, 1px 0, 1px 1px)", "polygon(1 1, 1px 0, 1px 1px)", "polygon(0 0,1px 0,1px 1px)", "polygon( 0 0 , 1px 0 , 1px 1px )",
  "polygon(left top, 1px 0, 1px 1px)", "polygon(center center, 1px 0, 1px 1px)", "polygon(auto 0, 1px 0, 1px 1px)", "polygon(1em 1em, 50% 0, 1px 1px)", "polygon(calc(50% + 1em) 0, min(5px, 2em) 0, 1px max(10%, 3px))",
  "polygon(round 5px, 0 0, 1px 0, 1px 1px)", "polygon(evenodd round 5px, 0 0, 1px 0, 1px 1px)", "polygon(0 0, 1px 0, 1px 1px) border-box", "border-box polygon(0 0, 1px 0, 1px 1px)", "polygon(0 0, 1px 0, 1px 1px) content-box",
  "polygon(-5px -5px, 110% 0, 1px 1px)", "polygon(0 0, 1px 0, 1px 1px", "polygon (0 0, 1px 0, 1px 1px)", "polygon(0/0, 1px 0, 1px 1px)", "polygon(evenodd, nonzero, 0 0, 1px 0, 1px 1px)", "polygon(evenodd,)",
  "polygon(0 0, 1px 0, 1px 1px), none", "polygon(0 0, 1px 0, 1px 1px) none",
];
for (const value of values) {
  const got = await page.evaluate((value) => {
    const box = document.getElementById("box");
    box.style.cssText = "";
    box.style.clipPath = value;
    return box.style.clipPath === "" ? "" : getComputedStyle(box).clipPath;
  }, value);
  lines.push(["read", value, got].join("\t"));
}
for (let i = 0; i < 300; i++) {
  const [w, h] = pick([[60, 36], [36, 60], [48, 48], [90, 24]]);
  const shape = polygon(pick([1, 2, 3, 3, 3, 4, 4, 5, 6, 8]));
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
for (let i = 0; i < 300; i++) {
  const [count, first] = [pick([1, 2, 3, 3, 4, 6]), rule()];
  const [a, b, at] = [polygon(count, first), polygon(next() < 0.8 ? count : pick([1, 3, 5]), next() < 0.7 ? first : rule()), pick([-0.25, 0.2, 0.5, 0.75, 1.25])];
  const other = next() < 0.05 ? pick(["inset(5px)", "circle(9px)", "ellipse(9px 5px)"]) : b;
  const shape = await page.evaluate(([a, b, at]) => {
    const box = document.getElementById("box");
    box.style.cssText = "width: 60px; height: 36px";
    // The easing gives any progress: linear() is constant here.
    const animation = box.animate([{ clipPath: a }, { clipPath: b }], { duration: 1000, easing: `linear(${at}, ${at})` });
    animation.pause();
    animation.currentTime = 500;
    const out = getComputedStyle(box).clipPath;
    animation.cancel();
    return out;
  }, [a, other, at]);
  lines.push(["mix", a, other, at, shape].join("\t"));
}
await browser.close();
console.log(lines.join("\n"));

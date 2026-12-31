// Records boxes that are scaled by one length through another, for contained_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_length_ratios.mjs <seed> <count> > pkg/scene/testdata/length-ratios.txt
//
// Each line has the width and height of a container, the style of the box in it, and its rectangle on the page.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [seed, count] = [Number(process.argv[2]), Number(process.argv[3])];
let state = seed >>> 0;
const random = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(random() * list.length)];
const some = (chance) => random() < chance;
const near = (least, most) => (least + random() * (most - least)).toFixed(pick([0, 0, 1, 2]));
const unit = () => pick([() => `${near(1, 500)}px`, () => `${near(1, 100)}cqw`, () => `${near(1, 100)}cqh`, () => "100cqw", () => `${near(1, 30)}em`, () => `${near(1, 30)}rem`, () => `${near(1, 90)}vw`])();
const length = () => pick([unit, unit, unit, () => `-${unit()}`, () => `min(${unit()}, ${unit()})`, () => `(${unit()} + ${unit()})`, () => `calc(${unit()} * ${near(1, 4)} - ${unit()})`, () => "0px"])();
const ratio = () => `tan(atan2(${length()}, ${some(0.1) ? "-" : ""}${unit()}))`;
const scale = () => pick([ratio, ratio, ratio, () => `calc(${ratio()} * ${near(1, 3)})`, () => `calc(1 - ${ratio()})`, () => `${ratio()}, ${ratio()}`])();
const style = () => `width: ${near(10, 90)}px; height: ${near(10, 90)}px; font-size: ${pick(["16px", "11.5px", "24px"])}; ${pick([() => `transform: scale(${scale()})`, () => `transform: scaleX(${ratio()}) translateX(${near(1, 40)}px)`, () => `margin-left: calc(${near(1, 40)}px * ${ratio()})`])()}; transform-origin: ${pick(["top left", "center", "50% 0"])}`;

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const cases = Array.from({ length: count }, () => [near(50, 600), near(50, 350), style()]);
const boxes = await page.evaluate((all) => all.map(([width, height, css]) => {
  document.body.innerHTML = `<div style="position: absolute; left: 0; top: 0; container-type: size; width: ${width}px; height: ${height}px"><div style="${css}"></div></div>`;
  const r = document.body.firstChild.firstChild.getBoundingClientRect();
  return [r.x, r.y, r.width, r.height].join(" ");
}), cases);
await browser.close();
console.log(cases.map(([width, height, css], i) => [width, height, css, boxes[i]].join("\t")).join("\n"));

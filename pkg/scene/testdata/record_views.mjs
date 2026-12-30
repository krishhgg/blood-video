// Records the `font` shorthand and the units of the view in Chromium, for css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_views.mjs [count] [seed] > pkg/scene/testdata/views.tsv
//
// Each line has the width and the height of the window, the declarations of an element, 1 if Chromium takes all of
// them or 0 if not, and the computed values that the last one can change. The parent has 20 px, weight 600, no kerning
// and `line-height: 3`. It has no box, so that a `%` stays as it is. A quarter of the lengths ends on a whole 1/64 px,
// where the last bit decides. Those are measured, because a computed value is written with six digits.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [count, seed] = [Number(process.argv[2] ?? 150), Number(process.argv[3] ?? 1)];
let state = seed;
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];
const chance = (percent) => pick(100) < percent;
const WINDOWS = [[1920, 1080], [1080, 1920], [1366, 768], [853, 479], [640, 360]];

const number = () => one(["1", "2", "0.5", "12.5", "33.3", "100", "1e1", "0", ".7", "-3", "7.77"]);
const unit = () => one(["vw", "vh", "vmin", "vmax", "vw", "vh", "vi", "vb", "svw", "svh", "lvw", "lvh", "dvw", "dvh", "dvmin", "svmax", "lvi", "dvb", "VW", "vH", "vx", "cqw"]);
const view = () => `${number()}${unit()}`;
const length = () => one([view, view, view, () => `calc(${view()} ${one(["+", "-"])} ${one([view(), "3px", "1em", "10%", "1rem"])})`, () => `calc(${one(["2", "0.3"])} * ${view()})`, () => `min(${view()}, ${one(["40px", "2em", view()])})`, () => `clamp(1rem, ${view()}, 3rem)`, () => `calc((100vw - ${view()}) / 3)`])();
const PROPERTIES = ["width", "height", "min-height", "margin-left", "margin", "padding", "top", "inset", "font-size", "line-height", "letter-spacing", "gap", "flex-basis", "flex", "border-radius", "transform", "transform-origin", "box-shadow", "border-left-width"];
const units = () => {
  const name = one(PROPERTIES);
  const value = name === "transform" ? `translate(${length()}, ${length()})` : name === "box-shadow" ? `${view()} ${view()} red` : name === "flex" ? `1 1 ${length()}` : /^(margin|padding|inset|gap|border-radius|transform-origin)$/.test(name) && chance(50) ? `${length()} ${length()}` : length();
  return `${name === "border-left-width" ? "border-style: solid; " : ""}${name}: ${value}`;
};
const FAMILIES = ["A", "A B", "'A b', serif", "Inter, sans-serif", '"x"', "A,", "", "inherit", "A inherit", "serif", "A, B, monospace", "bold", "12px"];
const size = () => one(["12px", "12px", "1.5rem", "2em", "150%", "0", "0px", "2vw", "calc(1em + 1px)", "12", "-1px", "0.1em", "min(3vw, 20px)", "20PX", "smaller", "medium"]);
const line = () => one(["1", "1.5", "2em", "normal", "50%", "150%", "20px", "0", "-1", "3vh", "calc(1 + 1)", "calc(1em + 1px)", "calc(50% + 1px)", "bold"]);
const word = () => one(["normal", "normal", "bold", "bolder", "lighter", "300", "600", "BOLD", "0", "1000", "1001", "italic", "small-caps", "condensed", "Normal"]);
const font = () => {
  const words = Array.from({ length: one([0, 0, 1, 1, 1, 2, 2, 3, 4, 5]) }, word);
  const value = chance(4) ? one(["caption", "menu", "inherit", "initial", "unset", "revert", "status-bar", ""]) : [...words, `${size()}${chance(55) ? `${one(["/", "/", " / ", "/ "])}${line()}` : ""}`, one(chance(70) ? FAMILIES.slice(0, 5) : FAMILIES)].join(" ");
  const other = () => one(["font-size: 30px", "font-size: 0.2em", "line-height: 2em", "line-height: 1.2", "font-weight: 300", "font-weight: bolder", "font-kerning: normal", "font-family: C", "letter-spacing: 1em", "width: 2em"]);
  return [...Array.from({ length: pick(3) }, other), ...(chance(40) ? [`font: ${value}`, other()] : [`font: ${value}`])].join("; ");
};
const cases = [];
for (let i = 0; i < count; i++) {
  const [w, h] = one(WINDOWS);
  cases.push([w, h, font()], [w, h, units()]);
  if (i % 2 === 0) cases.push([w, h, `width: ${Number((((1 + pick(60000)) / 64) * 100) / w).toPrecision(one([6, 9]))}vw`]);
}
for (const value of [
  "normal normal normal normal 12px A", "normal normal normal normal normal 12px A", "bold normal normal normal 12px A", "normal normal normal normal bold 12px A", "bold bold 12px A",
  "100 A", "100 0 A", "0/0 A", "12px", "12px/ A", "12px bold A", "bold/2 12px A", "12px/1.5A", "1vw/1vh A", "calc(300) 12px A", "650.5 12px A", "12px system-ui",
]) cases.push([1366, 768, `font: ${value}`]);
const browser = await launch();
const lines = [];
for (const [w, h] of WINDOWS) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  await page.setContent('<!doctype html><body><p style="display: none; font-size: 20px; font-weight: 600; line-height: 3; font-kerning: none"><span></span></p><div style="position: absolute"></div></body>');
  lines.push(...await page.evaluate((cases) => {
    const [box, measured] = [document.querySelector("span"), document.querySelector("div")];
    const FONT = ["font-size", "line-height", "font-weight", "font-kerning", "font-family", "letter-spacing", "width"];
    return cases.map(([w, h, text]) => {
      const colon = text.lastIndexOf("; ") + 1;
      const last = text.slice(colon).trim();
      const name = last.slice(0, last.indexOf(":"));
      const taken = text.split("; ").every((one) => ((box.style.cssText = one), box.style.length > 0)) ? 1 : 0;
      box.style.cssText = text;
      const names = /(^|; )font: /.test(text) ? FONT : [name];
      const style = getComputedStyle(box);
      const read = (n) => (n.startsWith("transform") ? box.computedStyleMap().get(n).toString() : style.getPropertyValue(n));
      let values = names.map((n) => `${n}: ${read(n)}`);
      if (/^width: [\d.e+-]+vw$/.test(text)) {
        measured.style.width = text.slice(7);
        values = [`width: ${measured.getBoundingClientRect().width}px`];
      }
      return [w, h, text, taken, values.join("; ")].join("\t");
    });
  }, cases.filter((one) => one[0] === w && one[1] === h)));
  await page.close();
}
await browser.close();
console.log([...new Set(lines)].join("\n"));

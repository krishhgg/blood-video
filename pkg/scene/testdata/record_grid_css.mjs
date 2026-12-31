// Records what Chromium makes of the values of a grid, for grid_css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_grid_css.mjs > pkg/scene/testdata/grid-css.tsv
//
// Each line has a property, a value, 1 if Chromium takes the value or 0 if not, and then the computed value of each
// property that it stands for. The values are put together from pieces, with a fixed seed.
import { launch } from "../../../tools/reference/lib/browser.mjs";
let state = 20261230;
const next = () => { state = (state + 0x6d2b79f5) >>> 0; let t = Math.imul(state ^ (state >>> 15), state | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (least, most, make, between) => Array.from({ length: least + Math.floor(next() * (most - least + 1)) }, make).join(between);
const breadth = () => pick(["1fr", "2.5fr", "0fr", "-1fr", ".5FR", "10px", "0", "-3px", "20%", "1.5em", "2rem", "auto", "AUTO", "min-content", "max-content", "5", "none", "fit-content(20px)", "nonsense"]);
const track = () => (next() < 0.35 ? `minmax(${breadth()}, ${breadth()})` : breadth());
const repeat = () => `repeat(${pick(["1", "2", "3", "12", "0", "-1", "2.0", "1.5", "auto-fill", "auto-fit"])}, ${some(1, 2, track, " ")})`;
const tracks = () => pick([() => "none", () => track(), () => some(1, 4, () => (next() < 0.3 ? repeat() : track()), " "), repeat, () => `[a] ${track()}`, () => "subgrid", () => "masonry", () => `${track()}, ${track()}`])();
const line = () => pick(["auto", "1", "2", "3", "-1", "-2", "0", "+2", "1.5", "2.0", "span 2", "SPAN 3", "2 span", "span", "span 0", "span -1", "span auto", "a", "span a", "a 2"]);
const lines = (most) => some(1, most, line, pick([" / ", " / ", "/", " "]));
const word = () => pick(["normal", "stretch", "start", "end", "center", "flex-start", "flex-end", "self-start", "self-end", "left", "right", "baseline", "auto", "space-between", "space-around", "space-evenly", "legacy", "safe center", "none", "Center"]);
const words = () => some(1, 2, word, " ");
const kinds = {
  "grid-template-columns": [tracks, ["grid-template-columns"]], "grid-template-rows": [tracks, ["grid-template-rows"]],
  "grid-auto-columns": [tracks, ["grid-auto-columns"]], "grid-auto-rows": [tracks, ["grid-auto-rows"]],
  "grid-auto-flow": [() => pick(["row", "column", "dense", "row dense", "ROW", "none"]), ["grid-auto-flow"]],
  "grid-column": [() => lines(3), ["grid-column-start", "grid-column-end"]], "grid-row": [() => lines(3), ["grid-row-start", "grid-row-end"]],
  "grid-column-start": [line, ["grid-column-start"]], "grid-row-end": [line, ["grid-row-end"]],
  "grid-area": [() => lines(5), ["grid-row-start", "grid-column-start", "grid-row-end", "grid-column-end"]],
  "justify-items": [words, ["justify-items"]], "justify-self": [words, ["justify-self"]],
  "place-items": [words, ["align-items", "justify-items"]], "place-self": [words, ["align-self", "justify-self"]],
  "place-content": [words, ["align-content", "justify-content"]],
  display: [() => pick(["grid", "inline-grid", "GRID", "grid-lanes", "inline grid"]), ["display"]],
};
const seen = new Set(), list = [];
for (const [name, [make]] of Object.entries(kinds)) for (let n = 0; n < (name.includes("template") || name.includes("auto-") ? 160 : 90); n++) {
  const value = make();
  if (!seen.has(`${name}\t${value}`)) { seen.add(`${name}\t${value}`); list.push([name, value, kinds[name][1]]); }
}
const browser = await launch();
const page = await browser.newPage();
const got = await page.evaluate((list) => list.map(([name, value, parts]) => {
  // An element that is not drawn keeps the tracks as they are written.
  document.body.innerHTML = '<div style="display: none"><div style="font-size: 16px"></div></div>';
  const e = document.body.firstChild.firstChild;
  e.style.setProperty(name, value);
  const taken = e.style.getPropertyValue(name) !== "", style = getComputedStyle(e);
  return [name, value, taken ? 1 : 0, ...(taken ? parts.map((p) => `${p}: ${style.getPropertyValue(p)}`) : [])].join("\t");
}), list);
await browser.close();
console.log(got.join("\n"));

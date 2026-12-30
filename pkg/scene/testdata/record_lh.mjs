// Records what the unit `lh` is in Chromium, for line_unit_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_lh.mjs > pkg/scene/testdata/lh.tsv
//
// Each line has the style of the parent, the style of the element, a property and its computed value.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const cases = [];
const add = (parent, own, property) => cases.push([parent, own, property]);
const big = "font-size: 20px; line-height: 3";
for (const own of ["font-size: 10px; line-height: 1.5; height: 2lh", "height: 2lh; line-height: 17px", "font-size: 10px; line-height: 150%; height: 2lh", "font-size: 10px; height: 1lh", "line-height: 2lh; height: 1lh", "font-size: .5lh; line-height: 2; height: 1lh", "line-height: 17px; height: calc(1lh + 3px)", "line-height: 0; height: 1lh", "font: 10px/2lh serif; height: 1lh", "height: 1LH; line-height: 1.25"]) for (const parent of [big, "font-size: 20px; line-height: 3em"]) add(parent, own, "height");
add(big, "font-size: .5lh", "font-size");
// The letter spacing is not cut to 1/64 px, so it shows how the unit is rounded.
let seed = 11;
const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
for (let i = 0; i < 300; i++) {
  const size = [10, 14, 16, 18, 13.3, 17.77, 33.3333, 56, Math.round(next() * 6000) / 100 + 6][i % 9];
  const n = Math.round(next() * 250) / 100 + 0.5;
  const line = [`${n}`, `${n}px`, `${Math.round(n * 100)}%`, `${n}em`][i % 4];
  const times = [1, 0.5, 2, 1.25, 3, -1][i % 6];
  const own = `font-size: ${size}px; line-height: ${line}; letter-spacing: ${times}lh; width: ${Math.abs(times)}lh`;
  add("", own, "letter-spacing");
  add("", own, "width");
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent('<!doctype html><html lang="en"><body></body></html>');
const lines = await page.evaluate((cases) => cases.map(([parent, own, property]) => {
  document.body.innerHTML = `<div style="${parent}"><div style="${own}"></div></div>`;
  return [parent, own, property, getComputedStyle(document.body.firstChild.firstChild).getPropertyValue(property)].join("\t");
}), cases);
await browser.close();
console.log(lines.join("\n"));

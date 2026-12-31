// Records how high Chromium makes a line whose `line-height` is a number, for text_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_line_heights.mjs > pkg/scene/testdata/line-heights.tsv
//
// Each line has the number, the font size in px, and the height in 1/64 px. First come all numbers from 0.8 to 1.99
// with two digits at four sizes, then usual ones at usual sizes, then random ones. Then come numbers whose height is
// at a step of 1/64 px, or below it by a very small part, because the order of the 32-bit steps shows only there.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 1;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];

const cases = [];
for (let n = 80; n < 200; n++) for (const size of [25, 50, 75, 100]) cases.push([String(n / 100), size]);
for (let n = 100; n <= 200; n += 5) for (const size of [12, 13.3, 14, 15, 16, 18, 20, 22, 24, 28, 30, 32, 36, 40, 42, 48, 56, 60, 64, 72, 80, 96, 120, 160, 200]) cases.push([String(n / 100), size]);
for (let n = 0; n < 300; n++) cases.push([(0.7 + 1.8 * next()).toFixed(pick([1, 2, 3])), pick([12, 13.3, 14, 16, 18.5, 20, 24, 33.7, 36, 48, 64, 110, 128, 160, 333.3])]);
cases.push(["0.9999998", 20], ["0", 20], ["100", 20], ["1.2", 0]);
for (let n = 0; n < 700; n++) {
  const size = pick([10, 13.3, 16, 18, 20, 24, 25, 27, 32, 33.7, 36, 45, 48, 50, 64, 72, 75, 80, 96, 100, 120, 200]);
  const units = Math.floor(size * 64 + 0.5);
  const height = Math.floor((0.7 + 1.8 * next()) * units);
  const below = pick([0, 1e-9, 3e-9, 1e-8, 2e-8, 3e-8, 4e-8, 5e-8, 6e-8, 8e-8, 1e-7, 1.5e-7, 2e-7, 3e-7, 5e-7, 1e-6, 3e-6, 1e-5]);
  cases.push([((height / units) * (1 - below)).toFixed(12), size]);
}
const browser = await launch();
const page = await browser.newPage();
await page.setContent("<body></body>");
const all = [...new Map(cases.map((one) => [one.join("\t"), one])).values()];
const lines = await page.evaluate((all) => all.map(([number, size]) => {
  document.body.innerHTML = `<div style="font-size: ${size}px; line-height: ${number}">x</div>`;
  return [number, size, document.body.firstChild.getBoundingClientRect().height * 64].join("\t");
}), all);
console.log(lines.join("\n"));
await browser.close();

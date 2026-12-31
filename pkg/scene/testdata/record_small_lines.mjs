// Records how high Chromium makes a line with a number for `line-height`, if the letters are smaller than 6 px, for
// text_tests.blood. Chromium draws none below 6 px if the size is only a share.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_small_lines.mjs > pkg/scene/testdata/small-lines.tsv
//
// Each line has the style of the outer element, that of the inner one, and the height of the inner one in 1/64 px.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 1;
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];

// Shares below 6 px, shares above it, and sizes that end the rule.
const SIZES = ["0.2em", "30%", "0.05em", "0.36em", "0.375em", "0.38em", "0.5em", "5px", "3.3px", "0.2rem", "calc(0.1em + 1px)", "calc(0.2em)"];
const numbers = ["0", "0.8", "1", "1.15", "1.2", "1.25", "1.333", "1.4", "1.5", "1.625", "1.75", "2", "2.5", "10"];
// Heights of a line with 6 px that end at a step of 1/64 px, or below it by a very small part.
for (let i = 0; i < 60; i++) numbers.push((((250 + pick(700)) / 384) * (1 - one([0, 1e-9, 1e-8, 3e-8, 6e-8, 1e-7, 3e-7, 1e-6, 1e-5]))).toFixed(12));

const cases = [];
for (const size of SIZES) for (const number of numbers) {
  cases.push(["", `font-size: ${size}; line-height: ${number}`]);
  // The number is inherited, and the size of the parent is small too.
  if (pick(4) === 0) cases.push([`font-size: ${one(SIZES)}; line-height: ${number}`, `font-size: ${one(["1em", "2em", "50%", size])}`]);
}
const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate((all) => all.map(([outer, inner]) => {
  document.body.innerHTML = `<div style="${outer}"><div style="${inner}">x</div></div>`;
  return [outer, inner, document.body.firstChild.firstChild.getBoundingClientRect().height * 64].join("\t");
}), cases);
console.log(lines.join("\n"));
await browser.close();

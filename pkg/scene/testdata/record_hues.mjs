// Records the numbers that Chromium itself has for a colour in another space, for color_tests.blood. They say how far its
// arithmetic is from the exact one.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_hues.mjs [seed] [share] > pkg/scene/testdata/hues.tsv
//
// Each line has a colour, and its numbers in oklch, lch, srgb and a98-rgb, from relative colours such as
// `oklch(from … l c h)`. A hue can be `none`: then it is a grey for Chromium. A share of 3 makes three times as many
// colours. The limits were made with 13,000 of them, from other seeds too.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = Number(process.argv[2] ?? 1);
const share = Number(process.argv[3] ?? 1);
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];
const hex = (...c) => `#${c.map((n) => Math.min(255, Math.max(0, n)).toString(16).padStart(2, "0")).join("")}`;
const number = (low, high) => String(Number((low + ((high - low) * pick(100001)) / 100000).toFixed(4)));

const cases = [];
for (let i = 0; i < 300 * share; i++) cases.push(hex(pick(256), pick(256), pick(256)));
// Close to a grey, and greys.
for (let i = 0; i < 300 * share; i++) { const g = pick(256); const by = one([1, 2, 4, 9]); cases.push(hex(g + pick(2 * by + 1) - by, g + pick(2 * by + 1) - by, g + pick(2 * by + 1) - by)); }
for (let g = 0; g < 256; g += 15) cases.push(hex(g, g, g));
const C = () => one([0.4, 0.1, 0.03, 0.01]);
for (let i = 0; i < 100 * share; i++) { const c = C(); cases.push(`oklab(${number(0, 1)} ${number(-c, c)} ${number(-c, c)})`); }
for (let i = 0; i < 100 * share; i++) { const c = C() * 300; cases.push(`lab(${number(0, 100)} ${number(-c, c)} ${number(-c, c)})`); }
const SPACES = ["srgb", "srgb-linear", "display-p3", "display-p3-linear", "a98-rgb", "prophoto-rgb", "rec2020", "xyz", "xyz-d50"];
for (const space of SPACES) for (const g of [0, 0.02, 0.1, 0.25, 0.4, 0.5, 0.7, 0.85, 1]) cases.push(`color(${space} ${g} ${g} ${g})`);
for (const l of [0, 10, 35, 50, 80, 100]) for (const n of [0, 0.001, 0.25]) cases.push(`lab(${l} ${n} 0)`, `oklab(${l / 100} 0 ${n / 250})`, `lch(${l} ${n} 40)`, `oklch(${l / 100} ${n / 250} 40)`, `hsl(20 ${n * 40}% ${l}%)`);
for (const space of SPACES) for (let i = 0; i < 27 * share; i++) {
  const g = pick(1001) / 1000; const by = one([1, 0.1, 0.01]); const n = () => Math.min(1, Math.max(0, g + ((pick(2001) - 1000) / 1000) * by)).toFixed(4);
  cases.push(`color(${space} ${n()} ${n()} ${n()})`);
}
const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate((all) => {
  const e = document.body.appendChild(document.createElement("div"));
  return all.map((color) => [color, ...["oklch|l c h", "lch|l c h", "color|r g b|srgb ", "color|r g b|a98-rgb "].map((to) => { const [name, letters, space = ""] = to.split("|"); e.style.color = ""; e.style.color = `${name}(from ${color} ${space}${letters})`; return getComputedStyle(e).color; })].join("\t"));
}, [...new Set(cases)]);
console.log(lines.join("\n"));
await browser.close();

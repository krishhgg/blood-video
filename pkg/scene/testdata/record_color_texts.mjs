// Records how `getComputedStyle` writes a background-color, for computed_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_color_texts.mjs > pkg/scene/testdata/color-texts.tsv
//
// Each line has a group, a colour as it is written, and the answer. The text colour of the element is rgb(1, 2, 3).
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 5;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const number = (low, high, digits) => Number((low + (high - low) * random()).toFixed(digits));
const digits = (most) => Math.floor(random() * (most + 1));
const cases = [];
const add = (group, ...texts) => { for (const text of texts) cases.push([group, text]); };
const many = (group, count, make) => { for (let i = 0; i < count; i++) add(group, make(i)); };

add("fixed", "red", "transparent", "#abc", "#11223380", "RebeccaPurple", "rgb(10% 20% 30%)", "rgb(1 2 3 / 0.25)", "rgb(1, 2, 3)", "rgba(1, 2, 3, 40%)", "rgb(300 -5 0)");
add("fixed", "hsl(120 100% 25%)", "hsl(120, 100%, 25%)", "hwb(0 0% 0%)", "hwb(40 70% 60%)", "oklch(.205 0 0)", "oklch(20.5% 0 0)", "oklch(0.5 50% 40deg / 50%)", "oklch(0.5 0.1 none)");
add("fixed", "oklch(0.5 0.1 400)", "oklch(0.5 0.1 -30)", "oklch(0.5 0.1 0.5turn)", "oklch(1.5 0.1 30)", "oklch(-1 0.1 30)", "oklch(0.5 -0.1 30)", "oklch(0.5 0.1 30 / none)", "oklch(0.5 0.1 30 / 2)", "oklch(0.5 0.1 30 / 0)");
// Ties at the sixth digit, and numbers at the ends.
add("border", "oklch(0.5 0.1 100.0625)", "oklch(0.5 0.1 100.1875)", "oklch(0.5 0.1 200.3125)", "oklch(0.5 0.1 300.4375)", "oklch(0.5 0.1 16.00390625)", "oklch(0.5 0.1 359.9999999)", "oklch(0.5 0.1 -0.00000001)", "oklch(0.5 0.1 30 / 0.99999999)");
add("border", "oklch(0.5 0.00001234567 30)", "oklch(0.5 0.000001234567 30)", "oklch(0.5 0.0000001 30)", "oklch(0.5 0.00000001234567 30)", "oklch(0.9999996 0.1 30)", "oklch(0.0999999999 0.1 30)");
// What the renderer has no text for.
add("refused", "currentcolor", "rgb(none 1 2)", "hsl(none 50% 50%)", "hwb(20 none 10%)", "oklab(0.5 0.1 -0.1)", "lab(50% 20 -30)", "lch(50 20 30)", "color(srgb 1 0.5 0)", "color-mix(in srgb, red, blue)", "color-mix(in oklab, red 0%, #000)", "oklch(from red l c h)", "rgb(from red r g b)", "oklch(calc(0.1 + 0.2) 0.1 30)");
many("alpha", 256, (i) => `#010203${i.toString(16).padStart(2, "0")}`);
many("rgb", 120, () => `rgb(${[0, 0, 0].map(() => number(0, 255, digits(2))).join(" ")} / ${number(0, 1, 1 + digits(5))})`);
many("hsl", 120, () => `hsl(${number(0, 359, digits(3))} ${number(0, 100, digits(3))}% ${number(0, 100, digits(3))}%)`);
many("hwb", 120, () => `hwb(${number(0, 359, digits(3))} ${number(0, 70, digits(3))}% ${number(0, 70, digits(3))}%)`);
many("oklch", 250, () => `oklch(${number(0, 1, digits(7))} ${number(0, 0.4, digits(7))} ${number(0, 359, digits(7))} / ${number(0, 1, digits(7))})`);
many("oklch in %", 100, () => `oklch(${number(0, 100, digits(7))}% ${number(0, 0.4, digits(7))} ${number(0, 359, digits(7))})`);
many("oklch with none", 60, () => `oklch(${[number(0, 1, 3), number(0, 0.4, 3), number(0, 359, 2)].map((n) => (random() < 0.4 ? "none" : n)).join(" ")} / ${random() < 0.3 ? "none" : number(0, 1, 3)})`);

const browser = await launch();
const page = await browser.newPage();
const answers = await page.evaluate((all) => {
  const e = document.body.appendChild(document.createElement("div"));
  e.style.color = "rgb(1, 2, 3)";
  return all.map(([, text]) => { e.style.backgroundColor = ""; e.style.backgroundColor = text; return e.style.backgroundColor === "" ? "not a colour" : getComputedStyle(e).backgroundColor; });
}, cases);
console.log(cases.map((c, i) => [...c, answers[i]].join("\t")).join("\n"));
await browser.close();

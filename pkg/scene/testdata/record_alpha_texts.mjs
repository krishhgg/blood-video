// Records which step of 255 an alpha with many digits becomes, for computed_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_alpha_texts.mjs > pkg/scene/testdata/alpha-texts.tsv
//
// Each line has a colour, the alpha of a pixel that a canvas fills with it, and what `getComputedStyle` gives for it as a background-color.
// The alphas lie close to a border between two steps, because only there the digits count.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 78;
const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
const forms = [(a) => `rgba(0, 0, 0, ${a})`, (a) => `rgb(0 0 0 / ${a})`, (a) => `hsla(0, 0%, 0%, ${a})`, (a) => `hsl(0 0% 0% / ${a})`, (a) => `hwb(0 0% 100% / ${a})`];
const colors = [];
for (const calc of [false, true]) for (const form of forms) for (const [unit, scale] of [["", 1], ["%", 100]]) {
  for (let i = 0; i < 100; ) {
    const border = (Math.floor(random() * 255) + 0.5) / 255;
    const away = random() < 0.1 ? 0 : (random() < 0.5 ? -1 : 1) * 10 ** -(5 + random() * 7);
    const alpha = (border + away) * scale;
    const text = random() < 0.5 ? String(alpha) : alpha.toFixed(3 + Math.floor(random() * 13));
    if (text.includes("e")) continue;
    colors.push(form(calc ? `calc(${text}${unit})` : text + unit));
    i++;
  }
}
const browser = await launch();
const page = await browser.newPage();
const answers = await page.evaluate((all) => {
  const element = document.body.appendChild(document.createElement("div"));
  const canvas = Object.assign(document.createElement("canvas"), { width: all.length, height: 1 });
  const context = canvas.getContext("2d");
  const texts = all.map((color, i) => {
    context.fillStyle = color;
    context.fillRect(i, 0, 1, 1);
    element.style.backgroundColor = color;
    return getComputedStyle(element).backgroundColor;
  });
  const { data } = context.getImageData(0, 0, all.length, 1);
  return texts.map((text, i) => [all[i], data[i * 4 + 3], text]);
}, colors);
console.log(answers.map((a) => a.join("\t")).join("\n"));
await browser.close();

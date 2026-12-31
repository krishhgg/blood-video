// Records which boxes with `overflow: auto` or `scroll` could scroll in Chromium, for scrolling_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_scrolling.mjs [seed] [count] [flat] > pkg/scene/testdata/scrolling.jsonl
//
// Each line has the HTML of a page, for each element with `overflow` whether its contents are wider and higher than the
// box, and the largest difference of a channel, of 255, to a new page with `overflow: hidden` in its place. The same page
// with a changed style can keep parts of the picture before. Playwright hides scroll bars, so a picture says nothing about them.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const [seed = "20261231", count = "400", flat = ""] = process.argv.slice(2);
let state = Number(seed);
const below = (n) => {
  state = Number((BigInt(state) * 48271n) % 2147483647n);
  return state % n;
};
const pick = (list) => list[below(list.length)];
const maybe = (n, text) => (below(n) === 0 ? text() : "");
const px = (most) => `${below(most + 1)}${pick(["", "", "", ".5", ".25"])}px`;
const color = () => `background-color: rgb(${below(256)}, ${below(256)}, ${below(256)})`;
const words = () => Array.from({ length: 1 + below(4) }, () => pick(["one", "frame", "of", "Video", "gy", "quick"])).join(" ");

const size = () => [maybe(2, () => `width: ${pick([px(120), "100%", "50%", "110%"])}`), maybe(2, () => `height: ${pick([px(60), "100%", "50%"])}`)];
// With `flat`, every third part has something in it, but no height or no width.
const child = (depth) => {
  if (flat && below(3) === 0) {
    const own = [color(), "flex-shrink: 0", ...pick([[`width: ${px(150)}`, "height: 0"], [`width: ${px(150)}`, "height: 0"], ["width: 0", `height: ${px(60)}`]]), maybe(3, () => `margin: ${px(30)} ${px(30)}`)];
    own.push(maybe(4, () => `position: absolute; ${pick(["left", "right"])}: ${pick(["", "-"])}${px(20)}; ${pick(["top", "bottom"])}: ${pick(["", "-"])}${px(20)}`), maybe(5, () => `position: relative; ${pick(["left", "top"])}: ${pick(["", "-"])}${px(30)}`));
    own.push(maybe(3, () => `transform: ${pick(["translate(4px, -3px)", "scale(1.2)", "rotate(20deg)", "rotate(-10deg)"])}`), maybe(8, () => "overflow: hidden"));
    return html(own, pick([words, words, () => (depth > 0 ? children(depth - 1) : words()), () => html([color(), `width: ${px(20)}`, `height: ${px(20)}`], ""), () => ""])());
  }
  const own = [color(), "flex-shrink: 0", ...size(), maybe(4, () => `margin: ${px(8)} ${px(8)}`), maybe(6, () => `margin-top: -${px(9)}`), maybe(5, () => `padding: ${px(9)}`)];
  own.push(maybe(5, () => `position: absolute; ${pick(["left", "right"])}: ${pick(["", "-"])}${px(20)}; ${pick(["top", "bottom"])}: ${pick(["", "-"])}${px(20)}`));
  own.push(maybe(6, () => `position: relative; ${pick(["left", "top", "right", "bottom"])}: ${pick(["", "-"])}${px(30)}`));
  own.push(maybe(6, () => `transform: ${pick(["translate(4px, -3px)", "scale(1.2)", "scale(0.7)", "rotate(20deg)", "translateX(-50%)"])}`));
  own.push(maybe(6, () => "overflow: hidden"), maybe(6, () => "display: flex"));
  return html(own, below(3) === 0 || depth === 0 ? (below(2) === 0 ? words() : "") : children(depth - 1));
};
const children = (depth) => Array.from({ length: 1 + below(3) }, () => child(depth)).join("");
const html = (own, inside) => `<div style="${own.filter((s) => s !== "").join("; ")}">${inside}</div>`;
const box = () => {
  const own = [color(), `width: ${40 + below(160)}px`, maybe(2, () => `height: ${20 + below(90)}px`), maybe(3, () => `padding: ${px(12)}`), maybe(4, () => `border: ${1 + below(3)}px solid #000`), maybe(3, () => "position: relative")];
  own.push(maybe(3, () => `display: flex; flex-direction: ${pick(["row", "column", "row-reverse", "column-reverse"])}${maybe(2, () => `; flex-wrap: ${pick(["wrap", "wrap-reverse"])}`)}${maybe(3, () => `; align-items: ${pick(["center", "flex-start", "flex-end"])}`)}${maybe(3, () => `; justify-content: ${pick(["center", "flex-end"])}`)}`));
  own.push(pick(["overflow: auto", "overflow: auto", "overflow-y: auto", "overflow-x: auto", "overflow-x: hidden", "overflow-y: hidden", "overflow: auto hidden", "overflow: scroll", "overflow: scroll", "overflow-x: scroll", "overflow: hidden scroll"]), maybe(4, () => `line-height: ${pick(["1", "0.8", "1.5"])}`), maybe(5, () => "white-space: nowrap"));
  return html(own, below(4) === 0 ? words() : children(1 + below(2)));
};

const font = readFileSync(new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url)).toString("base64");
const browser = await launch();
const draw = async (inside, isHidden) => {
  const page = await browser.newPage({ viewport: { width: 240, height: 160 } });
  await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Poppins; src: url(data:font/ttf;base64,${font}) } body { margin: 0; font: 12px Poppins } ${isHidden ? "body > div { overflow: hidden !important }" : ""}</style><body>${inside}</body></html>`);
  await page.evaluate(() => document.fonts.ready);
  const { data } = PNG.sync.read(await page.screenshot());
  const scrolls = await page.evaluate(() => {
    const e = document.body.firstElementChild;
    return [e.scrollWidth > e.clientWidth, e.scrollHeight > e.clientHeight];
  });
  await page.close();
  return { data, scrolls };
};
const pages = Array.from({ length: Number(count) }, box);
const lines = [];
let next = 0;
await Promise.all([0, 1, 2, 3].map(async () => {
  while (next < pages.length) {
    const i = next++;
    const [one, two] = [await draw(pages[i], false), await draw(pages[i], true)];
    let most = 0;
    for (let k = 0; k < one.data.length; k++) most = Math.max(most, Math.abs(one.data[k] - two.data[k]));
    lines[i] = JSON.stringify({ html: pages[i], scrolls: one.scrolls, most });
  }
}));
console.log(lines.join("\n"));
await browser.close();

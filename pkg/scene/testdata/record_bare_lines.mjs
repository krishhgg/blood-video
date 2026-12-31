// Records lines that have nothing but inline elements without text, such as the cursor `<span style="border-right: 3px solid"></span>`,
// for page_tests.blood. Each layout is a line of HTML and a line with the boxes of all its elements in 1/64 px ("-" for none).
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_bare_lines.mjs 77 400 > pkg/scene/testdata/bare-lines.txt
//
// The last two layouts in the file are from a longer run with the seed 901.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(resolve("tools/reference/package.json"))("playwright");

let state = Number(process.argv[2] ?? 1);
const count = Number(process.argv[3] ?? 600);
const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (p) => next() < p;
const length = () => pick(["1px", "2px", "3px", "5px", "0.5px", "7.3px", "12px", "0.2em", "0"]);
const SIDES = ["left", "right", "top", "bottom"];

/** What is around an element, and its own text style. */
function frame() {
  const own = [];
  for (let n = pick([0, 1, 1, 1, 2, 3]); n > 0; n--) {
    const side = pick(["left", "right", "right", "left", ...SIDES]);
    own.push(pick([() => `border-${side}: ${pick(["1px", "2px", "3px", "0"])} solid #000`, () => `padding-${side}: ${length()}`, () => `margin-${side}: ${length()}`])());
  }
  if (some(0.25)) own.push(`font-size: ${pick(["10px", "24px", "1.5em"])}`);
  if (some(0.15)) own.push(`line-height: ${pick(["1", "2", "40px", "normal"])}`);
  if (some(0.1)) own.push("font-family: 'PT Serif'");
  if (some(0.15)) own.push("opacity: 0.5");
  return own.join("; ");
}
const bare = (depth) => `<span style="${frame()}">${depth > 0 && some(0.35) ? bare(depth - 1) : ""}</span>`;
const bares = () => Array.from({ length: pick([1, 1, 1, 2, 3]) }, () => bare(2)).join("");

function layout() {
  const keeps = some(0.5), style = ["font-family: Poppins", `font-size: ${pick([16, 20, 34])}px`];
  if (some(0.7)) style.push(`line-height: ${pick(["1", "1.2", "1.6", "30px"])}`);
  if (keeps) style.push(`white-space: ${pick(["pre", "pre-wrap"])}`);
  if (some(0.3)) style.push(`text-align: ${pick(["center", "right"])}`);
  if (some(0.2)) style.push(`padding: ${pick(["10px", "3px 7px"])}`);
  if (some(0.3)) style.push("margin: 8px 0");
  // A line of its own, or one after a forced break, whose element can start on the line before.
  const start = pick(["", "", "", "AV<br>", "AV<br>", keeps ? "AV\n" : "", `<span style="${frame()}">AV<br>${some(0.5) ? bare(0) : ""}</span>`]);
  const lines = start + bares() + (some(0.08) ? "<br>" : "");
  const block = '<div style="height: 9px; margin: 5px 0"></div>';
  // In a block between others, as wide as its contents, or an item.
  const inner = pick([
    () => `<div style="${style.join("; ")}">${lines}</div>`,
    () => `<div style="${style.join("; ")}">${some(0.5) ? block : "<div>AV</div>"}${lines}${some(0.5) ? block : ""}</div>`,
    () => `<div style="${style.join("; ")}; position: absolute; left: 20px; top: 5px">${lines}</div>`,
    () => `<div style="display: flex; align-items: ${pick(["center", "baseline", "stretch"])}"><div style="${style.join("; ")}">${lines}</div><div style="font: 16px Poppins">AV</div></div>`,
  ])();
  return `<div style="position: relative; width: 640px; height: 360px">${some(0.5) ? block : ""}${inner}${some(0.7) ? block : ""}</div>`;
}

const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const face = (family, weight, file) => `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${file}.ttf`).toString("base64")})}`;
await page.setContent(`<!doctype html><style>${face("Poppins", 400, "poppins/Poppins-Regular")}${face("PT Serif", 400, "ptserif/PT_Serif-Web-Regular")}body{margin:0}*{box-sizing:border-box}</style><body></body>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const pages = Array.from({ length: count }, layout);
const boxes = await page.evaluate((pages) => pages.map((html) => {
  document.body.innerHTML = html;
  return [...document.body.querySelectorAll("*")].filter((e) => e.tagName !== "BR").map((e) => {
    if (e.getClientRects().length === 0) return "-";
    const b = e.getBoundingClientRect();
    return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(",");
  }).join(" ");
}), pages);
await browser.close();
console.log(pages.flatMap((html, i) => [html.replaceAll("\n", "&#10;"), boxes[i]]).join("\n"));

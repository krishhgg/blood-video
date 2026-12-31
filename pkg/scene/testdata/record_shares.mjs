// Records heights and insets in % on what is in the lines of a box, beside blocks and alone, for page_tests.blood.
// Each layout is a line of HTML and a line with the boxes of all its elements in 1/64 px ("-" for none).
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_shares.mjs images 5 300 > pkg/scene/testdata/shares-images.txt
//   node pkg/scene/testdata/record_shares.mjs inline 6 300 > pkg/scene/testdata/shares-inline.txt
//
// "images" has only images and absolute boxes in the lines, "inline" also elements with `position: relative`. "blocks"
// adds `inline-block`. The numbers are the seed and the number of layouts.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(resolve("tools/reference/package.json"))("playwright");

const kind = process.argv[2] ?? "images";
let state = Number(process.argv[3] ?? 1);
const count = Number(process.argv[4] ?? 300);
const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (p) => next() < p;
const share = () => pick(["50%", "25%", "100%", "33.3%", "10%"]);
const inset = () => pick([() => `top: ${share()}`, () => `top: ${share()}`, () => `bottom: ${share()}`, () => `top: -${share()}`, () => `top: ${share()}; left: 10%`])();

const height = () => pick([() => `height: ${share()}`, () => `height: ${share()}`, () => `max-height: ${share()}`, () => `min-height: ${share()}`, () => `height: ${share()}; width: 30px`, () => `height: 40px; max-height: ${share()}`, () => "width: 40px"])();
const picture = () => `<img src="lantern.png" style="${[some(0.7) ? height() : "width: 20px; height: 20px", ...(some(0.4) ? [`position: relative; ${inset()}`] : []), ...(some(0.2) ? [`vertical-align: ${pick(["top", "middle", "bottom"])}`] : [])].join("; ")}">`;
const apart = () => `<div style="position: absolute; left: 5px; width: 10px; ${pick([() => `top: ${share()}; height: 10px`, () => `height: ${share()}`, () => `bottom: ${share()}; height: ${share()}`])()}"></div>`;
const words = () => pick(["AV", "to AV ", " it"]);
const moved = (depth) => `<span style="position: relative; ${inset()}">${pick([words, picture, () => (depth > 0 ? moved(depth - 1) : words())])()}</span>`;
const small = () => `<div style="display: inline-block; width: 30px; ${height()}">${pick(["", "AV", '<div style="height: 50%"></div>', '<div style="height: 9px"></div>AV <img src="lantern.png" style="height: 50%">'])}</div>`;

const inline = { images: [picture, picture, words, apart], inline: [picture, words, moved, moved, moved, apart], blocks: [picture, moved, small, small, words] }[kind];
const line = () => Array.from({ length: pick([1, 1, 2, 3]) }, () => (some(0.02) ? words() : pick(inline)(1))).join("");
const block = () => pick(['<div style="height: 10px"></div>', '<div style="height: 10px"></div>', `<div style="height: ${share()}"></div>`, '<div style="margin: 5px 0">AV</div>', `<div style="position: relative; ${inset()}">AV</div>`]);

/** Lines alone, or lines and blocks in turn. */
const contents = () => pick([line, () => block() + line(), () => block() + line(), () => line() + block(), () => block() + line() + block() + line()])();
const size = () => pick(["height: 100px", "height: 100px", "height: 100px", "height: 50%", "height: 80%; padding: 7px 3px", "min-height: 100px", "max-height: 60px", "height: 90px; max-height: 50%", ""]);
const box = (style) => `<div style="${[style, some(0.3) ? "position: relative" : "", some(0.2) ? "line-height: 30px" : ""].filter(Boolean).join("; ")}">${contents()}</div>`;

function layout() {
  const inner = pick([
    () => box(`width: 200px; ${size()}`),
    () => box(`width: 200px; ${size()}`),
    () => box(size()),
    // As wide as the contents.
    () => box(`position: absolute; left: 20px; top: 5px; ${size()}`),
    () => box("position: absolute; left: 20px; top: 5px; bottom: 90px"),
    () => `<div style="width: 300px; ${size()}">${box(size())}</div>`,
    // Items, set and stretched.
    () => `<div style="display: flex; ${size()}">${box(some(0.5) ? size() : "")}${box("width: 50px")}</div>`,
    () => `<div style="display: flex; flex-direction: column; ${size()}">${box("flex: 1")}${box(some(0.5) ? size() : "height: 20px")}</div>`,
  ])();
  return `<div style="position: relative; width: 640px; height: 360px; font: 16px Poppins">${inner}</div>`.replace("font: 16px Poppins", "font-family: Poppins; font-size: 16px");
}

const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const font = readFileSync("fixtures/fonts/poppins/Poppins-Regular.ttf").toString("base64");
await page.setContent(`<!doctype html><style>@font-face{font-family:Poppins;src:url(data:font/ttf;base64,${font})}body{margin:0}</style><body></body>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const picked = `data:image/png;base64,${readFileSync("fixtures/layout/lantern.png").toString("base64")}`;
await page.evaluate(async (src) => { window.kept = new Image(); window.kept.src = src; await window.kept.decode(); }, picked);
const pages = Array.from({ length: count }, layout);
for (let i = 0; i < count; i += 100) {
  const boxes = await page.evaluate(async ([pages, src]) => {
    const out = [];
    for (const html of pages) {
      document.body.innerHTML = html.replaceAll("lantern.png", src);
      await Promise.all([...document.images].map((i) => i.decode()));
      out.push([...document.body.querySelectorAll("*")].map((e) => {
        if (e.getClientRects().length === 0) return "-";
        const b = e.getBoundingClientRect();
        return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(",");
      }).join(" "));
    }
    return out;
  }, [pages.slice(i, i + 100), picked]);
  console.log(boxes.map((b, k) => `${pages[i + k]}\n${b}`).join("\n"));
}
await browser.close();

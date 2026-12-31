// Records `aspect-ratio` on what is in the lines of a box: `inline-block`, `inline-flex` and plain inline elements, on which it does
// nothing. For page_tests.blood. Each layout is a line of HTML and a line with the boxes of all its elements in 1/64 px ("-" for none).
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_line_ratios.mjs 5 300 > pkg/scene/testdata/line-ratios.txt
//
// The numbers are the seed and the number of layouts. The first layout is that of a picture of a browser window.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(resolve("tools/reference/package.json"))("playwright");

let state = Number(process.argv[2] ?? 1);
const count = Number(process.argv[3] ?? 300);
const next = () => (state = (state * 48271) % 2147483647) / 2147483647;
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (p) => next() < p;
const size = () => pick(["30px", "60px", "100px", "33.3%", "50%", "100%", "7.7px", "0"]);

const words = () => pick(["AV", "to AV ", " it", "to AV it to AV it to AV"]);
const picture = () => `<img src="lantern.png" style="${pick(["height: 50%", "width: 100%", "width: 20px; height: 20px", "width: 100%; height: 100%"])}">`;
const inner = () => pick(["", "", "AV", words(), '<div style="height: 9px"></div>', '<div style="height: 50%"></div>', '<div style="width: 45px; height: 70px"></div>', picture(), '<div style="position: absolute; left: 10%; top: 20%; width: 50%; height: 50%"></div>', '<div style="position: absolute; left: 0; top: 0; right: 0; bottom: 0"></div>', '<div style="flex: 1">AV</div><div style="width: 9px"></div>']);
function ratio(display) {
  const own = [`display: ${display}`, `aspect-ratio: ${pick(["1", "16/9", "2/3", "1203/753", "3", "0.4", "auto"])}`];
  if (some(0.6)) own.push(`width: ${size()}`);
  if (some(0.25)) own.push(`height: ${size()}`);
  if (some(0.12)) own.push(`max-width: ${size()}`);
  if (some(0.12)) own.push(`min-width: ${size()}`);
  if (some(0.12)) own.push(`max-height: ${size()}`);
  if (some(0.12)) own.push(`min-height: ${size()}`);
  if (some(0.2)) own.push(`padding: ${pick(["3px 9px", "5%", "4px"])}`);
  if (some(0.15)) own.push("border: 2px solid #000");
  if (some(0.15)) own.push("margin: 3px 5px");
  if (some(0.3)) own.push("box-sizing: border-box");
  if (some(0.2)) own.push("overflow: hidden");
  if (some(0.4)) own.push("position: relative");
  if (some(0.4)) own.push(`vertical-align: ${pick(["middle", "top", "bottom", "text-bottom"])}`);
  if (some(0.3)) own.push(`line-height: ${pick(["1", "0", "30px"])}`);
  if (display === "inline-flex") own.push(...(some(0.3) ? ["flex-direction: column"] : []), ...(some(0.4) ? [`align-items: ${pick(["center", "flex-start"])}`] : []));
  return `<div style="${own.join("; ")}">${inner()}</div>`;
}
const plain = () => `<span style="aspect-ratio: ${pick(["1", "16/9", "0.4"])}${some(0.3) ? "; padding: 0 3px" : ""}">${words()}</span>`;
const part = () => pick([() => ratio("inline-block"), () => ratio("inline-block"), () => ratio("inline-flex"), plain, words])();
const line = () => Array.from({ length: pick([1, 1, 1, 2, 3]) }, part).join("");
const block = '<div style="height: 10px"></div>';
const box = (style) => `<div style="${[style, some(0.2) ? "text-align: center" : "", some(0.2) ? "line-height: 1" : ""].filter(Boolean).join("; ")}">${some(0.25) ? block : ""}${line()}${some(0.15) ? block : ""}</div>`;

const WINDOW = '<div style="position: relative; width: 640px; height: 360px; font-family: Poppins; font-size: 16px"><div style="display: flex; align-items: center; justify-content: center; padding: 40px"><div style="width: 1203px"><div style="position: relative; display: inline-block; width: 100%; vertical-align: middle; line-height: 1; aspect-ratio: 1203/753"><div style="position: absolute; overflow: hidden; left: 0.08%; top: 6.9%; width: 99.7%; height: 92.9%"></div></div></div></div></div>';
function layout() {
  const inside = pick([
    () => box("width: 200px"),
    () => box(`width: 200px; height: ${pick(["100px", "50%"])}`),
    () => box(""),
    // As wide as the contents.
    () => box("position: absolute; left: 20px; top: 5px"),
    () => box("position: absolute; left: 20px; top: 5px; height: 100px"),
    () => `<div style="display: flex">${box("")}${box("width: 50px")}</div>`,
    () => `<div style="display: flex; height: 90px">${box("flex: 1")}</div>`,
    () => `<div style="display: flex; flex-direction: column; height: 200px">${box("flex: 1")}${box("")}</div>`,
  ])();
  return `<div style="position: relative; width: 640px; height: 360px; font-family: Poppins; font-size: 16px">${inside}</div>`;
}

const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
const font = readFileSync("fixtures/fonts/poppins/Poppins-Regular.ttf").toString("base64");
await page.setContent(`<!doctype html><style>@font-face{font-family:Poppins;src:url(data:font/ttf;base64,${font})}body{margin:0}</style><body></body>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const picked = `data:image/png;base64,${readFileSync("fixtures/layout/lantern.png").toString("base64")}`;
await page.evaluate(async (src) => { window.kept = new Image(); window.kept.src = src; await window.kept.decode(); }, picked);
const pages = [WINDOW, ...Array.from({ length: count }, layout)];
for (let i = 0; i < pages.length; i += 100) {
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

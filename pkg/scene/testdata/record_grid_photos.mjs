// Records grids of items with images that are as large as the item, for grid_tests.blood. The first is that of a page of photos, whose
// items have `overflow: hidden`. Each has a line of HTML and a line with the boxes of all its elements in 1/64 px.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_grid_photos.mjs 47 300 > pkg/scene/testdata/grid-photos.txt
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const { chromium } = createRequire(resolve("tools/reference/package.json"))("playwright");
let state = Number(process.argv[2] ?? 1);
const count = Number(process.argv[3] ?? 300);
const next = () => (state = (state * 48271) % 2147483647) / 2147483647, pick = (l) => l[Math.floor(next() * l.length)], some = (p) => next() < p;
const FILM = '<div style="position: absolute; top: 0; left: 0; right: 0; bottom: 0; width: 100%; height: 100%; padding: 13px; box-sizing: border-box; font-family: Poppins; display: grid; grid-template-columns: 2fr 1fr; grid-template-rows: 1fr 1fr; gap: 8px">' + '<figure style="margin: 0; position: relative; overflow: hidden; border-radius: 8px"><img src="../title-card/public/river.png" style="width: 100%; height: 100%"><figcaption style="position: absolute; left: 0; right: 0; bottom: 0; height: 20px"></figcaption></figure>'.repeat(4) + "</div>";
const image = () => `<img src="${pick(["lantern.png", "../title-card/public/river.png"])}" style="${pick(["width: 100%; height: 100%", "height: 100%", "height: 100%; width: 100%", "height: 100%; max-width: 100%", "height: 60%", "width: 100%", "max-height: 100%"])}${some(0.4) ? "; display: block" : ""}">`;
const item = () => {
  const s = [pick(["overflow: hidden", "overflow: hidden", "min-width: 0", "min-width: 30px", "", "overflow: hidden; min-height: 0", "min-width: 0; min-height: 0"])];
  if (some(0.25)) s.push(`padding: ${pick(["4px", "3px 9px"])}`);
  if (some(0.2)) s.push(`margin: ${pick(["3px", "0 5px"])}`);
  if (some(0.12)) s.push(`height: ${pick(["100%", "50%", "40px"])}`);
  if (some(0.12)) s.push(`width: ${pick(["100%", "50%", "70px"])}`);
  if (some(0.12)) s.push(`grid-column: span 2`);
  if (some(0.1)) s.push(`${pick(["align-self", "justify-self"])}: ${pick(["center", "start", "stretch"])}`);
  return `<figure style="${["margin: 0", ...s].filter(Boolean).join("; ")}">${some(0.85) ? image() : '<div style="width: 50px; height: 20px"></div>'}</figure>`;
};
const grid = () => `<div style="position: relative; width: 640px; height: 360px; font-family: Poppins"><div style="display: grid; ${pick(["position: absolute; inset: 0", "width: 400px; height: 300px", "width: 400px", "height: 200px", "width: 100%; height: 100%; padding: 10px", "position: absolute; left: 9px; top: 9px; height: 200px"])}; grid-template-columns: ${pick(["2fr 1fr", "1fr 1fr", "1fr", "3fr 1fr 2fr", "100px 1fr", "repeat(3, 1fr)", "minmax(40px, 1fr) 1fr", "auto 1fr"])}${some(0.7) ? `; grid-template-rows: ${pick(["1fr 1fr", "1fr", "auto 1fr", "80px 1fr"])}` : ""}${some(0.6) ? `; gap: ${pick(["8px", "5px 12px"])}` : ""}">${Array.from({ length: pick([1, 2, 3, 4]) }, item).join("")}</div></div>`;
const face = `@font-face{font-family:Poppins;src:url(data:font/ttf;base64,${readFileSync("fixtures/fonts/poppins/Poppins-Regular.ttf").toString("base64")})}`;
const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1"] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><style>body{margin:0}${face}</style><body></body>`);
await page.evaluate(() => document.fonts.load("16px Poppins"));
const data = Object.fromEntries([["lantern.png", "fixtures/layout/lantern.png"], ["../title-card/public/river.png", "fixtures/title-card/public/river.png"]].map(([k, f]) => [k, `data:image/png;base64,${readFileSync(f).toString("base64")}`]));
const pages = [FILM, ...Array.from({ length: count }, grid)];
for (const html of pages) {
  console.log(html);
  console.log(await page.evaluate(async ([html, data]) => {
    // The first layout already has the size of the images, as in a render.
    window.kept ??= await Promise.all(Object.values(data).map(async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; }));
    document.body.innerHTML = html.replace(/src="([^"]+)"/g, (_, k) => `src="${data[k]}"`);
    await Promise.all([...document.images].map((i) => i.decode()));
    return [...document.body.querySelectorAll("*")].map((e) => { if (!e.getClientRects().length) return "-"; const b = e.getBoundingClientRect(); return [b.x, b.y, b.width, b.height].map((v) => v * 64).join(","); }).join(" ");
  }, [html, data]));
}
await browser.close();

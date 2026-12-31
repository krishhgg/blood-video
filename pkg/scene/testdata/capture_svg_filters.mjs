// Records pages with `filter: url(#id)` on elements of HTML in Chromium, each also without the filter. Pages of our own, made from one number.
//
//   OUT=folder node pkg/scene/testdata/capture_svg_filters.mjs SEED COUNT [pages]
//
// With "pages" it only writes the HTML files, for drawing them.
//
// The line for a new set, written before it was recorded. It is judged once, on Linux x86-64:
//
// - The SSIM of every page is at least 0.985.
// - No pixel is more than 16 steps of 255 off, with two exceptions, whose pixels are counted and listed.
//   1. Content: the pixel is more than 16 steps off without the filter too. It is a miss if the filter makes it worse by more than 16 steps.
//   2. An edge that a threshold makes hard: the filter has a matrix that raises alpha at least tenfold or makes it from the colours, and in
//      Chromium's picture one of the eight pixels around it differs from it by more than 16 steps. It is a miss if more than 2 % of all pixels on
//      such edges of a page are more than 16 steps off.
// - A page that is refused by name is listed, and is not a miss.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs"; import { createRequire } from "node:module"; import { pathToFileURL } from "node:url";
const [seed, count, only] = [Number(process.argv[2]), Number(process.argv[3]), process.argv[4]];
const out = process.env.OUT ?? "out"; mkdirSync(out, { recursive: true });
let state = seed; const rnd = () => (state = (state * 48271) % 2147483647) / 2147483647; for (let i = 0; i < 9; i++) rnd();
const pick = (l) => l[Math.floor(rnd() * l.length)], num = (a, b, d = 0) => +(a + rnd() * (b - a)).toFixed(d);
const WORDS = ["Harbour", "Low tide", "Forty boats", "Ferry", "Salt"], COLORS = ["#9e7aff", "#fe8bbb", "#ffbd7a", "#2f6f7a", "#d8595e", "#1b4d5c", "#0a0a0a", "#f4efe6"], GROUNDS = ["#0b1f24", "#f6f1e7", "#ffffff", "#000000", "#7a8c91"];
const text = (size, more = "") => `<div style="font-family: 'Poppins'; font-weight: 700; font-size: ${size}px; line-height: ${Math.round(size * 1.4)}px; text-align: center; white-space: nowrap; color: ${pick(COLORS)}${more}">${pick(WORDS)}</div>`;
const photo = (w, r) => `<img src="photo.png" style="display: block; width: ${w}px; height: ${Math.round(w * 2 / 3)}px; border-radius: ${r}px">`;
const box = (w, h, more = "") => `<div style="width: ${w}px; height: ${h}px; border-radius: ${pick([0, 6, 20])}px; background-color: ${pick(COLORS)}${more}"></div>`;
const blur = (v) => `<feGaussianBlur stdDeviation="${v}"></feGaussianBlur>`;
const matrix = (type, values, more = "") => `<feColorMatrix type="${type}"${values === undefined ? "" : ` values="${values}"`}${more}></feColorMatrix>`;
const HARD = () => { const k = pick([255, 255, 18, 30, 60]); return matrix("matrix", `1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 ${k} ${-Math.round(k * num(0.35, 0.6, 2))}`); };
const SOFT = () => pick([() => matrix("saturate", num(0, 2.2, 2)), () => matrix("hueRotate", num(-180, 360)), () => matrix("luminanceToAlpha"),
  () => matrix("matrix", [0, 1, 2].map((r) => [0, 1, 2].map((c) => num(r === c ? 0.4 : -0.3, r === c ? 1.1 : 0.4, 2)).concat(0, num(-0.1, 0.2, 2)).join(" ")).join(" ") + ` 0 0 0 ${num(0.4, 1, 2)} 0`)])();
const CSS = () => pick([() => `blur(${num(0.4, 4, 1)}px)`, () => `saturate(${num(0.2, 1.8, 1)})`, () => `brightness(${num(0.6, 1.3, 1)})`, () => `grayscale(${num(0.2, 1, 1)})`])();
const GLOW = () => blur(num(4, 22, pick([0, 1]))) + matrix("saturate", num(1, 2, 1), ' result="soft"') + `<feComposite in="SourceGraphic" in2="soft" operator="over"></feComposite>`;
const names = [], pages = {};
for (let i = 0; i < count; i++) {
  const kind = ["glow", "melt", "colours", "goo", "list"][i % 5], ground = pick(GROUNDS), srgb = kind === "glow" ? rnd() < 0.7 : kind === "melt" ? rnd() < 0.3 : rnd() < 0.5;
  let steps, inner, w, h, list = "url(#f)", region = "";
  if (kind === "glow") { steps = GLOW(); w = num(150, 300); h = Math.round(w * 2 / 3); inner = pick([() => photo(w, pick([0, 8, 14])), () => photo(w, pick([0, 8, 14])), () => box(w, h), () => text(num(34, 56))])(); region = pick(['x="-50%" y="-50%" width="200%" height="200%"', 'x="-100%" y="-100%" width="300%" height="300%"']); }
  if (kind === "melt") { const size = num(40, 72), f = num(0.05, 0.95, 3), color = pick(["#0a0a0a", "#0a0a0a", "#f4efe6", "#d8595e"]); w = 420; h = size; steps = pick([() => matrix("matrix", "1 0 0 0 0 0 1 0 0 0 0 0 1 0 0 0 0 0 255 -140", ' in="SourceGraphic"'), HARD])();
    const one = (t, g) => `<div style="position: absolute; left: 0; top: 0; width: 100%; font-family: 'Poppins'; font-weight: 700; font-size: ${size}px; line-height: ${size}px; text-align: center; color: ${color}; filter: blur(${Math.min(8 / g - 8, 100).toFixed(4)}px); opacity: ${(g ** 0.4 * 100).toFixed(4)}%">${t}</div>`;
    inner = one(pick(WORDS), 1 - f) + one(pick(WORDS), f); list = pick(["url(#f) blur(0.6px)", "url(#f) blur(0.6px)", "url(#f)", "url(#f) blur(1.5px)"]); }
  if (kind === "colours") { steps = SOFT() + pick(["", "", SOFT()]); w = num(150, 300); h = Math.round(w * 2 / 3); inner = pick([() => photo(w, pick([0, 14])), () => box(w, h), () => text(num(34, 56)), () => box(w, h, `; opacity: ${num(0.3, 0.9, 2)}`)])(); }
  if (kind === "goo") { w = 320; h = 160; steps = blur(num(3, 10)) + HARD() + pick(["", "", `<feComposite in="SourceGraphic" in2="g" operator="over"></feComposite>`]); if (steps.includes("feComposite")) steps = steps.replace(/(255|18|30|60) (-\d+)"/, '$1 $2" result="g"');
    const color = pick(COLORS); inner = [0, 1, 2].map(() => { const d = num(40, 90); return `<div style="position: absolute; left: ${num(20, 220, 1)}px; top: ${num(5, 65, 1)}px; width: ${d}px; height: ${d}px; border-radius: ${d / 2}px; background-color: ${color}"></div>`; }).join(""); region = 'x="-50%" y="-50%" width="200%" height="200%"'; }
  if (kind === "list") { steps = pick([SOFT, SOFT, () => blur(num(1, 6, 1)) + SOFT(), () => SOFT() + blur(num(1, 6, 1)), GLOW])(); w = num(150, 300); h = Math.round(w * 2 / 3); inner = pick([() => photo(w, 8), () => box(w, h), () => text(num(34, 56))])(); region = 'x="-60%" y="-60%" width="220%" height="220%"'; list = pick([() => `url(#f) ${CSS()}`, () => `url(#f) ${CSS()} ${CSS()}`, () => `${CSS()} url(#f)`, () => `${CSS()} url(#f) ${CSS()}`])(); }
  const between = rnd() < 0.5, x = Math.round((640 - w) / 2) + num(-30, 30, between ? 2 : 0), y = Math.round((360 - (h || 60)) / 2) + num(-20, 20, between ? 2 : 0), around = pick(["", "", "", "; transform: scale(1.25)", "; transform: scale(0.8)", "; opacity: 0.7"]);
  const name = `${kind}-${String(i).padStart(3, "0")}`; names.push(name);
  const size = kind === "melt" || kind === "goo" ? `width: ${w}px; height: ${h}px` : `width: ${w}px`;
  const page = (filter) => `<!doctype html>\n<html lang="en"><head><meta charset="utf-8" /><title>${name}</title><link rel="stylesheet" href="fonts.css" /></head><body>\n<div id="root" style="position: relative; width: 640px; height: 360px; background-color: ${ground}; overflow: hidden">`
    + `<svg width="0" height="0" style="position: absolute"><filter id="f" ${region}${srgb ? ' color-interpolation-filters="sRGB"' : ""}>${steps}</filter></svg><div style="position: absolute; left: ${x}px; top: ${y}px; ${size}${around}${filter}">${inner}</div></div>\n</body></html>\n`;
  pages[name] = page(`; filter: ${list}`); pages[`${name}-plain`] = page("");
}
for (const [n, html] of Object.entries(pages)) writeFileSync(`${out}/${n}.html`, html); writeFileSync(`${out}/names.txt`, Object.keys(pages).join("\n") + "\n");
if (only !== "pages") {
  const require = createRequire(pathToFileURL(process.cwd() + "/tools/reference/package.json")); const { chromium } = require("playwright");
  const font = readFileSync("fixtures/fonts/poppins/Poppins-Bold.ttf").toString("base64"), river = readFileSync("fixtures/title-card/public/river.png").toString("base64");
  const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] }), page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  for (const [n, html] of Object.entries(pages)) { await page.setContent(html.replace('<link rel="stylesheet" href="fonts.css" />', `<style>@font-face{font-family:Poppins;src:url(data:font/ttf;base64,${font});font-weight:700}body{margin:0}</style>`).replaceAll("photo.png", `data:image/png;base64,${river}`));
    await page.evaluate(async () => { await document.fonts.load("700 44px Poppins"); await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode())); }); writeFileSync(`${out}/${n}.png`, await page.screenshot()); }
  await browser.close(); }
console.log(names.length, "cases");

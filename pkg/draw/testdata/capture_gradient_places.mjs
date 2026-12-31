// Records gradients with a size and a place of their own in boxes between two pixels.
//
//   OUT=folder SEED=5151 COUNT=1600 node pkg/draw/testdata/capture_gradient_places.mjs
//
// It writes places.png with cells of 160 by 80 px, ten in a row, and places.tsv: which way, `left top width height` of the box in 1/64 px from the
// corner of its cell, the size and the place across and down, the angle, repeat or not, and whether it is clipped to a text. Such a cell has
// a second one in letters.png, with one colour in place of the gradient, which says what the letters cover.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");
const OUT = process.env.OUT ?? "pkg/draw/testdata", [W, H, N] = [160, 80, 10];
let seed = Number(process.env.SEED ?? 5151);
const below = (n) => Math.floor(((seed = (seed * 48271) % 2147483647) / 2147483647) * n), int = (a, b) => a + below(b - a + 1), pick = (l) => l[below(l.length)];
const COLORS = ["#ff0080", "#7928ca", "#0070f3", "#38bdf8", "#ff0080"];
const cells = Array.from({ length: Number(process.env.COUNT ?? 1600) }, (_, i) => {
  const way = ["across", "down", "both", "both"][i % 4], text = below(4) === 0, box = [64 * 6 + below(192), 64 * 6 + below(192), int(64 * 60, 64 * 145), int(64 * 24, 64 * 70)];
  const size = (whole) => pick(["200%", "200%", "300%", "150%", "100%", "auto", "50%", `${int(12, whole)}px`, `${int(12 * 64, 2 * whole * 64) / 64}px`]);
  const place = () => pick(["0%", "50%", "100%", "25%", "200%", "-100%", `${int(0, 1000) / 10}%`, `${int(0, 1000) / 10}%`, `${int(-40, 40)}px`, `${int(-40 * 64, 40 * 64) / 64}px`]);
  const across = way !== "down", down = way !== "across";
  return { way, box, size: [across ? size(100) : "auto", down ? size(50) : "auto"], place: [across ? place() : "0px", down ? place() : "0px"], angle: way === "across" ? 90 : way === "down" ? 180 : pick([135, 135, 45, 90, 180, int(1, 359)]), repeat: below(3) ? "repeat" : "no-repeat", text };
});
const css = (c, plain) => {
  const [l, t, w, h] = c.box.map((v) => v / 64);
  const look = `background-image:linear-gradient(${plain ? "#000,#000" : `${c.angle}deg,${COLORS}`});${plain ? "" : `background-size:${c.size.join(" ")};background-position:${c.place.join(" ")};background-repeat:${c.repeat};`}`;
  return `left:${l}px;top:${t}px;width:${w}px;height:${h}px;${look}${c.text ? `color:transparent;-webkit-background-clip:text;background-clip:text;font:${Math.round(h)}px/${h}px P` : ""}`;
};
const font = readFileSync("fixtures/fonts/poppins/Poppins-Bold.ttf").toString("base64"), rows = Math.ceil(cells.length / N), PER = 8;
const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: W * N, height: H * PER }, deviceScaleFactor: 1 });
mkdirSync(OUT, { recursive: true });
for (const [name, plain] of [["places", false], ["letters", true]]) {
  const sheet = new PNG({ width: W * N, height: H * rows });
  for (let r = 0; r < rows; r += PER) {
    const part = cells.slice(r * N, (r + PER) * N);
    await page.setContent(`<style>@font-face{font-family:P;src:url(data:font/ttf;base64,${font})}body{margin:0;background:#fff}section{position:absolute;width:${W}px;height:${H}px;overflow:hidden}div{position:absolute;white-space:pre}</style>${part.map((c, i) => `<section style="left:${(i % N) * W}px;top:${Math.floor(i / N) * H}px">${plain && !c.text ? "" : `<div style="${css(c, plain)}">${c.text ? "HMEB" : ""}</div>`}</section>`).join("")}`);
    await page.evaluate(async () => { await document.fonts.load("20px P"); await document.fonts.ready; });
    const shot = PNG.sync.read(await page.screenshot());
    PNG.bitblt(shot, sheet, 0, 0, W * N, Math.min(H * PER, sheet.height - r * H), 0, r * H);
  }
  writeFileSync(`${OUT}/${name}.png`, PNG.sync.write(sheet, { colorType: 2 }));
}
console.log(browser.version(), process.platform, process.arch, cells.length);
await browser.close();
writeFileSync(`${OUT}/places.tsv`, cells.map((c) => [c.way, c.box.join(" "), c.size.join(" "), c.place.join(" "), c.angle, c.repeat, c.text ? "text" : "box"].join("\t") + "\n").join(""));

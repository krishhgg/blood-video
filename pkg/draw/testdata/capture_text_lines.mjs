// Records letters with a line around them, `-webkit-text-stroke`, for pkg/draw. Run it from the root of the repository:
//   OUT=/tmp/out node pkg/draw/testdata/capture_text_lines.mjs [SEED [WIDTHS [stretch]]]
// Without a seed it records the cells of the tests, with one 240 random ones. WIDTHS are the widths of their lines, such as 0.25,0.5.
// With `stretch` every cell has another scale in x than in y.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
const require = createRequire(resolve("tools/reference/package.json"));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

// Every cell has its baseline in row 110, before the transform.
const [W, H, N, BASE] = [320, 160, 6, 110], OUT = process.env.OUT ?? "out";
const FACES = { Poppins: "poppins/Poppins-Regular", PoppinsBold: "poppins/Poppins-Bold", Serif: "ptserif/PT_Serif-Web-Regular", SerifBold: "ptserif/PT_Serif-Web-Bold" };
const NONE = "1,0,0,1,0,0";
const TEXTS = ["AMWg8&k", "vwyxz", "Stroke", "R4%Kj", "NOVA", "fil@QS", "Hello!"];

// Face, size, width, colour and alpha of the line, colour of the letters or "-", matrix, left edge, text.
const cases = [];
const seed = Number(process.argv[2] ?? 0);
if (seed) {
  let state = seed;
  const next = () => ((state = (Math.imul(state, 1103515245) + 12345) >>> 0) >>> 8) / 2 ** 24;
  const pick = (list) => list[Math.floor(next() * list.length)];
  const hex = () => Array.from({ length: 3 }, () => Math.floor(next() * 256).toString(16).padStart(2, "0")).join("");
  const stretch = process.argv[4] === "stretch";
  for (let i = 0; i < 240; i++) {
    const size = pick([16, 20, 24, 28, 32, 40, 48, 56, 64, 72, 80, 96, 120, 160, 200].slice(0, stretch ? 12 : 15));
    const width = pick(process.argv[3]?.split(",").map(Number) ?? [1, 1, 1.5, 2, 2, 3, 4, +(size * 0.04).toFixed(2), +(size * 0.08).toFixed(2), +(size * 0.16).toFixed(2)]);
    const s = 0.8 + next() * 0.4, t = (next() - 0.5) * 0.7, dx = Math.round(next() * 400) / 16, dy = Math.round(next() * 160) / 16 - 5;
    const m = pick(stretch ? [() => [0.4 + next() * 1.8, 0, 0, 0.4 + next() * 1.8, dx, dy]] : [
      () => [1, 0, 0, 1, 0, 0], () => [1, 0, 0, 1, dx, dy], () => [s, 0, 0, s, dx, dy], () => [s, 0, 0, s, dx, dy],
      () => [s * Math.cos(t), s * Math.sin(t), -s * Math.sin(t), s * Math.cos(t), dx + 20, dy], () => [1, 0, -Math.tan(t / 2), 1, dx + 20, dy],
    ])().map((v) => +v.toFixed(5)).join(",");
    const text = pick(TEXTS);
    cases.push([pick(Object.keys(FACES)), size, width, hex(), pick([1, 1, 1, 0.5, 0.7]), pick(["-", "-", hex()]), m, 8 + Math.floor(next() * 8) / 4, size >= 160 ? text.slice(0, 2) : size >= 72 ? text.slice(0, 4) : text]);
  }
} else {
  for (const [face, size, width] of [["Poppins", 16, 1], ["PoppinsBold", 24, 1], ["Serif", 32, 1], ["SerifBold", 48, 1], ["Poppins", 48, 2], ["PoppinsBold", 80, 4], ["Serif", 64, 3], ["SerifBold", 40, 2], ["Poppins", 24, 4], ["PoppinsBold", 40, 6.4], ["Serif", 120, 2], ["SerifBold", 200, 8]])
    for (const fill of ["-", "f0b428"]) cases.push([face, size, width, "14305a", 1, fill, NONE, 8, size >= 100 ? "Rg" : size >= 64 ? "AMg8" : "AMWg8&k"]);
  // Lines that are half clear, over each other and over the letters.
  for (const [size, width] of [[48, 2], [64, 8]]) for (const fill of ["-", "f0b428"]) cases.push(["PoppinsBold", size, width, "c02040", 0.5, fill, NONE, 8, "AVAw"]);
  // Light lines have another contrast.
  for (const [size, width] of [[32, 1], [64, 3]]) cases.push(["Poppins", size, width, "d8f0ff", 1, "14305a", NONE, 8, "Light"]);
  for (const [size, width] of [[32, 1], [48, 2.5], [72, 4]]) for (const m of ["0.8,0,0,0.8,3.3,4.7", "1.2,0,0,1.2,-4,-20.4", "0.98,0.17,-0.17,0.98,30,-9", "1,0,-0.17632698,1,24,0"]) cases.push(["PoppinsBold", size, width, "14305a", 1, "-", m, 8, size > 50 ? "AMg" : "AMWg8k"]);
}

const css = Object.entries(FACES).map(([name, file]) => `@font-face{font-family:'${name}';src:url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${file}.ttf`).toString("base64")})}`).join("");
const sheet = new PNG({ width: W * N, height: H * Math.ceil(cases.length / N) });
const browser = await chromium.launch({ headless: true, args: ["--font-render-hinting=none", "--force-device-scale-factor=1", "--force-color-profile=srgb", "--disable-lcd-text"] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
for (const [i, [face, size, width, ink, alpha, fill, m, x, text]] of cases.entries()) {
  const color = `rgba(${[0, 2, 4].map((k) => parseInt(ink.slice(k, k + 2), 16)).join(",")},${alpha})`;
  await page.setContent(`<style>${css}body{margin:0;background:#fff}div{position:absolute;white-space:pre}i{display:inline-block}</style>
<div style="left:0;top:0;${m === NONE ? "" : `transform-origin:0 0;transform:matrix(${m})`}"><div id="t" style="left:${x}px;top:0;font:${size}px/${size * 2}px '${face}';font-kerning:none;font-variant-ligatures:none;color:${fill === "-" ? "transparent" : `#${fill}`};-webkit-text-stroke:${width}px ${color}">${text.replace("&", "&amp;")}<i></i></div></div>`);
  const at = await page.evaluate(async ([f, base]) => {
    await document.fonts.load(`20px '${f}'`);
    await document.fonts.ready;
    const t = document.getElementById("t"), mark = t.querySelector("i");
    const from = mark.offsetTop + mark.offsetHeight;
    t.style.top = `${base - from}px`;
    return t.offsetTop + mark.offsetTop + mark.offsetHeight;
  }, [face, BASE]);
  if (at !== BASE) throw new Error(`cell ${i}: the baseline is in row ${at}`);
  PNG.bitblt(PNG.sync.read(await page.screenshot()), sheet, 0, 0, W, H, (i % N) * W, Math.floor(i / N) * H);
}
await browser.close();
mkdirSync(OUT, { recursive: true });
const name = `${OUT}/text_lines${seed ? `-${seed}` : ""}`;
writeFileSync(`${name}.png`, PNG.sync.write(sheet, { colorType: 2, deflateLevel: 9 }));
writeFileSync(`${name}.tsv`, cases.map((c) => `${c.join("\t")}\n`).join(""));
console.log(cases.length);

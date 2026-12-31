// Records colour pictures in bold text, and pictures under `background-clip: text`. Usage: node capture_bold.mjs FONTS OUT
// FONTS has the files of pictures_font.py. fontconfig must know mixed.ttf and Poppins and no other font (FONTCONFIG_FILE).
// OUT gets bold.json (width and hash for each case and weight, and whether the picture has colours), clip.json, and the PNGs of the clip cases.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { environment, launch } from "../../../tools/reference/lib/browser.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");
const [fonts, out] = process.argv.slice(2);
mkdirSync(out, { recursive: true });
const face = (name, file) => `@font-face{font-family:${name};src:url(data:font/ttf;base64,${readFileSync(file).toString("base64")})}`;
const browser = await launch();
const page = await browser.newPage({ viewport: { width: 420, height: 230 }, deviceScaleFactor: 1 });
const poppins = new URL("../../../fixtures/fonts/poppins/Poppins-Regular.ttf", import.meta.url);
await page.setContent(`<!doctype html><html lang="en"><style>${["one", "off", "two", "mixed"].map((n) => face(n, `${fonts}/${n}.ttf`)).join("")}${face("Web", poppins)}body{margin:0;background:white}</style><div id="a"></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));

const draw = async (text, css) => {
  const width = await page.evaluate(async ([text, css]) => {
    const a = document.getElementById("a");
    a.textContent = text;
    a.style.cssText = `position:absolute;top:10px;white-space:nowrap;line-height:1.3;${css}`;
    await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
    return a.getBoundingClientRect().width;
  }, [text, css]);
  return { width, png: await page.screenshot() };
};
const hash = (png) => createHash("sha256").update(png).digest("hex");
const coloured = (png) => {
  const { data } = PNG.sync.read(png);
  for (let i = 0; i < data.length; i += 4) if (Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 8) return true;
  return false;
};

const SIZES = [12, 16, 20.3, 24, 32, 47, 64, 109, 140];
// The last two are fonts of the computer: by name, and found by Chrome because Poppins lacks the character.
const WAYS = { one: "one", off: "off", two: "two", mixed: "mixed", named: "'Pictures mixed'", fallback: "Web" };
const bold = [];
for (const [way, family] of [...Object.entries(WAYS), ["letters", "Web"]])
  for (const text of way === "letters" ? ["Hamburg"] : ["😀", "👋", "😀👋"])
    for (const size of way === "letters" ? SIZES.slice(0, 7) : SIZES)
      for (const place of [0, 0.3]) {
        const seen = {};
        for (const weight of [400, 500, 600, 700, 900]) {
          const { width, png } = await draw(text, `left:${10 + place}px;font-family:${family};font-size:${size}px;font-weight:${weight}`);
          seen[weight] = [width, hash(png)];
          if (weight === 400) seen.coloured = coloured(png);
        }
        bold.push({ way, text, size, place, seen });
      }
writeFileSync(`${out}/bold.json`, JSON.stringify({ environment: await environment(browser), bold }));

const PAPERS = { flat: "#3060e0", gradient: "linear-gradient(90deg,#ff2000,#10c040 50%,#2040ff)" };
const COLOURS = { transparent: "color:transparent", fill: "color:black;-webkit-text-fill-color:transparent", opaque: "color:black", half: "color:rgba(200,0,0,.5)" };
const clip = [];
for (const text of ["😀", "👋", "😀👋"])
  for (const size of [16, 20.3, 32, 47, 64, 109])
    for (const place of [0, 0.3]) {
      const at = `left:${10 + place}px;font-family:mixed;font-size:${size}px;`;
      const n = clip.length;
      const shots = { white: "color:black;outline:200px solid white;background:white", black: "color:black;outline:200px solid black;background:black" };
      for (const [paper, value] of Object.entries(PAPERS)) {
        shots[`${paper}-box`] = `color:transparent;background:${value}`;
        for (const [colour, css] of Object.entries(COLOURS)) shots[`${paper}-${colour}`] = `background:${value};-webkit-background-clip:text;background-clip:text;${css}`;
      }
      for (const [name, css] of Object.entries(shots)) writeFileSync(`${out}/${n}-${name}.png`, (await draw(text, at + css)).png);
      clip.push({ text, size, place });
    }
writeFileSync(`${out}/clip.json`, JSON.stringify(clip));
await browser.close();

// Records in which order Chromium paints the shadows of a text whose letters come from two font files, and what
// an element inside inherits of a shadow, for `Painter.text_shadows`.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_shadow_files.mjs > pkg/scene/testdata/shadow-files.txt
//
// Each line about colours has the pixels of a full colour that a shadow leaves as they are, and how many there were.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const require = createRequire(new URL("../../../tools/reference/package.json", import.meta.url));
const { chromium } = require("playwright");
const { PNG } = require("pngjs");

const font = (file) => new URL(`../../../fixtures/fonts/${file}`, import.meta.url).href;
const folder = mkdtempSync(join(tmpdir(), "shadow-files-"));
const file = join(folder, "page.html");
writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: "Latin"; src: url(${font("poppins/Poppins-Regular.ttf")}) }
@font-face { font-family: "Cyrillic"; src: url(${font("ptserif/PT_Serif-Web-Regular.ttf")}) }
body { margin: 0; background: #fff }
#text { position: absolute; left: 60px; top: 20px; font: 60px/80px "Latin", "Cyrillic"; white-space: nowrap }
</style><div id="text"></div>`);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 400, height: 160 } });
await page.goto(pathToFileURL(file).href);
const picture = async (html, shadow, color) => {
  await page.evaluate(([html, shadow, color]) => {
    const text = document.getElementById("text");
    text.innerHTML = html;
    text.style.textShadow = shadow;
    text.style.color = color;
  }, [html, shadow, color]);
  await page.evaluate(() => document.fonts.ready);
  return PNG.sync.read(await page.screenshot()).data;
};
const kept = (before, after, color) => {
  const is = (data, i) => color.every((v, c) => data[i + c] === v);
  let [all, same] = [0, 0];
  for (let i = 0; i < before.length; i += 4) {
    if (!is(before, i)) continue;
    all++;
    if (is(after, i)) same++;
  }
  return `${same} of ${all}`;
};

for (const [name, html] of [["one file", "Fogdum"], ["two files", "Fogдым"], ["two files, the other first", "дымFog"], ["two elements", "Fog<span>дым</span>"]]) {
  const letters = kept(await picture(html, "none", "#000"), await picture(html, "-40px 0 #f00", "#000"), [0, 0, 0]);
  // Clear letters, so that only the order of the shadows counts.
  const first = kept(await picture(html, "0 0 #f00", "transparent"), await picture(html, "0 0 #f00, -40px 0 #00f", "transparent"), [255, 0, 0]);
  console.log(`${name}: letters over a shadow ${letters}, first shadow over the second ${first}`);
}
const inherited = (style, inner) => page.evaluate(([style, inner]) => {
  document.body.innerHTML = `<div style="${style}">a<span style="${inner}">b</span></div>`;
  return getComputedStyle(document.querySelector("span")).textShadow;
}, [style, inner]);
console.log(`currentcolor from red in blue: ${await inherited("color: #f00; text-shadow: 20px 0 currentcolor", "color: #00f")}`);
console.log(`no colour from red in blue: ${await inherited("color: #f00; text-shadow: 20px 0", "color: #00f")}`);
console.log(`1em 0.5em 0.25em from 40px in 20px: ${await inherited("font-size: 40px; text-shadow: 1em 0.5em 0.25em red", "font-size: 20px")}`);
await browser.close();
rmSync(folder, { recursive: true });

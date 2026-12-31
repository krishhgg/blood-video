// Records where Chromium puts emoji that a font has, as outlines or as pictures, and the text around them, for emoji_tests.blood.
//
//   npm --prefix tools/reference ci
//   python3 pkg/font/testdata/emoji_fonts.py
//   node pkg/scene/testdata/record_emoji.mjs [seed] > pkg/scene/testdata/emoji.tsv
//   node pkg/scene/testdata/record_emoji.mjs 1 selectors > pkg/scene/testdata/emoji-selectors.tsv
//
// The second file has emoji with U+FE0F and U+FE0E, which ask for a picture and for an outline.
//
// Each line: `font-family`, the size and the letter spacing in px, the width of the block in px or 0 for one line, the text, the height
// of the block, and for every character but spaces and selectors its left edge and its baseline. All places are in 1/64 px.
// "R" is a family of two files: one for letters, and one for emoji. The only font of the computer is Poppins, which has no emoji.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const dir = mkdtempSync(join(tmpdir(), "emoji-"));
mkdirSync(join(dir, "fonts"));
copyFileSync(`${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`, join(dir, "fonts/Poppins-Regular.ttf"));
writeFileSync(join(dir, "fonts.conf"), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/fonts</dir><cachedir>${dir}/cache</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(dir, "fonts.conf");
const files = { Flat: "pkg/font/testdata/emoji_flat.ttf", Bits: "pkg/font/testdata/emoji_bits.ttf", Pop: "fixtures/fonts/poppins/Poppins-Regular.ttf" };
const face = (family, file, range = "") => `@font-face { font-family: ${family}; src: url(data:font/ttf;base64,${readFileSync(`${REPO}/${files[file]}`, "base64")})${range} }`;
const faces = [...Object.keys(files).map((name) => face(name, name)), face("R", "Flat", "; unicode-range: U+0-4FF"), face("R", "Bits", "; unicode-range: U+1F000-1FFFF")];

// Our own random numbers, so that the same seed gives the same texts (Lehmer's rule with 16807 and 2^31 - 1).
let state = Number(process.argv[2] ?? 1) * 7919;
const below = (n) => (state = (state * 16807) % 2147483647) % n, pick = (list) => list[below(list.length)];
const letters = ["A", "A", "V", "я", "1", " ", " ", "👋", "👋", "😄"], families = ["Flat", "Bits", "Pop, Flat", "Pop, Bits", "Flat, Bits", "Bits, Flat", "R"];
const cases = [], starts = ["👋", "👋👋", "A👋A", "A 👋 A", "я 👋 я", "👋😄 👋"];
if (process.argv[3] === "selectors") {
  const pairs = ["👋\uFE0F", "👋\uFE0E", "😄\uFE0F", "😄\uFE0E"];
  letters.push(...pairs, ...pairs);
  families.push("Pop, Flat, Bits", "Pop, Bits, Flat", "R, Flat");
  starts.splice(0, starts.length, "👋\uFE0F", "👋\uFE0E", "A👋\uFE0FA", "👋\uFE0F👋\uFE0F", "👋\uFE0E👋\uFE0E", "👋👋\uFE0F👋\uFE0E👋");
}
for (const family of families) for (const text of starts) cases.push([family, 100, 0, 0, text]);
while (cases.length < 800) {
  const size = pick([13.5, 20, 48, 97.3, 109]);
  cases.push([pick(families), size, pick([0, 0, 0, 7, -2]), pick([0, 0, 2, 3, 5]) * size, Array.from({ length: 2 + below(12) }, () => pick(letters)).join("").trim() || "A"]);
}

const browser = await launch(), page = await browser.newPage({ viewport: { width: 2000, height: 800 } });
await page.setContent(`<!doctype html><html lang="en"><style>${faces.join("\n")} body { margin: 0 } div { position: absolute; top: 0 }</style><body><div></div><div>A<i style="display: inline-block"></i></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const rows = await page.evaluate((cases) => {
  const [box, probe] = document.querySelectorAll("div"), range = document.createRange();
  const rect = (node, from, to) => (range.setStart(node, from), range.setEnd(node, to), range.getBoundingClientRect());
  return cases.map(([family, size, spacing, width, text]) => {
    box.style.cssText = probe.style.cssText = `font: ${size}px ${family}; letter-spacing: ${spacing}px`;
    box.style.width = width ? `${width}px` : "max-content";
    box.textContent = text;
    // The edges of a character are those of the first font of the element. An empty box beside a letter stands on the baseline.
    const ascent = probe.lastChild.getBoundingClientRect().bottom - rect(probe.firstChild, 0, 1).top;
    const places = [];
    let at = 0;
    for (const c of text) {
      const r = rect(box.firstChild, at, at + c.length);
      if (!" \uFE0E\uFE0F".includes(c)) places.push(`${r.left * 64},${(r.top + ascent) * 64}`);
      at += c.length;
    }
    return [family, size, spacing, width, text, box.getBoundingClientRect().height * 64, places.join(" ")].join("\t");
  });
}, cases);
console.log(rows.join("\n"));
await browser.close();
rmSync(dir, { recursive: true, force: true });

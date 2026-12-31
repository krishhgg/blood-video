// Records the box that Chromium draws for an emoji that no font has, for box_tests.blood.
//
//   npm --prefix tools/reference ci
//   python3 pkg/font/testdata/box_font.py
//   node pkg/font/testdata/capture_boxes.mjs pkg/font/testdata [seed]
//
// Writes two files into the given folder:
// - box-kinds.tsv: ranges of code points, first and last, and what the browser does with each of them between two letters of a font without it:
//   "own" is a piece of its own, "text" stays in the piece of the letters, "none" behaves like a place without a character, and "tone" draws
//   its box in the piece of an emoji before it, but counts as text elsewhere.
// - boxes.tsv: the font, the size in 1/100 px, the letter spacing in px, a text, and where each character starts in the page in 1/64 px, with
//   the end of the last one. A canvas would give widths that are not rounded, but it sets words apart: no kerning with spaces, and emoji by the
//   default rules, both unlike the page.
//
// The only font of the computer is Poppins, which has no emoji. Uses the browser of the reference pages.
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const [out, seed = "1"] = process.argv.slice(2);
const dir = mkdtempSync(join(tmpdir(), "boxes-"));
mkdirSync(join(dir, "fonts"));
copyFileSync(`${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`, join(dir, "fonts/Poppins-Regular.ttf"));
writeFileSync(join(dir, "fonts.conf"), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/fonts</dir><cachedir>${dir}/cache</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(dir, "fonts.conf");

const files = {
  Box: "pkg/font/testdata/box.ttf",
  BoxEmpty: "pkg/font/testdata/box_empty.ttf",
  BoxClass: "pkg/font/testdata/box_class.ttf",
  Pop: "fixtures/fonts/poppins/Poppins-Regular.ttf",
  PTS: "fixtures/fonts/ptserif/PT_Serif-Web-Regular.ttf",
};
const texts = ["👋", "👋👋", "A👋A", "👋 A", "A 👋", "👋 👋", "я 👋 A", "я👋 1", "1 1", "1 👋 1", "👋1", "V👋", "(👋)", "A (👋 я)", "A👋😄🎉A", "B", "AA"];
// Our own random numbers, so that the same seed gives the same texts (Lehmer's rule with 16807 and 2^31 - 1).
let state = Number(seed) * 7919;
const below = (n) => (state = (state * 16807) % 2147483647) % n;
const letters = ["A", "A", "V", "я", "1", " ", " ", "(", ")", "👋", "👋", "😄", "🎉", "☔"];
while (texts.length < 300) texts.push(Array.from({ length: 1 + below(9) }, () => letters[below(letters.length)]).join(""));

const browser = await launch();
const page = await browser.newPage();
const faces = Object.entries(files).map(([name, file]) => `@font-face { font-family: ${name}; src: url(data:font/ttf;base64,${readFileSync(`${REPO}/${file}`, "base64")}) }`);
await page.setContent(`<!doctype html><html lang="en"><style>${faces.join("\n")} body { margin: 0 } div { position: absolute; white-space: pre }</style><body><div><span></span></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));

const kinds = await page.evaluate(() => {
  const span = document.querySelector("span");
  span.parentElement.style.font = "1000px Box";
  const width = (text) => ((span.textContent = text), span.getBoundingClientRect().width);
  const tests = (c) => [`A${c}A`, `👋${c}`, `${c}👋`, `я${c}я`].map(width).join(" ");
  // One example for each answer, so that no number has to be written here.
  const names = new Map([["👋", "own"], ["✔", "text"], ["\u{1F0C0}", "none"], ["\u{1F3FD}", "tone"]].map(([c, name]) => [tests(c), name]));
  const rows = [];
  for (const [first, last] of [[0x2190, 0x21FF], [0x2300, 0x23FF], [0x2600, 0x2BFF], [0x1F000, 0x1FBFF]]) {
    for (let code = first; code <= last; code++) {
      const kind = names.get(tests(String.fromCodePoint(code))) ?? "other";
      const row = rows.at(-1);
      if (row && row[1] === code - 1 && row[2] === kind && code !== first) row[1] = code;
      else rows.push([code, code, kind]);
    }
  }
  return rows.map(([a, b, kind]) => `${a.toString(16)}\t${b.toString(16)}\t${kind}`);
});

const rows = await page.evaluate(([families, texts]) => {
  const span = document.querySelector("span");
  const rows = [];
  const add = (family, size, spacing, text) => {
    span.parentElement.style.font = `${size}px ${family}`;
    span.style.letterSpacing = `${spacing}px`;
    span.textContent = text;
    const starts = [];
    let at = 0;
    for (const c of text) {
      const range = document.createRange();
      range.setStart(span.firstChild, at);
      range.setEnd(span.firstChild, at + c.length);
      starts.push(range.getBoundingClientRect().left);
      at += c.length;
    }
    starts.push(span.getBoundingClientRect().right);
    rows.push([family, Math.round(size * 100), spacing, text, starts.map((x) => x * 64).join(" ")].join("\t"));
  };
  texts.forEach((text, i) => {
    for (const family of families) add(family, i < 17 ? 100 : [13.5, 48, 97.3][i % 3], 0, text);
    if (i % 6 === 0) add("Box", 48, 7, text);
  });
  for (const text of ["\u202F1👋1", "я\u202F👋1", "A\u202F👋1", "👋\u202F1"]) for (const spacing of [0, 7]) add("Box", 100, spacing, text);
  return rows;
}, [Object.keys(files), texts]);

// The box is drawn like a letter: "B" has the same outline.
const shot = async (family, text) => {
  await page.evaluate(([family, text]) => {
    const span = document.querySelector("span");
    span.style.letterSpacing = "";
    span.parentElement.style.cssText = `left: 20.3px; top: 20px; font: 97px ${family}`;
    span.textContent = text;
  }, [family, text]);
  return page.screenshot();
};
if (!(await shot("Box", "👋")).equals(await shot("Box", "B"))) throw new Error("the box looks unlike the letter with its outline");
if (!(await shot("BoxEmpty", "👋")).equals(await shot("BoxEmpty", " "))) throw new Error("an empty box is visible");
await browser.close();
rmSync(dir, { recursive: true });
writeFileSync(join(out, "box-kinds.tsv"), `${kinds.join("\n")}\n`);
writeFileSync(join(out, "boxes.tsv"), `${rows.join("\n")}\n`);

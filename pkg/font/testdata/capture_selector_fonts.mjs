// Records what Chromium does with U+FE0F and U+FE0E in fonts that know them in different ways: see selector_fonts.py.
//
//   npm --prefix tools/reference ci
//   node pkg/font/testdata/capture_selector_fonts.mjs PYTHON > pkg/font/testdata/selector-fonts.tsv      (a Python with fonttools==4.63.0)
//
// Each line: the text, and its width in px at 100 px with each font. The first line has the names of the fonts. "none" does not know the selectors,
// "glyph" has a wide glyph for them, "ligature" and "kerning" also have such a rule for it, "same" lists the pair in a map of format 14
// with the glyph that the character has anyway, and "own" with another one. "=" behind a width: the picture is that of "none". After "+" in
// front of a text, `font-family` has emoji_bits.ttf behind the font, which has 👋 as a picture.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const names = ["none", "glyph", "ligature", "kerning", "same", "own"];
const dir = mkdtempSync(join(tmpdir(), "selector-fonts-"));
// Without the fonts of the computer, one of which could have a picture. Poppins has no emoji.
mkdirSync(join(dir, "fonts"));
copyFileSync(`${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`, join(dir, "fonts/Poppins-Regular.ttf"));
writeFileSync(join(dir, "fonts.conf"), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/fonts</dir><cachedir>${dir}/cache</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(dir, "fonts.conf");
execFileSync(process.argv[2] ?? "python3", [`${REPO}/pkg/font/testdata/selector_fonts.py`, dir]);
const faces = names.map((name) => `@font-face { font-family: ${name}1; src: url(data:font/ttf;base64,${readFileSync(join(dir, `${name}.ttf`), "base64")}) }`);
faces.push(`@font-face { font-family: Bits; src: url(data:font/ttf;base64,${readFileSync(`${REPO}/pkg/font/testdata/emoji_bits.ttf`, "base64")}) }`);
const browser = await launch(), page = await browser.newPage({ viewport: { width: 800, height: 200 } });
await page.setContent(`<!doctype html><html lang="en"><style>${faces.join("\n")} div { position: absolute; white-space: pre; font-size: 100px }</style><body><div></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
console.log(["", ...names].join("\t"));
for (const selector of ["\uFE0F", "\uFE0E"]) {
  for (const text of ["❤#", "❤#❤#", "A❤#A", "👋#", "👋#👋#", "A👋#A", "❤#A❤#", "+👋#", "+A👋#A"]) {
    const row = [text.replaceAll("#", selector)];
    let first;
    for (const name of names) {
      const width = await page.evaluate(([text, family]) => {
        const box = document.querySelector("div");
        box.style.fontFamily = family;
        box.textContent = text;
        return box.getBoundingClientRect().width.toFixed(1);
      }, [row[0].replace("+", ""), row[0].startsWith("+") ? `${name}1, Bits` : `${name}1`]);
      const picture = (await page.screenshot()).toString("base64");
      first ??= picture;
      row.push(width + (picture === first ? "=" : ""));
    }
    console.log(row.join("\t"));
  }
}
await browser.close();
rmSync(dir, { recursive: true, force: true });

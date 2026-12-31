// Records which characters Chromium sets as a piece of their own if U+FE0F or U+FE0E follows, for selectors.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/font/testdata/capture_selectors.mjs PYTHON > pkg/font/testdata/selectors.tsv      (a Python with fonttools==4.63.0)
//
// Every character has the same glyph, which is kerned with itself. Text: the character, then the character with the selector. If it is as wide
// as the character twice, the selector changes nothing ("same"). If the kerning between the two is gone, the second one is a piece of
// another kind ("apart"). Each line: first and last code point, what U+FE0F does, and what U+FE0E does. The font is that of sign_font.py.
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const codes = [];
for (const [from, to] of [[0x21, 0x7e], [0xa1, 0x2ff], [0x2010, 0x2027], [0x2030, 0x205e], [0x20a0, 0x20c0], [0x2100, 0x2bff], [0x1f000, 0x1faff]]) {
  for (let c = from; c <= to; c++) codes.push(c);
}
const dir = mkdtempSync(join(tmpdir(), "selectors-"));
// Without the fonts of the computer, one of which could have a picture. Poppins has no emoji.
mkdirSync(join(dir, "fonts"));
copyFileSync(`${REPO}/fixtures/fonts/poppins/Poppins-Regular.ttf`, join(dir, "fonts/Poppins-Regular.ttf"));
writeFileSync(join(dir, "fonts.conf"), `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${dir}/fonts</dir><cachedir>${dir}/cache</cachedir></fontconfig>`);
process.env.FONTCONFIG_FILE = join(dir, "fonts.conf");
execFileSync(process.argv[2] ?? "python3", [`${REPO}/pkg/font/testdata/sign_font.py`, join(dir, "sign.ttf"), String.fromCodePoint(...codes)]);

const browser = await launch(), page = await browser.newPage({ viewport: { width: 2000, height: 300 } });
await page.setContent(`<!doctype html><html lang="en"><style>@font-face { font-family: Sign; src: url(data:font/ttf;base64,${readFileSync(join(dir, "sign.ttf"), "base64")}) }
  div { position: absolute; white-space: pre; font: 100px Sign }</style><body><div></div>`);
await page.evaluate(() => document.fonts.load("100px Sign"));
const kinds = await page.evaluate((codes) => {
  const box = document.querySelector("div");
  const width = (text) => ((box.textContent = text), Math.round(box.getBoundingClientRect().width * 64));
  return codes.map((code) => {
    const c = String.fromCodePoint(code), pair = width(c + c), loose = 2 * width(c);
    const kind = (w) => (Math.abs(pair - loose) < 64 ? "unknown" : Math.abs(w - pair) <= 1 ? "same" : Math.abs(w - loose) <= 1 ? "apart" : `other ${w}`);
    return `${kind(width(c + c + "\uFE0F"))}\t${kind(width(c + c + "\uFE0E"))}`;
  });
}, codes);
const rows = [];
codes.forEach((c, i) => {
  const last = rows.at(-1);
  if (last && last[2] === kinds[i] && last[1] === c - 1) last[1] = c;
  else rows.push([c, c, kinds[i]]);
});
console.log(rows.map(([from, to, kind]) => `${from.toString(16)}\t${to.toString(16)}\t${kind}`).join("\n"));
await browser.close();
rmSync(dir, { recursive: true, force: true });

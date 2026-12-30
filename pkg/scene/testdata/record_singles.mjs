// Records which of two files Chromium takes for a character that Unicode makes of others, for text_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_singles.mjs > pkg/scene/testdata/singles.txt
//
// The file B is declared last, so it is asked first. The other one is all.ttf, which has every character. Each line
// has the character, the name of B, which parts of the character are in the range of B (as the numbers in
// singles_font.py), and what sets the character: alone, and after a letter of the same script that is in B. "all" is
// the other file. For B, the characters whose glyphs it shows.
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

const hex = (c) => c.toString(16).toUpperCase().padStart(4, "0");
const codes = (text) => [...text].map((c) => c.codePointAt(0));
const letters = [];
for (const [from, to] of [[0xc0, 0x24f], [0x374, 0x3e1], [0x3f0, 0x52f], [0x1e00, 0x2001], [0x2100, 0x22ff]]) for (let c = from; c <= to; c++) if (String.fromCodePoint(c).normalize("NFD") !== String.fromCodePoint(c)) letters.push(c);
const cases = [];
for (const c of letters) {
  const text = String.fromCodePoint(c);
  const pieces = codes(text.normalize("NFD"));
  // Unicode never puts such a character back together, so NFC gives the one that it stands for.
  const other = codes(text.normalize("NFC"));
  if (other[0] !== c && other.length === 1) {
    // A range that leaves out what the pieces and the other character share would not be a case of its own.
    for (let font = 0; font < 8; font++) for (let range = 0; range < 8; range++) {
      const out = [[1, [c]], [2, other], [4, pieces]].filter(([bit]) => !(range & bit)).flatMap(([, list]) => list);
      const inside = [[1, [c]], [2, other], [4, pieces]].filter(([bit]) => range & bit).flatMap(([, list]) => list);
      if (!out.some((p) => inside.includes(p))) cases.push([c, String(font), range, out]);
    }
  } else {
    cases.push([c, "pieces", 7, []]);
    if (pieces.length > 2) cases.push([c, "steps", 7, []]);
  }
}
/** Everything but these characters. */
const range = (without) => {
  const out = [];
  let from = 0;
  for (const c of [...without].sort((a, b) => a - b)) {
    if (c > from) out.push(`U+${hex(from)}-${hex(c - 1)}`);
    from = c + 1;
  }
  return [...out, `U+${hex(from)}-10FFFF`].join(", ");
};
const next = (c) => (c >= 0x400 && c < 0x530 ? "\u0436" : (c >= 0x370 && c < 0x400) || (c >= 0x1f00 && c < 0x2000) || c === 0x2126 ? "\u03b2" : "x");
const rows = cases.map(([c, font, bits, out]) => ({ c, font, bits, range: range(out), next: next(c).codePointAt(0) }));
const files = {};
for (const name of [...Array(8).keys(), "pieces", "steps", "all"]) files[name] = readFileSync(`${REPO}/pkg/scene/testdata/singles/${name}.ttf`).toString("base64");
const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><html lang=en><style>span { font-size: 100px; font-kerning: none; white-space: pre; position: absolute }</style><body></body></html>");
const widths = await page.evaluate(async ([rows, files]) => {
  const bytes = Object.fromEntries(Object.entries(files).map(([name, text]) => [name, Uint8Array.from(atob(text), (c) => c.charCodeAt(0))]));
  const out = [];
  const measure = (family, text) => {
    const span = document.createElement("span");
    span.style.fontFamily = family;
    span.textContent = text;
    document.body.append(span);
    const width = Math.round(span.getBoundingClientRect().width * 10);
    span.remove();
    return width;
  };
  // The width of each glyph of all.ttf, which has each character of the others. Theirs are 3000 less.
  const all = new FontFace("All", bytes.all);
  document.fonts.add(await all.load());
  const glyphs = {};
  for (let c = 0x20; c < 0x2300; c++) { const w = measure("All", String.fromCodePoint(c)); if (w > 5000) glyphs[w - 5000] ??= c; }
  const families = new Map();
  for (const row of rows) {
    const key = `${row.font} ${row.range}`;
    if (!families.has(key)) {
      const family = `F${families.size}`;
      const b = new FontFace(family, bytes[row.font], { unicodeRange: row.range });
      const a = new FontFace(family, bytes.all);
      document.fonts.add(await a.load());
      document.fonts.add(await b.load());
      families.set(key, family);
    }
    const text = String.fromCodePoint(row.c);
    const before = String.fromCodePoint(row.next);
    const family = families.get(key);
    out.push([measure(family, text), measure(family, before + text), measure(family, before)]);
  }
  return { out, glyphs, version: navigator.userAgent };
}, [rows, files]);
process.stderr.write(`${widths.version} ${rows.length} rows\n`);
const of = (width) => widths.glyphs[width];
rows.forEach((row, i) => {
  const [alone, both, before] = widths.out[i];
  const pieces = codes(String.fromCodePoint(row.c).normalize("NFD"));
  const name = (width) => {
    if (width >= 5000 && of(width - 5000) === row.c) return "all";
    // One glyph, or a letter and marks, whose widths a browser may leave out.
    if (width >= 2000 && of(width - 2000)) return hex(of(width - 2000));
    return `?${width}`;
  };
  console.log([hex(row.c), row.font, row.bits, name(alone), name(both - before), before - 2000 >= 0 && of(before - 2000) === row.next ? "" : "next elsewhere"].join(" ").trim());
});
await browser.close();

// Records where Chromium breaks lines, for break_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_breaks.mjs > pkg/scene/testdata/breaks.tsv
//
//   node pkg/scene/testdata/record_breaks.mjs 2 3000 emoji > pkg/scene/testdata/breaks-emoji.tsv
//
// Arguments are the seed and the number of random texts. With "emoji" the texts have symbols and emoji too, and only those with one are written. Each text is in a box without width, so that
// it breaks wherever it can. A line of the file has the text, then the places where its lines start,
// counted in characters. Every kind of character stands next to every other one, every character we
// know stands between letters, numbers and spaces, signs stand before brackets and low quotes with a
// number or a letter in them, and the rest are random texts.
//
// After them come texts in a box where the first characters fit, as many as the third column says. For
// them the second column has only where the second line starts. What fits on a line can matter: "--·"
// breaks before the dot only if both hyphens are on the line. A hyphen stands before every character we
// know, with eight kinds of text before it, and the rest are random texts again.
import { pathToFileURL } from "node:url";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

let state = Number(process.argv[2] ?? 1) >>> 0;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];

const firsts = [..."!\"#$%'()-/0<?@|\u00a0\u00a1\u00a3\u00a7\u00ab\u2013\u2014\u2026 "];
const known = [];
for (let c = 0x20; c < 0x7f; c++) known.push(String.fromCharCode(c));
for (let c = 0xa0; c < 0x180; c++) if (c !== 0xad && c !== 0xb4) known.push(String.fromCharCode(c));
known.push(..."\u2007\u2010\u2011\u2012\u2013\u2014\u2018\u2019\u201a\u201b\u201c\u201d\u201e\u201f\u2020\u2021\u2022\u2024\u2025\u2026\u202f\u2030\u2032\u2033\u2039\u203a\u203c\u203d\u20ac\u20ba\u20bf\u2103\u2109\u2116\u2122\u2190\u2192\u2200\u2208\u2212\u2213\u221e\u2248\u2264\u25a0\u25cf\u03a9\u03c0\u0416\u044f");

const emoji = process.argv[4] === "emoji" ? [..."👋😄🎉💸🔥☕⭐✨✅🎵☀❤✌✔⚠➡⚡"] : [];
known.push(...emoji);
firsts.push(...emoji.slice(0, 1), ...emoji.slice(7, 8), ...emoji.slice(10, 11), ...(emoji.length > 0 ? "€°№′+»’”“‘‹" : ""));

const texts = [];
for (const a of firsts) for (const b of firsts) texts.push(a + b);
for (const c of known) texts.push(`a${c}a`, `0${c}0`, ` ${c} `, `a ${c}a${c} a`);
for (const a of "$%+\\£€±#*") for (const b of "([{¡¿‚„") for (const c of ["1", ".1", ",a", "a"]) texts.push(a + b + c);
const common = [..."aZ019 .,:;-/()\"'%$!?\u2013\u2014\u2019\u201c\u20ac\u00a3\u00e9\u00a0"];
common.push(...emoji, ...emoji, ...(emoji.length > 0 ? "€°”’“‘»«+#" : ""));
for (let n = Number(process.argv[3] ?? 3000); n > 0; n--) {
  let text = "";
  for (let k = 3 + Math.floor(next() * 4); k > 0; k--) text += pick(next() < 0.6 ? common : known);
  texts.push(text);
}

const fitted = [];
for (const c of known) for (const before of ["a", "1", "a ", "(", ")", "-", "?", ""]) fitted.push([`${before}-${c}a`, before.length + 1]);
for (let n = Number(process.argv[3] ?? 3000) / 2; n > 0; n--) {
  let text = "";
  for (let k = 4 + Math.floor(next() * 6); k > 0; k--) text += pick(next() < 0.6 ? common : known);
  fitted.push([text, 2 + Math.floor(next() * ([...text].length - 2))]);
}

const browser = await launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const record = (list) => page.evaluate((list) => {
  document.documentElement.lang = "en";
  document.body.replaceChildren(...list.map(([text]) => {
    const box = document.createElement("div");
    box.style.cssText = "position: absolute; width: 0; font-family: Poppins; font-size: 20px; line-height: 20px; font-kerning: none";
    box.textContent = text;
    return box;
  }));
  const range = document.createRange();
  const boxes = [...document.body.children];
  // Counted in characters, of which some take two places in a string.
  const select = (box, from, to) => {
    const chars = [...box.textContent];
    range.setStart(box.firstChild, chars.slice(0, from).join("").length);
    range.setEnd(box.firstChild, chars.slice(0, to).join("").length);
    return range;
  };
  for (const box of boxes) box.style.whiteSpace = "nowrap";
  const widths = boxes.map((box, i) => list[i][1] && select(box, 0, list[i][1]).getBoundingClientRect().width + 0.1);
  boxes.forEach((box, i) => {
    box.style.whiteSpace = "normal";
    box.style.width = `${widths[i] ?? 0}px`;
  });
  return boxes.map((box, i) => {
    const out = [];
    let y = null;
    [...box.textContent].forEach((char, at) => {
      const rect = [...select(box, at, at + 1).getClientRects()].filter((r) => r.width > 0).at(-1);
      if (!rect || char === " ") return;
      if (y !== null && rect.y > y + 1) out.push(at);
      y = rect.y;
    });
    return list[i][1] ? out.slice(0, 1) : out;
  });
}, list);
const all = [...texts.map((text) => [text]), ...fitted].filter(([text]) => emoji.length === 0 || emoji.some((char) => text.includes(char)));
for (let i = 0; i < all.length; i += 1000) {
  const part = all.slice(i, i + 1000);
  (await record(part)).forEach((list, k) => console.log([part[k][0], list.join(","), ...part[k].slice(1)].join("\t")));
}
await browser.close();

// Records where Chromium breaks lines, for break_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_breaks.mjs > pkg/scene/testdata/breaks.tsv
//
// Arguments are the seed and the number of random texts. Each text is in a box without width, so that
// it breaks wherever it can. A line of the file has the text, then the places where its lines start,
// counted in characters. Every kind of character stands next to every other one, every character we
// know stands between letters, numbers and spaces, and the rest are random texts.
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

const texts = [];
for (const a of firsts) for (const b of firsts) texts.push(a + b);
for (const c of known) texts.push(`a${c}a`, `0${c}0`, ` ${c} `, `a ${c}a${c} a`);
const common = [..."aZ019 .,:;-/()\"'%$!?\u2013\u2014\u2019\u201c\u20ac\u00a3\u00e9\u00a0"];
for (let n = Number(process.argv[3] ?? 3000); n > 0; n--) {
  let text = "";
  for (let k = 3 + Math.floor(next() * 4); k > 0; k--) text += pick(next() < 0.6 ? common : known);
  texts.push(text);
}

const browser = await launch();
const page = await browser.newPage();
await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
for (let i = 0; i < texts.length; i += 1000) {
  const starts = await page.evaluate((list) => {
    document.documentElement.lang = "en";
    document.body.replaceChildren(...list.map((text) => {
      const box = document.createElement("div");
      box.style.cssText = "position: absolute; width: 0; font-family: Poppins; font-size: 20px; line-height: 20px";
      box.textContent = text;
      return box;
    }));
    const range = document.createRange();
    return [...document.body.children].map((box) => {
      const out = [];
      let y = null;
      [...box.textContent].forEach((char, at) => {
        range.setStart(box.firstChild, at);
        range.setEnd(box.firstChild, at + 1);
        const rect = [...range.getClientRects()].filter((r) => r.width > 0).at(-1);
        if (!rect || char === " ") return;
        if (y !== null && rect.y > y + 1) out.push(at);
        y = rect.y;
      });
      return out;
    });
  }, texts.slice(i, i + 1000));
  starts.forEach((list, k) => console.log(`${texts[i + k]}\t${list.join(",")}`));
}
await browser.close();

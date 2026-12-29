// Records where Chromium puts the text of layouts, for text_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_text.mjs random > pkg/scene/testdata/text.txt
//   node pkg/scene/testdata/record_text.mjs edges 3 150 > pkg/scene/testdata/edges.txt
//   node pkg/scene/testdata/record_text.mjs spacing 5 260 > pkg/scene/testdata/spacing.txt
//   node pkg/scene/testdata/record_text.mjs again pkg/scene/testdata/lines.txt > new.txt
//
// The last one records the layouts of a file again. The others take the seed and the number of
// layouts. "edges" makes boxes that are as wide as the text up to the end of one of its letters, or a
// few 1/64 px more or less, with elements that start and end with spaces. "spacing" has letter spacing on
// texts with the narrow space of "1 000", in a font that has all of its characters, from
// pkg/font/testdata. Most have no kerning, which would depend on the whole paragraph too.
//
// Each layout takes three lines, all with lengths in 1/64 px: the HTML, then x,y,width,height of the
// border box of every element as in record_boxes.mjs, and then the pieces of text. A piece is a part
// of a text node on one line: first,last,x,y,width,height, where first and last count the characters
// of the node. Pieces of one node are joined by +, and a node without any is -.
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { REPO } from "../../../tools/reference/lib/files.mjs";

let state = Number(process.argv[3] ?? 1) >>> 0;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];
const some = (chance) => next() < chance;

const words = ["the", "Ada", "WAVE", "long-awaited", "To", "11:45", "3/4", "(yes)", "a", "well-known", "Tyre", "AV", "and/or", "\u2014", "\u2013", "end.", "What?", "No!", "\u201cHi\u201d", "it\u2019s", "$20", "50%", "\u20ac9", "caf\u00e9", "unbreakablewords", "x", "I", "P.", "Va\u00a0Te", "\u2026", "a\u2014b", "2020\u20132021", "LT", "Yo"];
const gap = () => pick([" ", " ", " ", " ", "  ", "\n ", ""]);

function look(isBlock) {
  const out = [];
  const add = (chance, name, list) => some(chance) && out.push(`${name}: ${pick(list)}`);
  add(isBlock ? 1 : 0.3, "font-family", ["'Poppins'", "'PT Serif'"]);
  add(isBlock ? 1 : 0.3, "font-size", ["20px", "13.3px", "27px", "16px", "33.7px", "120%", "1.13em", "87.5%", "8.4px", "19.97px"]);
  add(0.2, "font-weight", ["700", "400"]);
  add(isBlock ? 0.6 : 0.2, "line-height", ["30px", "1.3", "normal", "20.5px", "0.9", "150%"]);
  add(isBlock ? 0.15 : 0.1, "letter-spacing", ["1px", "-0.4px", "0.07em", "2.33px", "-0.02em", "-1px"]);
  add(0.05, "font-kerning", ["none", "normal"]);
  add(0.15, "background-color", ["#eeeeee", "rgba(9, 9, 9, 0.5)", "transparent"]);
  add(0.05, "background-image", ["linear-gradient(red, blue)"]);
  add(0.1, "box-shadow", ["0 0 1px #000", "0 0 0 transparent"]);
  return out;
}

function inline(depth) {
  let out = "";
  for (let n = Math.floor(next() * 5); n > 0; n--) {
    const kind = next();
    if (kind < 0.25 && depth < 3) out += `<span style="${look(false).join("; ")}">${inline(depth + 1)}</span>`;
    else if (kind < 0.3) out += "<br />";
    else if (kind < 0.33) out += "<!---->";
    else for (let k = Math.floor(next() * 6); k > 0; k--) out += gap() + pick(words) + (some(0.3) ? gap() : "");
  }
  return out;
}

function block(depth) {
  const out = look(true);
  const add = (chance, name, list) => some(chance) && out.push(`${name}: ${pick(list)}`);
  add(0.5, "width", ["60px", "100px", "133.3px", "240px", "50%", "301.7px"]);
  add(0.3, "text-align", ["center", "right", "left"]);
  add(0.1, "white-space", ["nowrap"]);
  add(0.2, "padding", ["5px", "3.3px 12px"]);
  add(0.2, "margin", ["10px", "0 0 7px"]);
  add(0.15, "border", ["1px solid red", "1px solid transparent", "0 solid red"]);
  if (some(0.2)) out.push("position: absolute", `left: ${pick(["20px", "400px"])}`, "top: 9px");
  if (depth < 2 && some(0.4)) {
    if (some(0.6)) {
      out.push("display: flex");
      add(0.3, "flex-direction", ["column"]);
      add(0.4, "align-items", ["center", "baseline", "flex-start", "flex-end"]);
      add(0.3, "gap", ["10px"]);
      add(0.2, "flex-wrap", ["wrap"]);
    }
    let inner = "";
    for (let n = 1 + Math.floor(next() * 3); n > 0; n--) inner += some(0.15) ? inline(1) : block(depth + 1);
    return `<div style="${out.join("; ")}">${inner}</div>`;
  }
  return `<div style="${out.join("; ")}">${inline(0)}</div>`;
}

const edgeWords = ["AV", "V", "P.", "To", "T", "ab", "x", "-", "x-y", "\u201cA\u201d", "\u2026", "a\u2014b", "W,", "Ty", "F.", "11", "the", "A-V", "Yo", "ab V"];
const space = () => pick(["", " ", " "]);

function edgeText(most) {
  let out = "";
  for (let n = 1 + Math.floor(next() * most); n > 0; n--) out += pick(edgeWords) + (n > 1 ? pick([" ", " ", " ", ""]) : "");
  return out;
}

function edgeSpan(depth) {
  const out = [];
  const add = (chance, name, list) => some(chance) && out.push(`${name}: ${pick(list)}`);
  add(0.4, "background-color", ["#eeeeee"]);
  add(0.1, "box-shadow", ["0 0 0 transparent"]);
  add(0.1, "background-image", ["linear-gradient(red, blue)"]);
  add(0.1, "line-height", ["2"]);
  add(0.12, "letter-spacing", ["1px", "-0.5px"]);
  add(0.1, "font-weight", ["700"]);
  add(0.1, "font-size", ["60%", "20px"]);
  const extra = () => space() + (some(0.5) ? edgeText(1) + space() : "");
  const inner = depth < 2 && some(0.35) ? extra() + edgeSpan(depth + 1) + extra() : space() + edgeText(2) + space();
  return `<span style="${out.join("; ")}">${inner}</span>`;
}

/** The text and its box, with the width still to be set. */
function edgeBlock() {
  const out = [];
  const add = (chance, name, list) => some(chance) && out.push(`${name}: ${pick(list)}`);
  add(1, "font-family", ["'PT Serif'", "'PT Serif'", "'Poppins'"]);
  add(1, "font-size", ["100px", "33.7px", "20px", "45px"]);
  add(0.25, "background-color", ["#eeeeee"]);
  add(0.4, "text-align", ["center", "right"]);
  let inner = "";
  for (let n = 2 + Math.floor(next() * 3); n > 0; n--) inner += some(0.55) ? edgeSpan(0) : space() + edgeText(2) + space();
  return (width) => `<div style="${out.join("; ")}${width}">${inner}</div>`;
}

function spacingLayouts() {
  const [N, RUBLE, DOT] = ["\u202f", "\u20bd", "\u00b7"];
  const box = (style, inner) => `<div style="position: relative; width: 640px; height: 360px"><div style="font-family: 'Cuts'; font-size: 20px; ${style}">${inner}</div></div>`;
  const span = (style, inner) => `<span style="${style}">${inner}</span>`;
  const out = [];
  const texts = [`1${N}000`, `\u0430 1${N}000`, `\u03b1${N}000 \u03b1`, `a 1${N}000`, `1${DOT}${N}000`, `\u0430${DOT}000`, `1${N}000${N}000 ${RUBLE}`, `\u0430 1${N}000 ${RUBLE} \u0430`, `1${N}000 \u0430`, `1${N}000 a`, `(1${N}000)`, `\u0430 (1${N}000) \u0430`, `1${N}000,00\u00a0\u20ac`, `\u0430 1${N}000\u00a0${RUBLE}`];
  for (const spacing of ["3px", "-1px", "0px"]) for (const text of texts) out.push(box(`letter-spacing: ${spacing}; white-space: nowrap`, text));
  // Lines that break in such a stretch, before it and after it.
  for (const width of [50, 90, 130, 190, 230]) for (const text of [`\u0430 1${N}000 000 ${RUBLE} \u0430 0`, `1${N}000 000 ${RUBLE} 00 1${N}0`, `a 1${N}000 000 \u03b1${N}0 0 0`]) out.push(box(`letter-spacing: 3px; font-kerning: none; width: ${width}px`, text));
  // Elements with other spacing that start or end in one.
  for (const [a, b] of [["3px", "-1px"], ["3px", "0px"], ["0px", "3px"]]) {
    for (const text of [`\u0430 1${span(`letter-spacing: ${b}`, `${N}00`)}0 \u0430`, `\u0430 ${span(`letter-spacing: ${b}`, `1${N}`)}000 \u0430 1`, `1${N}0${span(`letter-spacing: ${b}`, "00 \u0430 1")}`, `\u0430 1${N}0${span("color: red", "00")} 0`]) out.push(box(`letter-spacing: ${a}; font-kerning: none; white-space: nowrap`, text));
  }
  const chars = ["\u0430", "\u0430", "\u03b1", "a", "1", "0", "0", " ", " ", "(", ")", ",", "\u20ac", RUBLE, "\u2013", DOT, N, N, N, "\u00a0"];
  const some_text = (most) => Array.from({ length: 1 + Math.floor(next() * most) }, () => pick(chars)).join("");
  while (out.length < Number(process.argv[4] ?? 260)) {
    let inner = "";
    for (let n = 1 + Math.floor(next() * 3); n > 0; n--) inner += some(0.35) ? span(`letter-spacing: ${pick(["3px", "-1px", "0px", "0.07em"])}`, some_text(6)) : some_text(9);
    out.push(box(`font-kerning: none; letter-spacing: ${pick(["3px", "-1px", "1.5px", "0px"])}; ${pick(["white-space: nowrap", "width: 60px", "width: 100px", "width: 150px", "width: 215px"])}`, inner));
  }
  // With kerning, in boxes about as wide as the text before a dash or before the element.
  for (let width = 155; width < 195; width += 2) out.push(box(`letter-spacing: 3px; width: ${width}px`, `1${N}0\u20131${N}00${span("color: red", ` 1${N}0`)}`));
  // A character that is joined in one place and not in another, on a line that ends next to it.
  for (let width = 121; width < 140; width += 6) out.push(box(`letter-spacing: 0; font-kerning: none; text-align: right; width: ${width}px`, `${span("letter-spacing: 10px", `1${N}0 \u0430 0 0 `)}\u0430 0`));
  for (let width = 211; width < 230; width += 6) out.push(box(`letter-spacing: 0; font-kerning: none; text-align: right; width: ${width}px`, `${span("letter-spacing: 10px", `1${N}0 \u0430 0 `)}\u0430`));
  for (let width = 121; width < 180; width += 19) out.push(box(`letter-spacing: 10px; font-kerning: none; width: ${width}px`, `<span>1${N}00\u20131${N}0\u201300</span><span> \u0430</span>`));
  for (let width = 121; width < 158; width += 12) out.push(box(`letter-spacing: 0; font-kerning: none; width: ${width}px`, `${span("letter-spacing: 10px", `1${N}00\u20131${N}0\u201300`)} \u0430`));
  return out;
}

const layouts = [];
if (process.argv[2] === "again") layouts.push(...readFileSync(process.argv[3], "utf8").split("\n").filter((line) => line.startsWith("<")));
else if (process.argv[2] === "spacing") layouts.push(...spacingLayouts());
else if (process.argv[2] !== "edges") for (let n = Number(process.argv[4] ?? 400); n > 0; n--) layouts.push(`<div style="position: relative; width: 640px; height: 360px">${block(0)}</div>`.replaceAll("\n", "&#10;"));

const browser = await launch();

async function open() {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(`${REPO}/fixtures/layout/text-breaks.html`).href);
  await page.addStyleTag({ content: `@font-face { font-family: Cuts; src: url(${pathToFileURL(`${REPO}/pkg/font/testdata/cuts_usual.ttf`).href}) }` });
  await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
  return page;
}

if (process.argv[2] === "edges") {
  const page = await open();
  for (let n = Number(process.argv[4] ?? 150); n > 0; n--) {
    const block = edgeBlock();
    const ends = await page.evaluate((html) => {
      document.body.innerHTML = html;
      const ends = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      while (walker.nextNode()) {
        for (let i = 0; i < walker.currentNode.data.length; i++) {
          range.setStart(walker.currentNode, i);
          range.setEnd(walker.currentNode, i + 1);
          for (const rect of range.getClientRects()) if (rect.width > 0) ends.push(rect.right * 64);
        }
      }
      return ends;
    }, block("; position: absolute; left: 0; top: 0; white-space: nowrap"));
    const width = Math.max(1, Math.round(pick(ends)) + pick([-3, -2, -1, 0, 0, 1, 2, 3, -20, 40]));
    // In a flex container without any width, the box gets its narrowest width.
    const box = some(0.12) ? `<div style="display: flex; width: 0">${block("")}</div>` : block(`; width: ${width / 64}px`);
    layouts.push(`<div style="position: relative; width: 640px; height: 360px">${box}</div>`);
  }
  await page.close();
}

for (const html of layouts) {
  // Chromium remembers how it set the first text in a font, so each layout gets a new page.
  const page = await open();
  const [boxes, text] = await page.evaluate(async (html) => {
    document.body.innerHTML = html;
    await Promise.all([...document.images].map((i) => i.decode()));
    const units = (r) => [r.x, r.y, r.width, r.height].map((v) => v * 64).join(",");
    const boxes = [...document.body.querySelectorAll("*")].filter((e) => e.tagName !== "BR").map((e) => (e.getClientRects().length === 0 ? "-" : units(e.getBoundingClientRect())));
    const nodes = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    while (walker.nextNode()) {
      const pieces = [];
      let at = 0;
      for (const char of walker.currentNode.data) {
        range.setStart(walker.currentNode, at);
        at += char.length;
        range.setEnd(walker.currentNode, at);
        const rects = [...range.getClientRects()].filter((r) => r.width > 0);
        const r = rects[rects.length - 1];
        if (!r) continue;
        const last = pieces[pieces.length - 1];
        const i = at - char.length;
        // A new line starts further down, or back at the left.
        if (last && last.y === r.y && r.x >= last.x) Object.assign(last, { last: i, right: r.right });
        else pieces.push({ first: i, last: i, x: r.x, y: r.y, right: r.right, height: r.height });
      }
      nodes.push(pieces.length === 0 ? "-" : pieces.map((p) => `${p.first},${p.last},${units({ x: p.x, y: p.y, width: p.right - p.x, height: p.height })}`).join("+"));
    }
    return [boxes.join(" "), nodes.join(" ")];
  }, html);
  await page.close();
  console.log(`${html}\n${boxes}\n${text}`);
}
await browser.close();

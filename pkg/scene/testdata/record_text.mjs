// Records where Chromium puts the text of layouts, for text_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_text.mjs random > pkg/scene/testdata/text.txt
//   node pkg/scene/testdata/record_text.mjs edges 3 150 > pkg/scene/testdata/edges.txt
//   node pkg/scene/testdata/record_text.mjs spacing 5 260 > pkg/scene/testdata/spacing.txt
//   node pkg/scene/testdata/record_text.mjs tags 9 360 > pkg/scene/testdata/tags.txt
//   node pkg/scene/testdata/record_text.mjs lists 6 400 > pkg/scene/testdata/lists.txt
//   node pkg/scene/testdata/record_text.mjs balance 7 400 > pkg/scene/testdata/balance.txt
//   node pkg/scene/testdata/record_text.mjs balance-boxes 5 400 > pkg/scene/testdata/balance-boxes.txt
//   node pkg/scene/testdata/record_text.mjs balance-ends 3 400 > pkg/scene/testdata/balance-ends.txt
//   node pkg/scene/testdata/record_text.mjs two-spaces 917 600 > pkg/scene/testdata/two-spaces.txt
//   node pkg/scene/testdata/record_text.mjs again pkg/scene/testdata/lines.txt > new.txt
//
// The last one records the layouts of a file again. The others take the seed and the number of
// layouts. "edges" makes boxes that are as wide as the text up to the end of one of its letters, or a
// few 1/64 px more or less, with elements that start and end with spaces. "spacing" has letter spacing on
// texts with the narrow space of "1 000", in a font that has all of its characters, from
// pkg/font/testdata. Most have no kerning, which would depend on the whole paragraph too. "tags" has headings,
// paragraphs and other tags with styles of the browser's own, first some chosen layouts and then random ones.
// "lists" has lists without markers, links, and italic and small text. Its italic Poppins is PT Serif, so that a wrong
// choice shows. "ranges" is "random" with several files of one family. Files whose names start with "ranges" are
// recorded with those fonts, too. "balance" has `text-wrap: balance` on texts of one to about nine lines, with elements, forced
// breaks and other fonts in them, and "balance-boxes" also has what takes room in a line without being text. "balance-ends" has what matters at the end of such a
// line: elements with a side, with a space of their own or with nothing else, and absolute boxes.
// "two-spaces" has `white-space: normal` and `pre-wrap` in one text, first at chosen borders between the two.
//
// Each layout takes three lines, all with lengths in 1/64 px: the HTML, then x,y,width,height of the
// border box of every element as in record_boxes.mjs, and then the pieces of text. A piece is a part
// of a text node on one line: first,last,x,y,width,height, where first and last count the characters
// of the node. Pieces of one node are joined by +, and a node without any is -.
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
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

const isRanges = process.argv[2] === "ranges" || (process.argv[2] === "again" && basename(process.argv[3]).startsWith("ranges"));
const rangeFamilies = ["'Poppins', 'PT Serif'", "'PT Serif'", "'PT Serif', 'Poppins'", "'Cyrillic Only', 'Poppins', 'PT Serif'", "'Whole Files', 'PT Serif'"];
const rangeWords = ["\u0141\u00f3d\u017a", "\u017c\u00f3\u0142\u0107", "Ta\u0142", "a\u0142a", "Wa\u0119", "\u0142", "W", "Ta", "AV", "\u0105\u0119", "\u0160koda", "T\u0159i", "d\u2020", "\u2020", "\u041c\u0438\u0440", "\u0413\u0430,", "\u0443.", "\u0422\u0430\u0422\u0443", "\u0410V\u0442", "\u0439\u0451\u0436", "11:45", "(\u0434\u0430)", "\u201c\u0142\u201d", "\u0142-\u0142", "a-\u0142", "\u0434\u0430-\u043d\u0435\u0442", "\u2014", "\u20ac9", "\u2116\u00a05", "\u0130z", "\u010cV", "P.", "\u0141\u0141\u0141\u0141AVA\u0141\u0141", "."];
const words = isRanges ? rangeWords : ["the", "Ada", "WAVE", "long-awaited", "To", "11:45", "3/4", "(yes)", "a", "well-known", "Tyre", "AV", "and/or", "\u2014", "\u2013", "end.", "What?", "No!", "\u201cHi\u201d", "it\u2019s", "$20", "50%", "\u20ac9", "caf\u00e9", "unbreakablewords", "x", "I", "P.", "Va\u00a0Te", "\u2026", "a\u2014b", "2020\u20132021", "LT", "Yo"];
const gap = () => pick([" ", " ", " ", " ", "  ", "\n ", ""]);

function look(isBlock) {
  const out = [];
  const add = (chance, name, list) => some(chance) && out.push(`${name}: ${pick(list)}`);
  add(isBlock ? 1 : 0.3, "font-family", isRanges ? rangeFamilies : ["'Poppins'", "'PT Serif'"]);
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

/** Chosen layouts, then random trees that the HTML parser leaves as they are. */
function tagLayouts() {
  const box = (inner, style = "") => `<div style="position: relative; width: 640px; height: 360px"><div style="font-family: 'Poppins'; font-size: 20px; ${style}">${inner}</div></div>`;
  const tag = (name, inner, style) => `<${name}${style ? ` style="${style}"` : ""}>${inner}</${name}>`;
  const headings = ["h1", "h2", "h3", "h4", "h5", "h6"];
  const sections = ["section", "article", "nav", "aside", "main", "header", "footer", "search", "hgroup"];
  const blocks = [...headings, "p", "blockquote", "figure", "figcaption", ...sections];
  const inlines = ["strong", "b", "mark", "time", "data"];
  const out = [];
  for (const name of blocks) for (const own of ["", "margin: 0", "font-weight: 400", "font-size: 24px", "font-size: 0.8em; margin-top: 1em"]) out.push(box(tag(name, "Ada", own) + tag("div", "To")));
  for (const name of inlines) for (const own of ["", "font-weight: 400", "background-color: transparent; color: currentcolor"]) out.push(box(`Va ${tag(name, "Ada", own)}To`));
  // Bold in bold, and in headings.
  for (const [a, b] of [["strong", "strong"], ["b", "strong"], ["strong", "span"], ["mark", "b"]]) out.push(box(`a ${tag(a, `To ${tag(b, "Ada")} Va`)} x`));
  for (const name of headings) out.push(box(tag(name, `To ${tag("strong", "Ada")} ${tag("mark", "Va")}`)));
  // Headings in sections, also two deep.
  for (const name of sections) {
    out.push(box(tag(name, tag("h1", "Ada") + tag("p", "To"))));
    for (const inner of ["section", "article"]) out.push(box(tag(name, tag(inner, tag("h1", "Ada") + tag("h2", "To")))));
  }
  // Margins that touch, through the edges of a parent and through empty blocks, and those of flex items.
  const texts = tag("h2", "Ada") + tag("p", "To") + tag("p", "Va");
  for (const around of ["div", "section", "blockquote", "figure"]) for (const style of ["", "padding: 1px", "border: 1px solid red", "overflow: hidden", "height: 50px", "display: flex; flex-direction: column", "display: flex", "display: flex; flex-direction: column; gap: 10px"]) out.push(box(tag("div", "x") + tag(around, texts, style) + tag("div", "x")));
  for (const empty of ["p", "h1", "h3", "section", "blockquote"]) out.push(box(tag("p", "Ada") + tag(empty, "") + tag("p", "To")), box(tag(empty, "") + tag("div", "To")), box(tag("div", "To") + tag("section", tag(empty, "") + tag(empty, "")) + tag("div", "To")));
  for (const name of blocks) out.push(box(tag(name, "Ada", "flex: 1") + tag(name, "To", "margin: 0") + tag("strong", "x") + "a", "display: flex; align-items: center"));
  // Products that reach a whole 1/64 px only after rounding to 32 bits.
  for (const [name, size] of [["h6", 55.8], ["h6", 111.6], ["h5", 132.6]]) out.push(box(tag(name, "") + tag("div", "x"), `font-size: ${size}px; display: flex; flex-direction: column`));
  for (const [width, size] of [[2.01, 12.5], [2.5, 8.9]]) out.push(box(tag("div", "", `width: ${width}em; height: 9px`), `font-size: ${size}px`));

  const own = () => {
    const styles = [];
    const add = (chance, name, list) => some(chance) && styles.push(`${name}: ${pick(list)}`);
    add(0.2, "margin", ["0", "0 0 0.5em", "10px", "0 auto", "-5px 0"]);
    add(0.1, "margin-top", ["0", "1em", "-0.5em", "3px"]);
    add(0.1, "margin-bottom", ["0", "2em"]);
    add(0.15, "font-size", ["1em", "30px", "80%", "1.2rem"]);
    add(0.15, "font-weight", ["400", "700", "normal", "bold", "bolder", "lighter", "900", "300"]);
    add(0.15, "line-height", ["1", "1.2", "30px"]);
    add(0.1, "padding", ["1px", "0.5em", "0 10px"]);
    add(0.1, "width", ["200px", "50%"]);
    add(0.1, "text-align", ["center", "right"]);
    add(0.08, "display", ["flex"]);
    return styles.join("; ");
  };
  const line = (depth) => {
    let text = "";
    for (let n = 1 + Math.floor(next() * 3); n > 0; n--) {
      if (some(0.4) && depth < 3) text += tag(pick([...inlines, "span"]), line(depth + 1), some(0.3) ? pick(["font-weight: 400", "font-size: 1.2em", "color: red", "font-weight: lighter", "font-weight: bolder"]) : "");
      else for (let k = 1 + Math.floor(next() * 4); k > 0; k--) text += gap().replace("\n", " ") + pick(words) + (some(0.5) ? " " : "");
    }
    return text;
  };
  const tree = (depth) => {
    let inner = "";
    for (let n = 1 + Math.floor(next() * 3); n > 0; n--) {
      const kind = next();
      if (kind < 0.55 || depth > 3) inner += tag(pick([...headings, "p", "p", "p", "figcaption"]), some(0.1) ? "" : line(0), own());
      else inner += tag(pick([...sections, "div", "blockquote", "figure"]), tree(depth + 1), some(0.3) ? pick(["display: flex", "display: flex; flex-direction: column; gap: 8px", "padding: 10px", "border: 2px solid red", "overflow: hidden"]) : own());
    }
    return inner;
  };
  while (out.length < Number(process.argv[4] ?? 250)) out.push(box(tree(0), `font-size: ${pick(["20px", "16px", "13.3px", "11px"])}; font-weight: ${pick(["400", "400", "700", "300", "500"])}`));
  return out;
}

/** Lists without markers, and text in the other tags. */
function listLayouts() {
  const box = (inner, style = "") => `<div style="position: relative; width: 640px; height: 360px"><div style="font-family: 'Poppins'; font-size: 20px; list-style: none; ${style}">${inner}</div></div>`;
  const tag = (name, inner, style = "") => `<${name}${name === "a" ? ' href="#a"' : ""}${style ? ` style="${style}"` : ""}>${inner}</${name}>`;
  // An element in a list has the marker of its list again.
  const list = (name, inner, style = "") => tag(name, inner, `list-style: none${style ? `; ${style}` : ""}`);
  const inlines = ["em", "i", "cite", "dfn", "var", "small", "big", "label", "abbr", "strong", "a"];
  const lists = ["ul", "ol", "menu"];
  const out = [];
  for (const name of inlines) for (const own of ["", "font-style: normal", "font-size: 24px", "font: italic 700 18px/1.5 'Poppins'"]) out.push(box(`Va ${tag(name, "Ada", [own, name === "a" ? "text-decoration: none" : ""].filter(Boolean).join("; "))}To`));
  for (const name of [...lists, "dl", "address"]) for (const own of ["", "margin: 0", "padding: 0", "font-size: 24px", "font-size: smaller", "display: flex", "display: flex; flex-direction: column; gap: 4px"]) out.push(box(list(name, tag(name === "dl" ? "dd" : name === "address" ? "p" : "li", "Ada") + tag(name === "dl" ? "dt" : "div", "To"), own) + tag("div", "Va")));
  for (const a of [...lists, "dl"]) for (const b of [...lists, "dl"]) out.push(box(list(a, tag("li", "Ada" + list(b, tag("li", "To"))) + tag("div", list(b, tag("li", "Va")))) + tag("p", "x")));
  const own = () => {
    const styles = [];
    const add = (chance, name, values) => some(chance) && styles.push(`${name}: ${pick(values)}`);
    add(0.2, "margin", ["0", "0 0 0.5em", "10px", "-5px 0"]);
    add(0.2, "padding", ["0", "1px", "0 10px", "0.5em"]);
    add(0.15, "font-size", ["1em", "30px", "80%", "smaller", "larger"]);
    add(0.1, "line-height", ["1", "30px"]);
    add(0.1, "font-style", ["italic", "normal"]);
    add(0.1, "display", ["flex", "list-item", "block"]);
    add(0.1, "width", ["200px", "50%"]);
    add(0.05, "text-align", ["center"]);
    return styles.join("; ");
  };
  const line = (depth) => {
    let text = "";
    for (let n = 1 + Math.floor(next() * 3); n > 0; n--) {
      const name = pick(inlines);
      const css = [name === "a" ? "text-decoration: none" : "", some(0.3) ? pick(["font-weight: 400", "font-size: 1.2em", "font-style: normal", "font-style: italic", "font-size: larger"]) : ""].filter(Boolean).join("; ");
      if (some(0.45) && depth < 3 && name !== "a") text += tag(name, line(depth + 1), css);
      else if (name === "a" && depth === 0) text += tag(name, `${pick(words)} ${pick(words)}`, css);
      else for (let k = 1 + Math.floor(next() * 4); k > 0; k--) text += gap().replace("\n", " ") + pick(words) + (some(0.5) ? " " : "");
    }
    return text;
  };
  const items = (depth) => {
    let inner = "";
    for (let n = 1 + Math.floor(next() * 3); n > 0; n--) {
      const kind = next();
      if (kind < 0.15) inner += tag("dl", tag("dt", line(1), own()) + tag("dd", depth < 3 && some(0.4) ? blocks(depth + 1) : line(1), own()), own());
      else inner += tag(pick(["li", "li", "li", "div"]), (some(0.85) ? line(0) : "") + (depth < 3 && some(0.4) ? blocks(depth + 1) : ""), own());
    }
    return inner;
  };
  const blocks = (depth) => {
    let inner = "";
    for (let n = 1 + Math.floor(next() * 2); n > 0; n--) inner += some(0.75) ? list(pick(lists), items(depth), own()) : some(0.5) ? tag("address", line(0), own()) : tag("p", line(0), own());
    return inner;
  };
  while (out.length < Number(process.argv[4] ?? 400)) out.push(box(blocks(0), `font-size: ${pick(["20px", "16px", "13.3px", "11px"])}`));
  return out;
}

/** Texts with balanced lines. With boxes, there is more in the lines: padding, margins, inline blocks and kept spaces. */
function balanceLayouts(withBoxes) {
  const out = [];
  const text = (most) => Array.from({ length: 1 + Math.floor(next() * most) }, () => pick(words)).join(" ");
  while (out.length < Number(process.argv[4] ?? 400)) {
    const css = [`font-family: ${pick(["'Poppins'", "'PT Serif'"])}`, `font-size: ${pick(["20px", "16px", "13.3px", "27px", "33.7px"])}`, `text-align: ${pick(["left", "left", "center", "right"])}`];
    if (some(0.2)) css.push(`letter-spacing: ${pick(["1px", "-0.4px", "0.07em"])}`);
    if (some(0.2)) css.push(`line-height: ${pick(["1.3", "30px"])}`);
    // On the box itself or from the one around it, and in boxes that are as wide as their text.
    const isAbove = some(0.2), width = `${120 + Math.floor(next() * 400)}${pick(["", ".5", ".25", ".015625"])}px`;
    css.push(some(0.15) ? `position: absolute; left: 0; top: 0; max-width: ${width}` : `width: ${width}`);
    if (!isAbove) css.push("text-wrap: balance");
    if (withBoxes) css.push(...(some(0.3) ? [`white-space: ${pick(["pre-wrap", "pre-line"])}`] : []));
    let inner = text(24);
    if (withBoxes) {
      for (let n = 1 + Math.floor(next() * 2); n > 0; n--) {
        if (some(0.4)) inner += ` <span style="display: inline-block; width: ${pick(["30px", "77.7px", "11px"])}; height: 12px"></span> ${text(9)}`;
        else inner += ` <span style="${pick(["padding: 0 11px 0 7px", "padding-left: 20px", "margin-left: 9px", "border: 2px solid red", "margin: 0 -3px"])}">${text(5)}</span> ${text(9)}`;
        if (some(0.3)) inner += `   ${text(4)}\n${text(4)}`;
      }
    }
    for (let n = Math.floor(next() * 3); n > 0; n--) inner += `${gap()}<span style="${look(false).join("; ")}">${gap()}${text(6)}${gap()}</span>${gap()}${text(9)}`;
    if (some(0.2)) inner += `<br />${text(20)}`;
    if (some(0.05)) inner += `<br />${text(20)}`;
    out.push(`<div style="position: relative; width: 640px; height: 360px${isAbove ? "; text-wrap: balance" : ""}"><div style="${css.join("; ")}">${inner}</div></div>`.replaceAll("\n", "&#10;"));
  }
  return out;
}

/** Texts with balanced lines that can end with an element, its side, its space or an absolute box. */
function endLayouts() {
  const out = [];
  const short = ["P.", "P.", "AV", "end.", "the", "quick", "lazy", "home", "I", "a", "town", "T,", "Ada", "To", "Yo", "well-known", "11:45"];
  const text = (most) => Array.from({ length: 1 + Math.floor(next() * most) }, () => pick(short)).join(" ");
  while (out.length < Number(process.argv[4] ?? 400)) {
    let inner = text(9);
    for (let n = 1 + Math.floor(next() * 3); n > 0; n--) {
      const size = 1 + Math.floor(next() * 24);
      const open = `<span style="${pick(["", "font-size: 14px", "background-color: #eee", `padding: 0 ${size}px`, `padding-right: ${size}px`, `margin-right: ${size}px`, "border: 1px solid red"])}">`;
      const box = `<b style="position: absolute; width: ${pick(["20px", "90px"])}; height: 7px"></b>`;
      inner += pick([` ${open}${text(4)}</span> `, ` ${open}${text(4)} </span>`, `<span style="${pick(["", "font-size: 14px", "background-color: #eee"])}"> </span>`, ` ${box}`, `${box} `, `<span> ${box}</span>`, ` <span>${box}${text(3)}</span> `, `-${box}`]) + text(8);
    }
    const spaces = some(0.15) ? `; white-space: ${pick(["pre-wrap", "pre-line"])}` : "";
    out.push(`<div style="position: relative; width: 640px; height: 360px"><div style="font-family: ${pick(["'PT Serif'", "'PT Serif'", "'Poppins'"])}; font-size: ${pick(["33.7px", "20px", "13.3px"])}; text-align: ${pick(["left", "left", "center", "right"])}; width: ${170 + Math.floor(next() * 380)}px; text-wrap: balance${spaces}">${inner}</div></div>`);
  }
  return out;
}

/** Texts in which some elements keep their spaces and others do not: chosen borders between the two, then random ones. */
function twoSpacesLayouts() {
  const out = [];
  const kept = (inner, style = "") => `<span style="white-space: pre-wrap${style}">${inner}</span>`;
  const usual = (inner, style = "") => `<span style="white-space: normal${style}">${inner}</span>`;
  const box = (css, inner) => out.push(`<div style="position: relative; width: 640px; height: 360px"><div style="${css}">${inner}</div></div>`.replaceAll("\n", "&#10;"));
  // Wide enough for all of it, for the first word with a space or two, and for less than that.
  const chosen = [`Ada ${kept("town")}`, `Ada ${kept(" town")}`, `${kept("Ada ")} town`, `${kept("Ada ")}town`, `Ada  ${kept("town  home")}  To`, `Ada ${kept("\ntown")}`, `${kept("Ada\n")} town`, `${kept("Ada\ntown")}`, `Ada${kept(" ")} town`, `Ada ${kept(" ")} town`, `Ada${kept("  ")}town`, `Ada ${kept("  town  ")} `, ` ${kept(" Ada ")} `];
  for (const align of ["left", "center", "right"]) for (const inner of chosen) for (const width of [400, 90, 50, 43]) box(`font-family: 'PT Serif'; font-size: 20px; text-align: ${align}; width: ${width}px`, inner);
  for (const inner of [`Ada ${usual("town")}`, `Ada ${usual(" town")}`, `${usual("Ada ")} town`, `${usual("Ada ")}town`, `Ada\n${usual(" town\nhome")}\nTo`, `Ada${usual(" ")} town`]) for (const width of [400, 90, 43]) box(`font-family: 'PT Serif'; font-size: 20px; white-space: pre-wrap; text-align: right; width: ${width}px`, inner);
  const count = out.length + Number(process.argv[4] ?? 600);
  while (out.length < count) {
    const css = [`font-family: ${pick(["'Poppins'", "'PT Serif'"])}`, `font-size: ${pick(["20px", "16px", "13.3px", "27px", "33.7px"])}`, `text-align: ${pick(["left", "center", "right"])}`, `width: ${60 + Math.floor(next() * 380)}${pick(["", ".5", ".25", ".015625"])}px`];
    const isKept = some(0.3);
    if (isKept) css.push("white-space: pre-wrap");
    if (some(0.15)) css.push(`letter-spacing: ${pick(["1px", "-0.4px", "0.07em"])}`);
    const text = (most) => {
      let line = pick(["", "", " ", "  ", "\n"]);
      for (let n = 1 + Math.floor(next() * most); n > 0; n--) line += pick(words) + (n > 1 ? pick([" ", " ", " ", " ", "  ", "\n", " \n "]) : pick(["", "", " ", "  ", "\n"]));
      return line;
    };
    const part = (depth) => {
      const css = [some(0.75) ? `white-space: ${pick(["pre-wrap", "pre-wrap", "normal"])}` : "", some(0.2) ? `font-size: ${pick(["15px", "1.2em"])}` : "", some(0.15) ? "font-weight: 700" : "", some(0.1) ? "padding: 0 7px 0 3px" : ""].filter(Boolean).join("; ");
      const inner = some(0.08) ? pick([" ", "  "]) : text(5) + (depth < 1 && some(0.25) ? part(depth + 1) + (some(0.5) ? text(3) : "") : "");
      return `<span style="${css}">${inner}</span>`;
    };
    let inner = some(0.7) ? text(6) : "";
    for (let n = 1 + Math.floor(next() * 2); n > 0; n--) inner += part(0) + (some(0.7) ? text(5) : "");
    // Only texts with both kinds. The others are in the other files.
    if (inner.includes(isKept ? "white-space: normal" : "white-space: pre-wrap")) box(css.join("; "), inner);
  }
  return out;
}

const layouts = [];
if (process.argv[2] === "again") layouts.push(...readFileSync(process.argv[3], "utf8").split("\n").filter((line) => line.startsWith("<")));
else if (process.argv[2] === "spacing") layouts.push(...spacingLayouts());
else if (process.argv[2] === "tags") layouts.push(...tagLayouts());
else if (process.argv[2] === "lists") layouts.push(...listLayouts());
else if (process.argv[2] === "two-spaces") layouts.push(...twoSpacesLayouts());
else if (process.argv[2] === "balance-ends") layouts.push(...endLayouts());
else if (process.argv[2].startsWith("balance")) layouts.push(...balanceLayouts(process.argv[2] === "balance-boxes"));
else if (process.argv[2] !== "edges") for (let n = Number(process.argv[4] ?? 400); n > 0; n--) layouts.push(`<div style="position: relative; width: 640px; height: 360px">${block(0)}</div>`.replaceAll("\n", "&#10;"));

const browser = await launch();

async function open() {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(`${REPO}/${isRanges ? "pkg/scene/testdata/ranges/fonts.html" : "fixtures/layout/text-breaks.html"}`).href);
  await page.addStyleTag({ content: `@font-face { font-family: Cuts; src: url(${pathToFileURL(`${REPO}/pkg/font/testdata/cuts_usual.ttf`).href}) }` });
  if (["lists", "again"].includes(process.argv[2])) await page.addStyleTag({ content: ["Regular", "Bold"].map((name) => `@font-face { font-family: Poppins; font-style: italic; font-weight: ${name === "Bold" ? 700 : 400}; src: url(${pathToFileURL(`${REPO}/fixtures/fonts/ptserif/PT_Serif-Web-${name}.ttf`).href}) }`).join(" ") });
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
    // The parser moves some tags, such as a <div> in a <p>. Then this is not the layout that we test.
    const tags = (text) => text.match(/<\/?[a-z]\w*/g)?.join() ?? "";
    if (tags(document.body.innerHTML) !== tags(html)) throw new Error(`The HTML parser changes ${html}`);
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

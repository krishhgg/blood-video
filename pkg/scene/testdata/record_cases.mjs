// Records what `text-transform` makes of a text in Chromium, for case_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_cases.mjs > pkg/scene/testdata/cases.tsv
//
// Arguments are the seed and the number of random texts and pages. A line has the value of the property, a text, and
// the text that is shown (`innerText`). All letters whose case we know are there, each between other letters, with
// every sign we know between letters and after a space, and random texts. Lines with `page` have elements around which
// the property has this value, and the lines of text that are shown, in alphabetical order. The last line has the
// languages that change the letters in another way, of all names with two letters and a few longer ones.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = Number(process.argv[2] ?? 1) >>> 0;
const next = () => {
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), state | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const pick = (list) => list[Math.floor(next() * list.length)];
const count = Number(process.argv[3] ?? 1500);

const letters = [];
for (const [from, to] of [[0x41, 0x5a], [0x61, 0x7a], [0xaa, 0xaa], [0xb5, 0xb5], [0xba, 0xba], [0xc0, 0xd6], [0xd8, 0xf6], [0xf8, 0x17f], [0x1a0, 0x1a1], [0x1af, 0x1b0], [0x1cd, 0x1dc], [0x218, 0x21b], [0x386, 0x386], [0x388, 0x38a], [0x38c, 0x38c], [0x38e, 0x38f], [0x391, 0x3a1], [0x3a3, 0x3af], [0x3b1, 0x3ce], [0x400, 0x481], [0x48a, 0x52f], [0x1e00, 0x1e95], [0x1ea0, 0x1eff]]) {
  for (let c = from; c <= to; c++) letters.push(String.fromCodePoint(c));
}
const signs = [..."!\"#$%&'()*+,-./0123456789:;<=>?@[\\]^_`{|}~\u00a0¡¢£¤¥¦§¨©«¬®¯°±²³´¶·¹»¼½¾¿×÷\u2007‐‑‒–—‘’‚‛“”„‟†‡•․‥…\u202f‰′″‹›‼‽€₺₿℃℅℉№℗℠™←↑→↓∀∂∈∑−∓√∞≈≠≤≥①②■●★"];

const cases = [];
for (let i = 0; i < letters.length; i += 40) {
  const some = letters.slice(i, i + 40);
  cases.push(["uppercase", some.join("")], ["lowercase", some.filter((c) => c !== "İ").join("")], ["capitalize", some.join(" ")], ["capitalize", some.map((c) => `a${c}b`).join(" ")]);
}
for (const c of signs) {
  cases.push(["capitalize", `a${c}b 1${c}b a ${c}b ${c}1b a${c}`], ["lowercase", `ΑΣ${c} ΑΣ${c}Α Α${c}Σ ${c}Σ ΑΣ ${c}`], ["uppercase", `a${c}b`]);
}
const greek = [..."ΑΑΑΣΣΣΣΣαa ", ..."'.:-1’", ...signs];
const latin = [..."aabcijßŉéσж 1", ..."'’_-.\u202f", ...signs];
for (let n = 0; n < count; n++) {
  const [value, list] = pick([["lowercase", greek], ["capitalize", latin], ["capitalize", latin]]);
  let text = "";
  for (let k = 2 + Math.floor(next() * 7); k > 0; k--) text += pick(next() < 0.8 ? list.slice(0, 19) : next() < 0.5 ? letters.filter((c) => c !== "İ") : signs);
  if (text.trim()) cases.push([value, text]);
}

// Elements inside each other, with letters and signs that join them.
const absolute = "position: absolute; left: 0; top: 0";
const styles = [["span", ""], ["span", ""], ["span", "text-transform: none"], ["span", "text-transform: uppercase"], ["span", "padding: 0 1px"], ["div", absolute], ["div", absolute], ["div", `${absolute}; display: flex`], ["div", ""], ["div", "display: flex"], ["span", "display: none"]];
const latinPieces = ["a", "b", "xy", "c d", " ", " e", "f ", "'", "’g", "h'", "1", "2k", "-", "_", "m.n", "ß", "é"];
const inside = (depth, pieces = latinPieces) => {
  let html = "";
  for (let k = 1 + Math.floor(next() * 3); k > 0; k--) {
    const kind = next();
    if (depth > 0 && kind < 0.5) {
      const [tag, style] = pick(depth > 2 ? styles : styles.filter(([tag, style]) => tag === "span" || style.startsWith(absolute)));
      html += `<${tag} style="${style}">${inside(depth - 1, pieces)}</${tag}>`;
    } else if (kind < 0.55) html += pick(["<br />", '<img src="lantern.png" style="width: 9px; height: 9px" />', `<img src="lantern.png" style="${absolute}; width: 9px" />`]);
    else html += pick(pieces);
  }
  return html;
};
const pages = [];
for (let n = 0; n < count; n++) pages.push(inside(3));
// Every three of these beside each other, and random rows.
const pieces = [`<div style="${absolute}">a</div>`, `<div style="${absolute}"><span style="">x</span></div>`, " ", '<span style=""></span>', '<span style=""> </span>', "b", "<br />", '<div style="">c</div>', '<span style="">d </span>'];
for (const a of pieces) for (const b of pieces) for (const c of pieces) pages.push(a + b + c);
for (const a of pieces) for (const b of pieces) for (const c of pieces) pages.push(a + b + pieces[0] + c + pieces[1]);
for (let n = 0; n < count; n++) pages.push(Array.from({ length: 4 + Math.floor(next() * 4) }, () => pick(pieces)).join(""));
// The other values, each with words in two texts, all that can be between those, and random elements.
const others = [];
const between = ["", "<!---->", '<span style=""></span>', `<div style="${absolute}"></div>`, `<div style="${absolute}">Α</div>`, '<img src="lantern.png" style="width: 9px; height: 9px" />', "<br />", '<span style="text-transform: none">Α</span>', "<span style=\"\">'</span>", '<div style="display: inline-block"></div>', '<div style="display: inline-flex"></div>'];
const words = [["Ο", "Σ"], ["ΟΣ", "Α"], ["ΟΣ", ""], ["", "Σ"], ["Ο", "ΣΑ"], ["ΟΣ'", "Α"], ["Ο'", "Σ"], ["ΟΣ", "'Α"], ["Ο", "'Σ"], ["ΟΣ", " Α"], ["Ο ", "Σ"], ["ß", "a"], ["a", "ß"], ["ß", "ß"], ["ŉ", "é"], ["É", "ά"]];
for (const value of ["lowercase", "uppercase"]) {
  for (const middle of between) for (const [a, b] of words) others.push([value, `${a}${middle}<span style="">${b}</span>`], [value, `<span style="">${a}</span>${middle}${b}`]);
  for (let n = 0; n < count / 3; n++) others.push([value, inside(3, ["Ο", "ΟΣ", "ΟΣ", "Σ", "Σ", "Α", "ΣΑ ", " Σ", "'", "Σ'", "’Σ", "1", "-", "ß", "É", "ŉ"])]);
}

const browser = await launch();
const page = await browser.newPage();
await page.setContent('<div id="root" style="width: 2000px"></div>');
const shown = (list) => page.evaluate((list) => {
  const root = document.getElementById("root");
  return list.map(([language, value, text]) => {
    root.lang = language;
    if (value === "page") root.innerHTML = text;
    else {
      const span = document.createElement("span");
      span.style.cssText = `text-transform: ${value}; white-space: pre`;
      span.textContent = text;
      root.replaceChildren(span);
    }
    return root.innerText;
  });
}, list);
for (const [i, text] of (await shown(cases.map(([value, text]) => ["en", value, text]))).entries()) console.log(`${cases[i].join("\t")}\t${text}`);
const allPages = [...pages.map((html) => ["capitalize", html]), ...others];
for (const [i, text] of (await shown(allPages.map(([value, html]) => ["en", "page", `<div style="text-transform: ${value}">${html}</div>`]))).entries()) {
  const lines = text.split("\n").map((line) => line.replace(/^ +| +$/g, "")).filter(Boolean);
  const [value, html] = allPages[i];
  // Bytes in UTF-8 have the order of the characters.
  console.log(`page ${value}\t${html}\t${lines.sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b))).join("|")}`);
}
const names = ["tur", "aze", "ell", "gre", "lit", "nld", "dut", "crh", "und", "en-GB", "tr-TR", "TR", "el-GR", "nl-BE", "en-tr"];
for (let a = 97; a < 123; a++) for (let b = 97; b < 123; b++) names.push(String.fromCharCode(a, b));
const texts = [letters.join(" "), "ij ijs i ì í ĩ ΑΣ ά ή ϊ ΰ ώ η ή ʼn į̇ j̇ n-athair nAthair bhFuil οδός"];
const values = ["uppercase", "lowercase", "capitalize"];
const all = await shown(["en", ...names].flatMap((name) => values.flatMap((value) => texts.map((text) => [name, value, text]))));
const n = values.length * texts.length;
console.log(`languages\t${names.filter((_, i) => all.slice(0, n).join() !== all.slice((i + 1) * n, (i + 2) * n).join()).sort().join(" ")}`);
await browser.close();

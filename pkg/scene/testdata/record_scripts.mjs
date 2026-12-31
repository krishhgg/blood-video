// Writes the layouts of paragraph-scripts.txt: texts in several scripts, over elements, sizes and lines.
//
//   node pkg/scene/testdata/record_scripts.mjs > texts.txt
//   node pkg/scene/testdata/record_text.mjs again texts.txt > pkg/scene/testdata/paragraph-scripts.txt
//
// The font is pkg/font/testdata/cuts_usual.ttf. All its glyphs are one em wide, and it kerns by 0.02 em in Latin,
// 0.04 em in Cyrillic, 0.08 em in Greek and 0.01 em by its default rules, between two characters of one script. The
// recording has the width of each piece of text, so it holds the sum of these. A piece of one character shows
// nothing, and two mistakes in one piece could cancel out.
let state = 24;
const next = () => (state = (state * 48271) % 2147483647);
const pick = (list) => list[next() % list.length];
const LETTERS = ["a", "а", "α"];
const page = (inner, width) => `<div style="position: relative; width: 640px; height: 360px"><div style="font-family: 'Cuts'; font-size: 50px; line-height: 60px; width: ${width}px">${inner}</div></div>`;
const signs = (n, list) => Array.from({ length: n }, () => pick(list)).join("");
const span = (inner, size) => `<span${size ? ` style="font-size: ${size}"` : ""}>${inner}</span>`;
const out = new Set();

// A letter, and signs on the other side of a border: an element, one of another size, a <br>, a wrapped line.
const borders = [(a, b) => a + span(b), (a, b) => span(a) + b, (a, b) => a + span(b, "25px"), (a, b) => span(a, "25px") + b, (a, b) => `${a}<br />${b}`, (a, b) => page(`${a} ${b}`, 175)];
for (const border of borders) for (const letter of LETTERS) for (const other of ["", ...LETTERS]) for (const [a, b] of [[`${letter},,`, `,,,${other}`], [",,,", `,,${letter}`]]) {
  const inner = border(a, b);
  out.add(inner.startsWith("<div") ? inner : page(inner, 600));
}
// An absolute box has a text of its own.
for (const letter of LETTERS) for (const other of LETTERS) out.add(page(`${letter},,<span style="position: absolute; left: 0; top: 200px">${other},,</span>,,,`, 600));
// Brackets: a second closing one, one inside of another, and one that was never opened.
for (const a of LETTERS) for (const b of LETTERS) for (const c of LETTERS) for (const text of [`(${a})${b}),,`, `${a}(${b}),,${c},)`, `${a}(${b}(${c}),,),,`, `(${a}(${b})${c})),,`, `${a}),,(${b}),,`]) out.add(page(text, 600));
// No letter at all, also if only one element has signs that are not plain.
for (const [a, b] of [[",,", ",,"], ["1,", "–,"], [",,", "₽,"], ["€€", ",,"], ["₽₽", "€€"]]) for (const border of borders) {
  const inner = border(a, b);
  out.add(inner.startsWith("<div") ? inner : page(inner, 600));
}
// By chance.
while (out.size < 900) {
  let inner = "";
  for (let n = 2 + (next() % 4); n > 0; n--) {
    const text = signs(1 + (next() % 5), [...LETTERS, "а", "1", ",", ",", "(", ")", ")", "–", "₽"]);
    inner += pick([text, span(text), span(text, "25px"), span(text + span(signs(2, [",", ")", "a", "α"]))), `${text}<br />`, `${text} `, `${text} `]);
  }
  out.add(page(`${inner.trimEnd().replace(/(<br \/>)+$/, "")},`, pick([175, 300, 600])));
}
console.log([...out].join("\n"));

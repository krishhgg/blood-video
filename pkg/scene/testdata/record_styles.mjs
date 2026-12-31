// Writes the layouts of ranges-styles.txt: italic text and font sizes in families with several files.
//
//   node pkg/scene/testdata/record_styles.mjs > ranges-texts.txt
//   node pkg/scene/testdata/record_text.mjs again ranges-texts.txt > pkg/scene/testdata/ranges-styles.txt
//
// The families are those for ranges-own.txt in ranges/fonts.html. "Own Sans" has its capitals from another file, and
// its italic files have no Cyrillic letters. PT Serif kerns "AV", "Va" and "To", so a border shows whether the letters
// on its two sides get their glyphs together.
let state = 17;
const next = () => (state = (state * 48271) % 2147483647);
const pick = (list) => list[next() % list.length];
const out = new Set();
const page = (inner, style) => `<div style="position: relative; width: 640px; height: 360px"><div style="${style}">${inner}</div></div>`;
const span = (inner, style) => `<span${style ? ` style="${style}"` : ""}>${inner}</span>`;
// A browser keeps a size in 32 bits.
const bit = (size) => 2 ** (Math.floor(Math.log2(size)) - 23);
const sizes = (size) => ["1em", `${size}px`, `${size + bit(size)}px`, `${size - bit(size)}px`, `${size + bit(size) / 4}px`, `${size + 0.01}px`, "0.8em", "larger"];
const families = ["'Own Sans', 'Own Serif'", "'Own Serif', 'Own Sans'", "'Own Serif'"];

// Two letters over the border of an element, of one file or of two.
for (const size of [20, 40]) for (const family of families.slice(0, 2)) for (const [a, b] of [["A", "V"], ["V", "a"], ["а", "A"], ["o", "o"]]) for (const own of sizes(size)) out.add(page(a + span(b, `font-size: ${own}`) + a, `width: 600px; font-family: ${family}; font-size: ${size}px`));
for (const family of families) for (const text of ["AV", "Va To", "да", "A да V", "Tда"]) for (const inner of [text, span(text, "font-style: italic"), `A${span(text, "font-style: italic")}V`, span(`A${span(text, "font-style: normal")}V`, "font-style: italic")]) out.add(page(inner, `width: 600px; font-family: ${family}; font-size: 33.7px`));
// By chance.
const words = ["AV", "Va", "To", "да", "Aд", "дV", "x", "AVAда", "Уа,", "(Va)", "a", "T"];
while (out.size < 400) {
  const size = pick([20, 13.3, 33.7]);
  const some = () => Array.from({ length: 1 + (next() % 3) }, () => pick(words)).join(pick([" ", " ", ""]));
  const own = () => [pick(["", `font-size: ${pick(sizes(size))}`, `font-size: ${pick(sizes(size))}`]), pick(["", "font-style: italic", "font-style: normal"]), pick(["", "", "", `font-family: ${pick(families)}`]), pick(["", "", "", "line-height: normal", "line-height: 1.2"])].filter(Boolean).join("; ");
  let inner = "";
  for (let n = 2 + (next() % 4); n > 0; n--) inner += pick([some(), span(some(), own()), span(some() + span(some(), own()) + some(), own())]) + pick(["", "", " "]);
  out.add(page(inner.trim(), `width: ${pick([90, 200, 600])}px; font-family: ${pick(families)}; font-size: ${size}px; line-height: ${pick(["normal", "normal", "1.3"])}${pick(["", "; font-style: italic"])}`));
}
console.log([...out].join("\n"));

// Writes the layouts of scripts-boxes.txt: texts in several scripts with images and inline blocks among them.
//
//   node pkg/scene/testdata/record_script_boxes.mjs > texts.txt
//   node pkg/scene/testdata/record_text.mjs again texts.txt > pkg/scene/testdata/scripts-boxes.txt
//
// The font is that of record_scripts.mjs: the width of a piece of text tells which script its characters have.
const LETTERS = ["a", "а", "α"];
const page = (inner, width) => `<div style="position: relative; width: 640px; height: 360px"><div style="font-family: 'Cuts'; font-size: 50px; line-height: 60px; width: ${width}px">${inner}</div></div>`;
const block = (inner) => `<span style="display: inline-block; width: 60px; height: 30px">${inner}</span>`;
const boxes = ['<img src="lantern.png" style="width: 20px; height: 20px" />', block(""), block("a"), block("а"), block(",,")];
const out = new Set();
for (const box of boxes) {
  for (const width of [600, 200]) {
    for (const a of LETTERS) {
      for (const b of ["", ...LETTERS]) out.add(page(`${a},,${box},,,${b}`, width)), out.add(page(`,,,${box},,${a}${b}`, width));
      for (const b of LETTERS) out.add(page(`(${a}${box}${b}),,`, width)), out.add(page(`${a}(${box})${b}(${box},)`, width));
    }
    // No letter, with signs that are common and with others.
    for (const [a, b] of [[",,,", ",,"], ["11,", ""], ["", ",,,"], ["₽,,", ",,"], [",,", "€€,"], ["(,,", ",)"]]) out.add(page(`${a}${box}${b}`, width));
  }
}
console.log([...out].join("\n"));

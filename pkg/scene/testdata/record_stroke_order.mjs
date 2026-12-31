// Records in which order Chromium draws letters and the lines around them, `-webkit-text-stroke`, for `Painter.text`.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_stroke_order.mjs > pkg/scene/testdata/stroke-order.tsv
//
// Each case is drawn once as a whole, and once for each possible answer as texts on each other that have only a fill or only a line.
// Each row: the question, the font, its size, the line, how far the letters are pulled over each other, the background, and the
// answers with the same bytes. Two answers mean that the case cannot tell them apart.
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";
import { decode } from "../../../tools/reference/lib/compare.mjs";
const browser = await launch(), page = await browser.newPage({ viewport: { width: 640, height: 420 } });
const url = (file) => `data:font/ttf;base64,${readFileSync(`fixtures/fonts/${file}`).toString("base64")}`;
// "Half" has only A to M.
const faces = [["Poppins", "poppins/Poppins-Bold.ttf", ""], ["PT Serif", "ptserif/PT_Serif-Web-Regular.ttf", ""], ["Half", "poppins/Poppins-Bold.ttf", "; unicode-range: U+41-4D"]];
await page.setContent(`<!doctype html><html lang="en"><style>${faces.map(([name, file, range]) => `@font-face { font-family: "${name}"; src: url(${url(file)})${range} }`).join("")} body { margin: 0 } .t { position: absolute; left: 30px; top: 20px; white-space: pre }</style><body>`);
await page.evaluate(() => Promise.all([...document.fonts].map((font) => font.load())));
const lines = [`# ${browser.version()}`];

async function shot(html, background) {
  await page.evaluate(([html, color]) => { document.body.style.background = color; document.body.innerHTML = html; }, [html, background]);
  return Buffer.from(decode(await page.screenshot()).data);
}
async function ask(question, about, background, whole, answers) {
  const wanted = await shot(whole, background), same = [];
  for (const [name, html] of Object.entries(answers)) if (wanted.equals(await shot(html, background))) same.push(name);
  lines.push([question, ...about, background, same.join(", ")].join("\t"));
}

const [YELLOW, NAVY, RED, GREEN] = ["#f4b400", "#1b2a3c", "#c0566a", "#2a9d5c"];
for (const background of ["#ffffff", "#101828"]) for (const [font, size] of [["Poppins", 90], ["PT Serif", 90], ["Poppins", 48]]) for (const width of ["3px", "0.16em"]) for (const pull of [-0.35, -0.6]) {
  const about = [font, size, width, pull], fill = `color: ${YELLOW};`, line = (color) => `-webkit-text-stroke: ${width} ${color};`;
  const text = (css, html) => `<div class="t" style="font: ${size}px/1.4 '${font}'; ${css}">${html}</div>`;

  // An element between two pieces of text. `only` draws one of the three, and of it only the fill or the line.
  const parts = ["AWA", "VEO", "HAM"], colors = [[YELLOW, NAVY], [RED, GREEN], [YELLOW, NAVY]], margin = `margin-left: ${pull}em;`;
  const only = ([i, kind]) => text("color: transparent;", parts.map((part, j) => `<span style="${j ? margin : ""}${j !== i ? "" : kind === "fill" ? `color: ${colors[i][0]};` : line(colors[i][1])}">${part}</span>`).join(""));
  const inside = (own) => text(fill + line(NAVY), `AWA<span style="${margin}color: ${RED}; -webkit-text-stroke-color: ${GREEN};${own}">VEO</span><span style="${margin}">HAM</span>`);
  const order = (...list) => list.map(only).join(""), F = (i) => [i, "fill"], L = (i) => [i, "line"];
  await ask("element", about, background, inside(""), { "text after text": order(F(0), L(0), F(1), L(1), F(2), L(2)), "all fills first": order(F(0), F(1), F(2), L(0), L(1), L(2)) });
  await ask("element with paint-order", about, background, inside("paint-order: stroke;"), { "its own order": order(F(0), L(0), L(1), F(1), F(2), L(2)), "that of the text around": order(F(0), L(0), F(1), L(1), F(2), L(2)), "for all": order(L(0), F(0), L(1), F(1), L(2), F(2)) });

  // One text that lies in two lines, which are closer than their letters are high.
  const low = `line-height: ${0.35 - pull / 6}; top: 90px;`, rows = ["AWAVE", "MOHAM"], row = (i, css) => text(`${low} color: transparent;`, rows.map((r, j) => (j === i ? `<span style="${css}">${r}</span>` : r)).join("\n"));
  await ask("two lines", about, background, text(low + fill + line(NAVY), rows.join("\n")), { "line after line": row(0, fill) + row(0, line(NAVY)) + row(1, fill) + row(1, line(NAVY)), "all fills first": row(0, fill) + row(1, fill) + row(0, line(NAVY)) + row(1, line(NAVY)) });

  // One text with letters of two files.
  const word = "ANBOMSEW", two = `font-family: Half, "PT Serif"; font-kerning: none; letter-spacing: ${pull / 2}em; color: transparent;`.replaceAll('"', "'"), whole = (css) => text(two + css, word);
  const files = (css) => [...word].map((_, i) => text(two, [...word].map((c, j) => (i === j ? `<span style="${css[0]}">${c}</span>` : c)).join("")) + text(two, [...word].map((c, j) => (i === j ? `<span style="${css[1]}">${c}</span>` : c)).join(""))).join("");
  await ask("two files", about, background, whole(fill + line(NAVY)), { "all fills first": whole(fill) + whole(line(NAVY)), "all lines first": whole(line(NAVY)) + whole(fill), "file after file": files([fill, line(NAVY)]) });
  await ask("two files with paint-order", about, background, whole(`${fill}${line(NAVY)}paint-order: stroke;`), { "all fills first": whole(fill) + whole(line(NAVY)), "all lines first": whole(line(NAVY)) + whole(fill), "file after file": files([line(NAVY), fill]) });
}
console.log(lines.join("\n"));
await browser.close();

// Records the size of text whose only font is `monospace`, for tags_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_mono.mjs > pkg/scene/testdata/mono.tsv
//
// Each line has the styles of elements inside of each other, with `>` between them, and the computed `font-size`,
// `margin-left` and `line-height` of the innermost, which has `margin-left: 1em` too.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const M = "font-family: monospace", P = "font-family: Poppins";
const SIZES = ["", "font-size: 1em", "font-size: 1.5em", "font-size: 80%", "font-size: smaller", "font-size: larger", "font-size: inherit", "font-size: initial", "font-size: unset", "font-size: 1rem", "font-size: 20px", "font-size: calc(1em + 2px)", "font-size: calc(1.5em)", "font-size: calc(80%)", "font-size: calc(50% + 0.5em)", "font-size: 0.2em", "font-size: 0", "line-height: 2", "line-height: 1.5em", "line-height: 150%", "line-height: 20px"];
const NAMES = ["monospace", "MONOSPACE", '"monospace"', "'monospace'", "monospace, monospace", "monospace, serif", "Poppins, monospace", "serif", "sans-serif", "ui-monospace", "Menlo", "initial", "inherit"];
const join = (...a) => a.filter(Boolean).join("; ");
const cases = [];
for (const name of NAMES) for (const around of ["", M, "font-size: 20px", P]) cases.push([around, `font-family: ${name}`]);
for (const size of SIZES) {
  cases.push([join(M, size)], [join(size, M)], [size, M], [M, size], [M, P, size], [M, join(P, size)], [join(M, size), P], [P, join(M, size), size]);
  for (const other of SIZES) cases.push([size, join(M, other)], [join(M, size), other], [join(M, size), join(P, other)], [join(M, size), P, M, other]);
}
for (const font of ["20px monospace", "1em monospace", "1.5em/2 monospace", "80%/1.5em monospace", "1em Poppins", "1em/1.5em Poppins", "inherit", "initial"]) for (const around of ["", M, P, "font-size: 20px", join(M, "font-size: 1.5em")]) cases.push([around, `font: ${font}`], [around, `font: ${font}`, M], [around, `font: ${font}`, P], [around, join(`font: ${font}`, M)]);
const seen = [...new Set(cases.map((c) => c.join(" > ")))];

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent('<!doctype html><html lang="en"><body></body></html>');
const lines = await page.evaluate((cases) => cases.map((chain) => {
  const all = chain.split(" > ").map((style) => { const e = document.createElement("div"); e.style.cssText = style; return e; });
  all.reduce((a, b) => a.appendChild(b));
  const last = all[all.length - 1];
  last.style.marginLeft = "1em";
  document.body.append(all[0]);
  const s = getComputedStyle(last), out = [chain, s.fontSize, s.marginLeft, s.lineHeight].join("\t");
  all[0].remove();
  return out;
}), seen);
console.log(lines.join("\n"));
await browser.close();

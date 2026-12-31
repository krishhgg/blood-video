// Records what `ch` is in px, for zero_width_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_zero_width.mjs > pkg/scene/testdata/zero-width.tsv
//
// Each line has the style of the parent, the style of the element, and the property, as the browser computes it.
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const files = [["Poppins", 400, "poppins/Poppins-Regular"], ["Poppins", 700, "poppins/Poppins-Bold"], ["PT Serif", 400, "ptserif/PT_Serif-Web-Regular"], ["PT Serif", 700, "ptserif/PT_Serif-Web-Bold"]];
const face = ([family, weight, file], more = "") => `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${file}.ttf`).toString("base64")});${more} }`;
const css = [...files.map((f) => face(f)), face(["Letters", 400, "poppins/Poppins-Regular"], " unicode-range: U+41-5A"), face(["Digits", 400, "poppins/Poppins-Regular"], " unicode-range: U+30-39"), face(["Space", 400, "poppins/Poppins-Regular"], " unicode-range: U+20")].join("\n");

const cases = [];
const add = (property, own, parent = "") => cases.push([parent, own, property]);
for (const family of ["Poppins", "'PT Serif'"]) for (const weight of [400, 700]) for (const size of ["1px", "7.3px", "12px", "13.33px", "16px", "20px", "33.7px", "64px", "100px", "255.5px", "300px", "0px"]) add("width", `font: ${weight} ${size} ${family}; width: 10ch`);
const font = "font: 20px Poppins; ";
for (const length of ["1ch", "-1ch", "0.5ch", "2.75ch", "calc(5 * -1ch)", "calc(1ch + 1px)", "calc(3ch - 1em)", "min(4ch, 1px)", "max(4ch, 1px)", "clamp(1ch, 5px, 3ch)", "calc(1ch / 3)", "1CH"]) add("margin-left", `${font}margin-left: ${length}`);
for (const more of ["letter-spacing: 3px", "word-spacing: 3px", "font-variant-numeric: tabular-nums", "font-kerning: none", "line-height: 3"]) add("width", `${font}${more}; width: 10ch`);
// The family that counts.
for (const families of ["Letters, 'PT Serif'", "Digits, 'PT Serif'", "Space, 'PT Serif'", "Missing, 'PT Serif'", "'PT Serif', Poppins", "Letters, Digits, 'PT Serif'"]) add("width", `font: 20px ${families}; width: 10ch`);
// In `font-size` the font of the parent counts, elsewhere that of the element, wherever it is written.
for (const parent of ["font: 20px Poppins", "font: 700 30px 'PT Serif'"]) {
  for (const own of ["font-size: 2ch", "font: 2ch 'PT Serif'", "font-size: calc(1ch + 4px)", "font-size: 2ch; font-family: 'PT Serif'; font-weight: 700"]) add("font-size", own, parent);
  for (const own of ["width: 10ch; font-size: 40px", "width: 10ch; font-family: 'PT Serif'", "width: 10ch; font-weight: 700", "font-size: 2ch; width: 10ch", "width: 10ch"]) add("width", own, parent);
}
for (const [property, own] of [["transform", "transform: translateY(calc(5 * -1ch))"], ["transform", "transform: translate(-50%, -50%) rotate(calc(360deg / 37 * 1)) translateY(calc(5 * -1ch))"], ["line-height", "line-height: 3ch"], ["letter-spacing", "letter-spacing: .1ch"], ["padding-top", "padding: 1ch"], ["border-top-width", "border: .5ch solid red"], ["row-gap", "display: flex; gap: 2ch"], ["border-top-left-radius", "border-radius: 1ch"], ["box-shadow", "box-shadow: 1ch 1ch 1ch red"], ["max-width", "max-width: 65ch"], ["text-indent", "text-indent: 2ch"]]) add(property, `${font}${own}`);

// Letters are drawn with at least 6 px if no element gave a size but a share.
for (const [parent, own] of [["font-family: Poppins", "font-size: 0.2em; width: 10ch"], ["font-family: Poppins; font-size: 0.5em", "font-size: 40%; width: 10ch"], ["font: 16px Poppins", "font-size: 0.2em; width: 10ch"], ["font-family: Poppins; font-size: 0.2em", "font-size: 2ch"]]) add(own.includes("width") ? "width" : "font-size", own, parent);

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1000, height: 600 }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><style>${css}</style><body style="margin: 0"><div id="outer"><div id="box"></div></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const lines = [];
for (const [parent, own, property] of cases) {
  const got = await page.evaluate(([parent, own, property]) => {
    const box = document.getElementById("box");
    box.parentElement.style.cssText = parent;
    box.style.cssText = own;
    return getComputedStyle(box).getPropertyValue(property);
  }, [parent, own, property]);
  lines.push([parent, own, property, got].join("\t"));
}
await browser.close();
console.log(lines.join("\n"));

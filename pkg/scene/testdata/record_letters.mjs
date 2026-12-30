// Records `letter-spacing` in % and `-webkit-text-stroke` without a line that can be seen, for letters_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_letters.mjs > pkg/scene/testdata/letters.tsv
//
// spacing: the style of the parent and of the element, its computed value, and by how many px ten letters get wider for each.
// value: a font size, a property, a value, and the computed width and colour of the stroke, or nothing if it is refused. The
//   element has the colour rgb(4, 5, 6). Then the same for a child with the colour rgb(7, 8, 9).
// word: the style of the parent and of the element, and the computed width and colour of the stroke, and `letter-spacing`.
// ligatures: a font, a value of `letter-spacing`, and how many bytes of a picture of "office fi ffl" change with it.
// picture: a style, and how many bytes of the picture change with it.
import { createRequire } from "node:module"; import { readFileSync } from "node:fs"; import path from "node:path";
import { launch } from "../../../tools/reference/lib/browser.mjs";
const { PNG } = createRequire(path.resolve("tools/reference/package.json"))("pngjs");

const files = [["Poppins", 400, "poppins/Poppins-Regular"], ["Poppins", 700, "poppins/Poppins-Bold"], ["PT Serif", 400, "ptserif/PT_Serif-Web-Regular"], ["PT Serif", 700, "ptserif/PT_Serif-Web-Bold"]];
const css = files.map(([family, weight, file]) => `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/ttf;base64,${readFileSync(`fixtures/fonts/${file}.ttf`).toString("base64")}) }`).join("\n");
const browser = await launch(), page = await browser.newPage({ viewport: { width: 640, height: 240 }, deviceScaleFactor: 1 });
await page.setContent(`<!doctype html><style>${css}</style><body style="margin: 0; background: #fff"><div id="outer"><div id="box" style="white-space: nowrap"><span id="text">HHHHHHHHHH</span></div></div>`);
await page.evaluate(() => Promise.all([...document.fonts].map((f) => f.load())));
const lines = [`# ${await browser.version()} ${process.arch}`.replace(/ \w+$/, "")];

const spacings = [];
for (const own of ["-5%", "5%", "0%", "12.5%", "-0.5%", "100%", "calc(5% + 1px)", "calc(-5% - 1px)", "calc(10% / 3)", "min(5%, 1px)", "max(5%, 1px)", "clamp(1px, 5%, 2px)", "5px", "0.05em", "calc(0% + 1px)"]) for (const size of ["20px", "33.3px"]) spacings.push([`font: ${size} Poppins`, `letter-spacing: ${own}`]);
for (const parent of ["-5%", "5%", "calc(5% + 1px)", "0.05em"]) for (const own of ["font-size: 60px", "font-size: 2em", "font-size: 20px", "letter-spacing: inherit; font-size: 10px", "letter-spacing: normal; font-size: 40px", "font-size: 10px; font-weight: 700"]) spacings.push([`font: 30px Poppins; letter-spacing: ${parent}`, own]);
// Small sizes, where letters have at least 6 px.
for (const [parent, own] of [["font-family: Poppins", "font-size: 0.2em; letter-spacing: 50%"], ["font-family: Poppins", "font-size: 3px; letter-spacing: 50%"], ["font-family: Poppins; letter-spacing: 50%", "font-size: 0.2em"]]) spacings.push([parent, own]);
for (const [parent, own] of spacings) {
  const got = await page.evaluate(([parent, own]) => {
    const outer = document.getElementById("outer"), box = document.getElementById("box"), text = document.getElementById("text");
    outer.style.cssText = parent; box.style.cssText = `white-space: nowrap; ${own}`;
    const value = getComputedStyle(box).letterSpacing, wide = text.getBoundingClientRect().width;
    box.style.letterSpacing = "normal";
    return [value, ((wide - text.getBoundingClientRect().width) / 10).toFixed(3)];
  }, [parent, own]);
  lines.push(["spacing", parent, own, ...got].join("\t"));
}

const values = [];
for (const value of ["0", "0px", "1px", "1.75px", "0.4px", "0.01px", "thin", "medium", "thick", "0.1em", "calc(1px + 0.1em)", "calc(1px - 9px)", "-1px", "5%", "auto", "none", "1", "2rem", "1vw"]) values.push(["-webkit-text-stroke-width", value]);
for (const value of ["transparent", "red", "currentcolor", "rgba(0, 0, 0, 0)", "#00000080", "auto", "none"]) values.push(["-webkit-text-stroke-color", value]);
for (const value of ["1px red", "red 1px", "2px", "red", "transparent", "0", "thin transparent", "1px 2px red", "1px red blue", "none", "", "1px solid red", "0.1em currentcolor", "medium"]) values.push(["-webkit-text-stroke", value]);
for (const size of ["20px", "33.3px"]) for (const [property, value] of values) {
  const got = await page.evaluate(([size, property, value]) => {
    const outer = document.getElementById("outer"), box = document.getElementById("box"), text = document.getElementById("text");
    outer.style.cssText = `font: ${size} Poppins; color: rgb(1, 2, 3)`; box.style.cssText = "color: rgb(4, 5, 6)";
    box.style.setProperty(property, value);
    const read = (e) => { const s = getComputedStyle(e); return `${s.webkitTextStrokeWidth} ${s.webkitTextStrokeColor}`; };
    const known = box.style.cssText !== "color: rgb(4, 5, 6);", own = read(box);
    text.style.color = "rgb(7, 8, 9)";
    const child = read(text);
    text.style.color = "";
    return [known ? own : "", known ? child : ""];
  }, [size, property, value]);
  lines.push(["value", size, property, value, ...got].join("\t"));
}

for (const parent of ["-webkit-text-stroke: 3px rgb(9, 9, 9); letter-spacing: 5%", "-webkit-text-stroke-width: 3px; letter-spacing: 1px", ""]) for (const name of ["-webkit-text-stroke", "-webkit-text-stroke-width", "-webkit-text-stroke-color", "letter-spacing"]) for (const word of ["inherit", "initial", "unset", "revert"]) {
  const [outside, own] = [`font: 20px Poppins; color: rgb(1, 2, 3); ${parent}`, `color: rgb(4, 5, 6); -webkit-text-stroke: 1px rgb(8, 8, 8); letter-spacing: 2px; ${name}: ${word}`];
  const got = await page.evaluate(([outside, own]) => {
    document.getElementById("outer").style.cssText = outside; document.getElementById("box").style.cssText = own;
    const s = getComputedStyle(document.getElementById("box"));
    return [`${s.webkitTextStrokeWidth} ${s.webkitTextStrokeColor}`, s.letterSpacing];
  }, [outside, own]);
  lines.push(["word", outside, own, ...got].join("\t"));
}

const shot = async (style, size, family, weight, more, text = "Hamburg & e8@W") => {
  await page.evaluate(([style, font, more, text]) => {
    document.getElementById("outer").style.cssText = more; document.getElementById("box").style.cssText = `white-space: nowrap; font: ${font}; ${style}`;
    document.getElementById("text").textContent = text;
  }, [style, `${weight} ${size} ${family}`, more, text]);
  return PNG.sync.read(await page.screenshot()).data;
};
for (const family of ["Poppins", "'PT Serif'"]) for (const value of ["normal", "0px", "0%", "calc(0% + 0px)", "calc(5% - 5%)", "calc(5% - 3px)", "0.01px", "0.01%"]) {
  const plain = await shot("letter-spacing: normal", "60px", family, 400, "", "office fi ffl"), own = await shot(`letter-spacing: ${value}`, "60px", family, 400, "", "office fi ffl");
  let n = 0; for (let i = 0; i < own.length; i++) if (own[i] !== plain[i]) n++;
  lines.push(["ligatures", family, value, n].join("\t"));
}
for (const style of ["-webkit-text-stroke: 0 red", "-webkit-text-stroke: 1px transparent", "-webkit-text-stroke: 6px transparent", "-webkit-text-stroke: 3px rgba(255, 0, 0, 0)", "-webkit-text-stroke: 3px rgb(255 0 0 / 0.001)", "-webkit-text-stroke: 3px rgb(255 0 0 / 0.003)", "-webkit-text-stroke: 0.01px red", "-webkit-text-stroke: 0.4px red", "-webkit-text-stroke: 1px red"]) {
  const changed = [];
  for (const [size, family, weight] of [["12px", "Poppins", 400], ["20.5px", "'PT Serif'", 700], ["48px", "Poppins", 700], ["70px", "'PT Serif'", 400], ["140px", "Poppins", 400]]) for (const more of ["", "color: rgba(20, 60, 200, 0.5)", "opacity: 0.6; text-shadow: 2px 3px 4px red", "transform: rotate(7deg) scale(0.9); transform-origin: 0 0", "color: transparent; background: linear-gradient(90deg, red, blue); background-clip: text", "-webkit-text-fill-color: transparent"]) {
    const plain = await shot("", size, family, weight, more), own = await shot(style, size, family, weight, more);
    let n = 0; for (let i = 0; i < own.length; i++) if (own[i] !== plain[i]) n++;
    changed.push(n);
  }
  lines.push(["picture", style, ...changed].join("\t"));
}
console.log(lines.join("\n"));
await browser.close();

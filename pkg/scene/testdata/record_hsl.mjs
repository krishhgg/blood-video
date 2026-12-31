// Records what Chromium makes of `hsl()` with a saturation or lightness outside of 0 to 100, for color_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_hsl.mjs > pkg/scene/testdata/hsl.tsv
//   node pkg/scene/testdata/record_hsl.mjs properties > pkg/scene/testdata/hsl-properties.tsv
//
// Each line has a value, the computed `color` if a script sets it, the one if it is in a style sheet, and what is drawn with
// it if a script sets it, on white and on black. The second file has every property that takes a colour, and 1 if a script
// that sets it to `hsl(90 150% 40%)` gets the colour that is limited to 100%, or 0 if not.
import { createRequire } from "node:module";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const { PNG } = createRequire(new URL("../../../tools/reference/package.json", import.meta.url))("pngjs");

const HUES = ["0", "17", "90", "200.5", "2rad", "0.3turn", "-40"];
const SHARES = [-20, -0.5, 0, 12.5, 33.3, 50, 87.5, 99.9, 100, 100.1, 120, 180, 254.5, 1000];
const lines = [];
let at = 0;
for (const s of SHARES) {
  for (const l of SHARES) {
    if (s >= 0 && s <= 100 && l >= 0 && l <= 100) continue;
    // The form with commas takes only percentages. In the other one each part can be a number too.
    for (const [a, b, comma] of [["%", "%", true], ["%", "%"], ["", ""], ["%", ""], ["", "%"]]) {
      const hue = HUES[at++ % HUES.length];
      const sep = comma ? ", " : " ";
      const alpha = at % 5 === 0 ? (comma ? ", 0.5" : " / 0.5") : at % 11 === 0 ? (comma ? ", 0" : " / 0") : "";
      lines.push(`${at % 7 === 0 ? "hsla" : "hsl"}(${hue}${sep}${s}${a}${sep}${l}${b}${alpha})`);
    }
  }
}
// Sums, and other forms of the hue and the alpha.
const SUMS = { "%": ["150%", "calc(150%)", "calc(100% + 50%)", "min(150%, 200%)", "max(150%, 0%)", "clamp(0%, 150%, 200%)", "calc(-20%)"], "": ["150", "calc(150)", "min(150, 200)"] };
const LIGHTS = { "%": ["40%", "calc(40%)", "min(40%, 50%)", "120%", "calc(60% * 2)", "min(120%, 200%)", "calc(-10%)"], "": ["40", "calc(40)", "calc(120)"] };
for (const comma of [true, false]) for (const [, a] of Object.entries(SUMS)) for (const s of a) for (const [, b] of Object.entries(LIGHTS)) for (const l of b) {
  if (comma && !(s.includes("%") && l.includes("%"))) continue;
  lines.push(comma ? `hsl(90, ${s}, ${l})` : `hsl(90 ${s} ${l})`);
}
for (const s of ["none", "150%", "150"]) for (const l of ["none", "40%", "120%"]) for (const h of ["90", "none"]) lines.push(`hsl(${h} ${s} ${l})`);
for (const hue of ["calc(90)", "calc(45deg * 2)", "90deg", "100grad", "calc(90deg)", "min(90, 100)"]) for (const [s, l] of [["150%", "40%"], ["150%", "120%"]]) lines.push(`hsl(${hue}, ${s}, ${l})`, `hsl(${hue} ${s} ${l})`);
for (const alpha of ["0.5", "50%", ".5", "5e-1", "calc(0.5)", "calc(50%)", "min(1, 0.5)", "2", "-1", "150%", "1"]) for (const [s, l] of [["150%", "40%"], ["150%", "120%"]]) lines.push(`hsl(90, ${s}, ${l}, ${alpha})`, `hsl(90 ${s} ${l} / ${alpha})`);
lines.push("hsl(90 150% 40% / none)");
// The spelling counts if a script sets the value.
for (const value of [
  "hsl( 90 , 150% , 40% )", "HSL(90,150%,40%)", "hsl(90, 15e1%, 40%)", "hsl(90, +150%, 40%)", "hsl(90, calc(min(150%, 200%)), 40%)", "HSLA(90,150%,120%,50%)",
  "HSL(90 150% 40%)", "Hsl(90 150% 40%)", "hsla(90 150% 40%)", "hsl( 90 150% 40%)", "hsl(90 150% 40% )", "hsl(90  150%   40%)", "hsl( 90  150%  40%  )",
  "hsl(90 150% 40%/0.5)", "hsl(90 150% 40% /0.5)", "hsl(90 150% 40%/ 0.5)", "hsl(90 150% 40%  /  0.5)", "hsl(90 150% 40% / 0.5 )", "hsl(90 150% 40%/0.5 )", "hsl(90 150% 40% / +0.5)", "hsl(90 150% 40% / 0000.5)",
  "hsl(.5 150% 40%)", "hsl(-.5 150% 40%)", "hsl(+90 150% 40%)", "hsl(090 150% 40%)", "hsl(9000 150% 40%)", "hsl(90.123456789 150% 40%)", "hsl(90DEG 150% 40%)", "hsl(1RAD 150% 40%)", "hsl(.25turn 150% 40%)", "hsl(-0.25Turn 150% 40%)",
  "hsl(1e2 150% 40%)", "hsl(1e2deg 150% 40%)", "hsl(90 150.123456789% 40%)", "hsl(90 150% 40.123456789%)", "hsl(90 0150% 40%)", "hsl(90 150% .5%)", "hsl(90 +150% 40%)", "hsl(90 150% +40%)", "hsl(90 15e1% 40%)", "hsl(90 150%40%)", "hsl(90 150%.5%)",
]) lines.push(value);

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 400, height: 600 }, deviceScaleFactor: 1 });
if (process.argv[2] === "properties") {
  await page.setContent('<!doctype html><div id="e"></div>');
  process.stdout.write(await page.evaluate(() => {
    const e = document.getElementById("e");
    const short = ["background", "border", "border-color", "border-top", "border-inline", "border-block", "border-inline-color", "border-block-color", "outline", "text-decoration", "text-emphasis", "column-rule", "box-shadow", "text-shadow"];
    return [...new Set([...getComputedStyle(e), ...short])].map((name) => {
      e.removeAttribute("style");
      const value = name.endsWith("-shadow") ? "1px 1px hsl(90 150% 40%)" : "hsl(90 150% 40%)";
      e.style.setProperty(name, value);
      const text = e.style.cssText;
      return text.includes("rgb(102, 204, 0)") ? `${name}\t1\n` : text.includes("rgb(102, 255, 0)") ? `${name}\t0\n` : "";
    }).join("");
  }));
  await browser.close();
  process.exit(0);
}
const drawn = async (ground) => {
  await page.setContent(`<!doctype html><body style="margin: 0; background: ${ground}"><div id="all" style="width: 400px; display: flex; flex-wrap: wrap"></div>`);
  const computed = await page.evaluate((values) => values.map((value) => {
    const e = document.createElement("div");
    document.getElementById("all").append(e);
    e.setAttribute("style", `color: ${value}`);
    const sheet = getComputedStyle(e).color;
    e.setAttribute("style", "width: 10px; height: 10px");
    e.style.color = value;
    e.style.backgroundColor = value;
    if (e.style.color === "") throw new Error(value);
    return [getComputedStyle(e).color, sheet];
  }), lines);
  const shot = PNG.sync.read(await page.screenshot());
  return lines.map((_, i) => {
    const p = (Math.floor(i / 40) * 10 + 5) * shot.width * 4 + ((i % 40) * 10 + 5) * 4;
    return [...computed[i], shot.data.subarray(p, p + 3).toString("hex")];
  });
};
const white = await drawn("white");
const black = await drawn("black");
process.stdout.write(lines.map((value, i) => `${[value, ...white[i], black[i][2]].join("\t")}\n`).join(""));
await browser.close();

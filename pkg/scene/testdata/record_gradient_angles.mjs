// Records which angle Chromium finds in `calc()` for the direction of a gradient, for css_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_gradient_angles.mjs > pkg/scene/testdata/gradient-angles.tsv
//
// Each line has the text and the computed direction, or `-` if the browser does not take it. The browser writes nothing for 180deg.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const texts = ["calc(30deg * -1)", "calc(-1 * 30deg)", "calc(45deg*-1)", "CALC(30DEG * -1)", "calc(0.25turn * 3)", "calc(3 * 0.25turn)", "calc(100grad * 0.5)", "calc(1rad * 2)", "calc(12.5deg * -1)", "calc(30deg * 0)", "calc(0deg * -1)", "calc(-400deg * 2.5)", "calc(30deg * +2)", "calc(30deg * 1e1)", "calc(90deg * 2)",
  "calc(30deg)", "calc(30deg / 2)", "calc(30deg * 2 * 3)", "calc((30deg) * 2)", "calc(30deg * (2))", "calc(30deg + 5deg)", "calc(1turn - 90deg)", "calc(30deg * pi)", "min(30deg, 2deg)", "max(30deg, 2deg)", "clamp(1deg, 2deg, 3deg)",
  "calc(30deg * infinity)", "calc(-infinity * 30deg)", "calc(30deg * NaN)", "calc(30deg * 1e30)", "calc(9000000000deg * 9000000000)",
  "calc(30deg * 30deg)", "calc(2 * 3)", "calc(0 * 1)", "calc(30deg * 5%)", "calc(30deg * 5px)", "calc(30px * 2)", "calc(30deg * )", "calc(* 30deg)", "calc(30deg -1)", "calc()", "-calc(30deg * 1)", "calc(30deg * 2) 3", "calc(30s * 2)"];
const browser = await launch(), page = await browser.newPage();
const found = await page.evaluate((texts) => texts.map((text) => {
  const { style } = document.body;
  style.backgroundImage = "none";
  style.backgroundImage = `linear-gradient(${text}, red, blue)`;
  const value = getComputedStyle(document.body).backgroundImage;
  return value === "none" ? "-" : (/^linear-gradient\(([^,]*deg),/.exec(value)?.[1] ?? "180deg");
}), texts);
await browser.close();
texts.forEach((text, i) => console.log(`${text}\t${found[i]}`));

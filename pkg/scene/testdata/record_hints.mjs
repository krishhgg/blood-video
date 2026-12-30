// Records what `width` and `height` of an <img> are in CSS, for tags_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_hints.mjs > pkg/scene/testdata/hints.jsonl
//
// Each line has the attribute, a style for the element, and the computed width in a page that is not displayed, so that
// a `%` stays one.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 7;
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const values = [
  "40", " 40", "\t\n\f\r40 ", "40px", "40em", "40.5", "40.", "40.5.5", ".5", "-40", "+40", "-0", "0", "0%", "0.0", "40%", "40.25%", "40 %", "40%%", "", " ", "auto", "1e3", "1e-3", "4 0", "007", "0.00001",
  "123.456789", "9999999", "10000001", "99999999999", "\u00a040", "\u000b40", "\uff14\uff10", "40\u0660", "150%", "4%0",
];
for (let i = 0; i < 200; i++) values.push(Array.from({ length: 1 + pick(6) }, () => "0123456789012345.% -+pxe\t"[pick(25)]).join(""));
const cases = [
  ...values.map((value) => ["", value]),
  ...["width: auto", "width: 7px", "width: initial", "width: unset", "width: revert", "width: revert-layer", "width: revert-rule", "width: 1em; width: nonsense", "inline-size: 9px", "all: unset", "all: revert-layer", "max-width: 10px"].map((style) => [style, "40"]),
];
const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate((cases) => {
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.display = "none";
  return cases.map(([style, value]) => {
    const e = frame.contentDocument.body.appendChild(frame.contentDocument.createElement("img"));
    e.setAttribute("width", value);
    e.style.cssText = style;
    return JSON.stringify({ value, style, width: frame.contentWindow.getComputedStyle(e).width });
  });
}, cases);
console.log(lines.join("\n"));
await browser.close();

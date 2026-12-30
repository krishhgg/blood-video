// Records which values of `list-style` and its parts Chromium takes, for tags_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_lists.mjs > pkg/scene/testdata/list_styles.tsv
//
// Each line has a property, its value, and what an element has with it: the computed type, image (only whether there is
// one) and position, or nothing if the browser drops the value. The values are all words alone, all pairs and random
// longer ones, from the pieces that CSS Lists 3, sections 3.1 to 3.4, knows and some that it does not.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = 5;
const pick = (list) => list[(state = (state * 48271) % 2147483647) % list.length];
const pieces = ["none", "NONE", "inside", "outside", "Outside", "disc", "decimal", "own-name", "lower-roman", '"- "', "'none'", "url(a.png)", 'url("b.png")', "linear-gradient(red, blue)", "symbols('a' 'b')", "calc(1px)", "inherit", "initial", "default", "1", "2px", "50%", "#a", "/", ",", "auto", "()", "var(--a)", "-a", "--a"];
const cases = ["", "none inside outside", "none outside inside", "none none url(a.png)", "none disc none"].map((value) => ["list-style", value]);
for (const name of ["list-style", "list-style-type", "list-style-image", "list-style-position"]) for (const piece of pieces) cases.push([name, piece]);
for (const a of pieces) for (const b of pieces) cases.push(["list-style", `${a} ${b}`]);
const common = pieces.slice(0, 13);
for (let i = 0; i < 400; i++) cases.push(["list-style", Array.from({ length: 3 + (i % 3) }, () => pick(i % 4 ? common : pieces)).join(i % 7 ? " " : "  ")]);
for (const name of ["list-style-type", "list-style-image"]) for (let i = 0; i < 40; i++) cases.push([name, `${pick(common)} ${pick(common)}`]);
const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate((cases) => cases.map(([name, value]) => {
  const e = document.body.appendChild(document.createElement("div"));
  e.style.setProperty(name, value);
  const s = getComputedStyle(e);
  const line = [name, value, ...(e.style.length ? [s.listStyleType, s.listStyleImage === "none" ? "none" : "image", s.listStylePosition] : [])].join("\t");
  e.remove();
  return line;
}), cases.filter(([, value]) => !value.includes("var(")));
console.log(lines.join("\n"));
await browser.close();

// Records what Chromium makes of `attr()` in the `content` of a ::before, for cascade_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_attr.mjs > pkg/scene/testdata/attr.jsonl
//
// Each line has the style sheet for two elements, `.up` and `.a` in it, the attributes of `.a`, and the computed `content` of `.a::before`.
// `.up` has the attributes id="outer" and data-text="outer text". Uses the browser of the reference pages.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const text = [["data-text", "Hello World"]];
const own = (value) => `.a::before { content: ${value} }`;
const cases = [
  [own("attr(data-text)"), text],
  [own("ATTR( Data-Text )"), text],
  [own("attr(data-text)"), [["DATA-Text", "big"]]],
  [own("attr(data-text)"), []],
  [own("attr(data-text)"), [["data-text", ""]]],
  [own("'<' attr(data-text) '>' attr(id)"), [...text, ["id", "i1"]]],
  [own("'<' attr(data-none) '>'"), text],
  [own("attr(data-text)"), [["data-text", "  two  spaces\nand a line "]]],
  [own("attr(data-text)"), [["data-text", "\\41 \"quoted\" 'text' &amp; 👋"]]],
  [own("attr(class)"), []],
  [own("attr(title) attr(lang) attr(tabindex)"), [["title", "T"], ["lang", "en"], ["tabindex", "3"]]],
  [own("attr(d\\61 ta-text)"), text],
  // A variable: of the part itself, of its element, and of the element around that.
  [".a::before { --c: attr(data-text); content: var(--c) }", text],
  [".a { --c: attr(data-text) } .a::before { content: var(--c) }", text],
  [".up { --c: attr(data-text) } .a::before { content: var(--c) }", text],
  [".a::before { content: var(--c, attr(data-text)) }", text],
  ["@property --c { syntax: '*'; inherits: false; initial-value: '' } .a::before { --c: attr(data-text); content: var(--c) }", text],
  [".a::before { --d: attr(data-text); --c: var(--d); content: var(--c) }", text],
];
const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><html><head><style></style></head><body></body></html>");
for (const [css, attributes] of cases) {
  const content = await page.evaluate(([css, attributes]) => {
    document.querySelector("style").textContent = css;
    document.body.innerHTML = '<div class="up" id="outer" data-text="outer text"><div class="a"></div></div>';
    const element = document.querySelector(".a");
    for (const [name, value] of attributes) element.setAttribute(name, value);
    return getComputedStyle(element, "::before").content;
  }, [css, attributes]);
  console.log(JSON.stringify({ css, attributes: attributes.map(([name, value]) => ({ name, value })), content }));
}
await browser.close();

// Records the browser's own styles of every HTML tag, for tags_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_tags.mjs > pkg/scene/testdata/tags.tsv
//
// Each line has the tag, with attributes and the tags around it as in `ul>a[href]`, the style of its parent, its own style, and every computed value that differs from
// a <span> without a style in the same parent. Left out are values that only repeat another one, such as the
// height, and colours that follow `color`.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const TAGS =
  "a abbr acronym address article aside audio b bdi bdo big blockquote br button canvas center cite code data datalist dd del details dfn dialog dir div dl dt em fieldset figcaption figure font footer form h1 h2 h3 h4 h5 h6 header hgroup hr i iframe img input ins kbd label legend li listing main map mark marquee menu meter nav nobr noscript object ol optgroup option output p picture plaintext pre progress q rp rt ruby s samp search section select small span strike strong sub summary sup svg table tbody td template textarea tfoot th thead time title tr tt u ul var video wbr x-y".split(" ");
const WEIGHTS = [1, 99, 100, 101, 200, 300, 349, 350, 351, 400, 500, 549, 550, 551, 599, 600, 700, 749, 750, 751, 800, 899, 900, 901, 1000];
const OWN = ["margin: 0", "margin-top: 5px", "margin: 2em", "margin-left: 1em", "font-weight: 400", "font-weight: normal", "font-weight: bolder", "font-weight: lighter", "font-size: 10px", "font-size: 1.5em", "font-size: 50%", "font-size: 2rem", "font-size: 1.5em; margin-bottom: 1em", "display: inline", "display: flex", "display: none", "color: currentcolor", "color: red; background-color: currentcolor", "background-color: transparent"];

const LISTS = ["ul", "ol", "menu", "dir", "dl"];
const PATHS = ["a[href]", "abbr[title]", "a[title]", "ul>a[href]", "ul>p", "ul>div>ul", "div>ul", "ul>li>ol>li>ul", "ul>li>ul>li", "dl>dt", "dl>dd>ul", "ol>dt", "pre>code", "code>small", "small>small", "small>big", ...LISTS.flatMap((a) => LISTS.map((b) => `${a}>${b}`))];

const cases = [];
for (const tag of PATHS) for (const parent of ["", "font-size: 20px; color: rgb(1, 2, 3)"]) cases.push([tag, parent, ""]);
for (const tag of ["a[href]", "small", "ul", "ol", "li", "dd", "ul>ul", "address", "em", "code", "pre"]) for (const own of ["margin: 0", "margin: 2em", "padding: 0", "font-size: 1.5em", "font-size: smaller", "font-size: larger", "font-size: 12px", "font-style: normal", "font: italic 12px a", "font: 12px a", "color: inherit", "list-style: none", "list-style: inherit", "text-decoration: none", "text-decoration: inherit", "display: flex", "display: list-item", "font-family: monospace, monospace", "font-family: Poppins"]) cases.push([tag, "font-size: 20px; color: rgb(1, 2, 3); list-style: none", own]);
for (const size of ["", 0.5, 3, 7, 9.7, 11, 12, 13.3, 14, 17.77, 22, 33.3333, 100, 250.1]) for (const tag of ["small", "big"]) cases.push([tag, size && `font-size: ${size}px`, ""]);
for (const tag of TAGS) for (const parent of ["", "font-size: 20px; color: rgb(1, 2, 3)", "font-size: 13.3px; font-weight: 700"]) cases.push([tag, parent, ""]);
for (const tag of ["article", "blockquote", "div", "figure", "h1", "h2", "h3", "h4", "h5", "h6", "mark", "p", "section", "span", "strong", "b"]) for (const own of OWN) cases.push([tag, "font-size: 20px; color: rgb(1, 2, 3)", own]);
for (const weight of WEIGHTS) for (const [tag, own] of [["strong", ""], ["b", ""], ["h2", ""], ["span", "font-weight: bolder"], ["span", "font-weight: lighter"]]) cases.push([tag, `font-weight: ${weight}`, own]);

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 });
await page.setContent('<!doctype html><html lang="en"><body></body></html>');
const lines = await page.evaluate((cases) => {
  const skipped = /^(inline-size|block-size|width|height|perspective-origin|transform-origin|(margin|padding)-(block|inline).*|.*-(rule|emphasis|decoration|fill|stroke|outline|block-start|block-end|inline-start|inline-end)-color|(caret|outline|border-(top|right|bottom|left))-color|text-decoration|text-emphasis)$/;
  const values = (tag, parent, own) => {
    const around = document.createElement("div");
    around.style.cssText = parent;
    let e = around;
    for (const step of tag.split(">")) {
      const [name, attribute] = step.split(/[[\]]/);
      e = e.appendChild(document.createElementNS(name === "svg" ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", name));
      if (attribute) e.setAttribute(attribute, "x");
    }
    e.style.cssText = own;
    document.body.append(around);
    const style = getComputedStyle(e);
    const out = new Map([...style].filter((name) => !skipped.test(name)).map((name) => [name, style.getPropertyValue(name)]));
    for (const part of ["::before", "::after", "::marker"]) out.set(part, getComputedStyle(e, part).content);
    around.remove();
    return out;
  };
  return cases.map(([tag, parent, own]) => {
    const plain = values([...tag.split(">").slice(0, -1), "span"].join(">"), parent, "");
    return [tag, parent, own, [...values(tag, parent, own)].filter(([name, value]) => plain.get(name) !== value).map(([name, value]) => `${name}: ${value}`).join("; ")].join("\t");
  });
}, cases);
console.log(lines.join("\n"));
await browser.close();

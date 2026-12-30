// Records what `:dir()` matches in Chromium, for direction_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/css/testdata/record_directions.mjs > pkg/css/testdata/directions.jsonl
//
// The first lines are trees: {"nodes":[{"parent","tag","svg","attributes"}, ...],"is":"l", "r" or "-" for each element}. It is "l" if
// `:dir(ltr)` matches and "r" if `:dir(rtl)` does. The others are selectors: {"text","keeps": is there such a rule,"on"}, with "y" or "n" for
// each of three elements: `<html>`, `<body dir="rtl">` and a `<p dir="ltr">` in it.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let seed = 1;
const pick = (n) => (seed = (seed * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];

const HTML = ["div", "div", "p", "span", "b", "a", "button", "x-y", "bdo", "bdi", "input", "textarea"];
const SVG = ["g", "a", "text", "foreignObject"];
const VALUES = ["ltr", "ltr", "rtl", "rtl", "rtl", "LTR", "Rtl", "", "x", " rtl", "ltr rtl", "rlt", "auto", "AUTO"];
const STYLES = ["direction: rtl", "direction: ltr", "unicode-bidi: plaintext", "writing-mode: vertical-rl"];
const TEXTS = ["a", "\u05d0", "1", "\u0627 a", "a \u05d0"];

function tree() {
  const nodes = [{ parent: null, tag: "html", svg: false, attributes: [] }];
  for (let n = 5 + pick(12); n > 0; n--) {
    const parents = nodes.flatMap((node, at) => (node.tag !== undefined && !["input", "textarea"].includes(node.tag) ? [at] : []));
    const parent = pick(3) ? parents.at(-1) : one(parents);
    if (pick(4) === 0) {
      nodes.push({ parent, text: one(TEXTS) });
      continue;
    }
    const isIn = nodes[parent].svg && nodes[parent].tag !== "foreignObject";
    const svg = isIn || pick(8) === 0;
    const node = { parent, tag: svg ? (isIn ? one(SVG) : "svg") : one(HTML), svg, attributes: [] };
    if (pick(3) === 0) node.attributes.push({ name: "dir", value: one(VALUES) });
    if (pick(3) === 0) node.attributes.push({ name: "style", value: one(STYLES) });
    if (node.tag === "input" && pick(2)) node.attributes.push({ name: "type", value: one(["tel", "TEL", "text", "email", "checkbox"]) });
    nodes.push(node);
  }
  if (pick(4) === 0) nodes[0].attributes.push({ name: "dir", value: one(VALUES) });
  return nodes;
}

const SELECTORS = [":dir(ltr)", ":dir(rtl)", ":DIR(RTL)", ":dir( rtl )", ":dir(/**/rtl/**/)", ":dir(\\72tl)", ":dir(r\\74 l)", ":dir(auto)", ":dir(x)", ":dir(\\31 )", ":dir(--x)", ":dir(initial)", ":dir(inherit)", ":dir()", ":dir( )", ":dir",
  ":dir(\"rtl\")", ":dir(rtl ltr)", ":dir(rtl, ltr)", ":dir(rtl,)", ":dir(1)", ":dir(*)", ":dir(.a)", ":dir(rtl())", ":dir(:dir(rtl))", ":not(:dir(rtl))", ":not(:dir(x))", ":is(:dir(rtl), :dir(1))", ":is(:dir(1))",
  ":where(:dir(ltr))", ":where(:dir(rtl), [dir=rtl], [dir=rtl] *)", ":dir(rtl) > :dir(ltr)", ":dir(rtl):dir(ltr)", "p:dir(ltr)", ":dir (rtl)"];

/** Runs in the browser. */
function look([trees, selectors]) {
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [sheet];
  const make = (nodes) => {
    const made = nodes.map((n) => (n.text !== undefined ? document.createTextNode(n.text) : document.createElementNS(n.svg ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", n.tag)));
    nodes.forEach((n, i) => {
      for (const { name, value } of n.attributes ?? []) made[i].setAttribute(name, value);
      if (n.parent !== null) made[n.parent].append(made[i]);
    });
    document.documentElement?.remove();
    document.append(made[0]);
    return made.filter((n) => n instanceof Element);
  };
  CSS.registerProperty({ name: "--v", syntax: "*", inherits: false });
  const has = (element) => getComputedStyle(element).getPropertyValue("--v");
  const out = trees.map((nodes) => {
    sheet.replaceSync(":dir(ltr) { --v: l } :dir(rtl) { --v: r }");
    return { nodes, is: make(nodes).map((e) => has(e) || "-").join("") };
  });
  const three = make([{ parent: null, tag: "html" }, { parent: 0, tag: "body", attributes: [{ name: "dir", value: "rtl" }] }, { parent: 1, tag: "p", attributes: [{ name: "dir", value: "ltr" }] }]);
  for (const text of selectors) {
    sheet.replaceSync(`${text} { --v: 1 }`);
    const keeps = sheet.cssRules.length === 1;
    out.push({ text, keeps, on: three.map((e) => (has(e) === "1" ? "y" : "n")).join("") });
  }
  return out;
}

const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><p>");
const trees = Array.from({ length: 300 }, tree);
for (const line of await page.evaluate(look, [trees, SELECTORS])) console.log(JSON.stringify(line));
await browser.close();

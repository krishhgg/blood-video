// Checks the lists of properties that change nothing: `UNSEEN` and `WITHOUT_EFFECT` in declaration.blood, on all
// elements of a page, `IN_LINES` on all that are not in a line of text, and `FREE` in outside.blood, on the elements
// around a video. Takes pictures with and without
// each. Prints those that change one, and exits with 1.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/check_unseen.mjs
import { readFileSync } from "node:fs";
import { launch } from "../../../tools/reference/lib/browser.mjs";

const source = (file) => readFileSync(new URL(`../src/${file}`, import.meta.url), "utf8");
const strings = (file, name) => {
  const text = source(file).split(`const ${name}:`)[1].split(" = [")[1].split("\n]")[0].split("]\n")[0];
  return [...text.matchAll(/"([^"]*)"/g)].map((m) => m[1]);
};
const LENGTHS = ["10px", "300px", "100%", "50vh", "-20px", "auto"];
const lengths = (text) => Object.fromEntries(text.split(" ").map((name) => [name, LENGTHS]));
/** Values that are not the initial one. Those that a property cannot have are left out. */
const VALUES = {
  ...lengths("margin margin-top margin-right margin-bottom margin-left margin-inline margin-block padding padding-top padding-right padding-bottom padding-left padding-inline padding-block"),
  ...lengths("width height min-width min-height max-width max-height inline-size block-size min-inline-size min-block-size max-inline-size max-block-size"),
  ...lengths("top right bottom left inset inset-inline inset-block gap row-gap column-gap flex-basis scroll-margin scroll-padding"),
  "box-sizing": ["content-box"], display: ["block", "inline", "inline-block", "flex", "inline-flex", "grid", "inline-grid", "flow-root", "table", "contents", "list-item"],
  overflow: ["hidden", "auto", "scroll", "clip"], "overflow-x": ["hidden", "clip"], "overflow-y": ["hidden", "auto", "scroll"], flex: ["1", "0 0 10px"],
  "flex-direction": ["column", "row-reverse"], "flex-wrap": ["wrap"], "flex-grow": ["2"], "flex-shrink": ["0"], "flex-flow": ["column wrap"],
  "align-items": ["center", "end", "baseline"], "align-self": ["center", "end"], "align-content": ["center", "end"], "justify-content": ["center", "end"],
  "justify-items": ["center"], "justify-self": ["center"], "place-items": ["center", "end"], "place-content": ["center"], "place-self": ["center"], order: ["2"],
  "grid-template": ["10px / 1fr 2fr"], "grid-template-columns": ["1fr 2fr", "10px"], "grid-template-rows": ["10px auto"], "grid-template-areas": ['"a b"'],
  "grid-auto-flow": ["column"], "grid-auto-columns": ["10px"], "grid-auto-rows": ["10px"], "grid-area": ["2 / 2"], "grid-column": ["2"], "grid-row": ["3"],
  "grid-column-start": ["2"], "grid-column-end": ["3"], "grid-row-start": ["2"], "grid-row-end": ["3"], float: ["left", "right"], clear: ["both"],
  "vertical-align": ["middle", "top", "9px", "super"], "aspect-ratio": ["1"], "object-fit": ["cover"], "z-index": ["-1", "5"], "unicode-bidi": ["isolate"], resize: ["both"],
  "text-overflow": ["ellipsis"], "table-layout": ["fixed"], "scroll-behavior": ["smooth"], "overscroll-behavior": ["none"], "scrollbar-width": ["none", "thin"],

  cursor: ["pointer", "none"], "pointer-events": ["none"], "user-select": ["none", "all"], "-webkit-user-drag": ["none"], "touch-action": ["none"], "caret-color": ["red"],
  "accent-color": ["red"], "-webkit-tap-highlight-color": ["transparent", "red"], "-webkit-font-smoothing": ["antialiased", "none"], "text-size-adjust": ["100%", "none", "150%"],
  "tab-size": ["4", "20px"], "scrollbar-color": ["red blue"], "scroll-snap-type": ["x mandatory"], "scroll-snap-align": ["start"], "scroll-snap-stop": ["always"],
  "print-color-adjust": ["exact"], orphans: ["5"], widows: ["5"], "break-before": ["page"], "break-after": ["page"], "break-inside": ["avoid"],
  "list-style": ["none", "square inside"], "list-style-type": ["none", "square"], "list-style-position": ["inside"], "list-style-image": ["linear-gradient(red, blue)"],
  "animation-composition": ["add"], "animation-delay": ["1s"], "animation-direction": ["reverse"], "animation-duration": ["1s"], "animation-fill-mode": ["both"],
  "animation-iteration-count": ["infinite"], "animation-play-state": ["paused"], "animation-timing-function": ["linear"], "transition-behavior": ["allow-discrete"],
  "transition-property": ["none", "opacity"], "transition-timing-function": ["linear"],
  "outline-color": ["red"], "outline-offset": ["3px"], "outline-width": ["3px"], "text-decoration-color": ["red"], "text-decoration-skip-ink": ["none"],
  "text-decoration-style": ["wavy"], "text-decoration-thickness": ["3px"], "text-underline-offset": ["3px"], "text-underline-position": ["under"],
  "border-collapse": ["collapse"], "border-spacing": ["9px"], "caption-side": ["bottom"], "empty-cells": ["hide"], quotes: ["none"],
};
const image = "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="25" height="20" fill="green"/></svg>');
/** No gradient: its colours differ by up to 4 of 255 on a page that is higher than the window. */
const VIDEO = `<div style="position: absolute; inset: 0px; width: 100%; height: 100%; display: flex; flex-direction: column">
<div style="background: rgb(200, 30, 30); height: 40px; margin: 7px">Hello <b>AVA</b>, <span style="color: white">office fi</span><br>\ttwo\tlines</div>
<span>ab c</span><p style="box-shadow: 2px 3px 4px gray; border: 2px solid; border-radius: 5px; opacity: 0.7">word word word word word word word word word word</p>
<img src="${image}" style="width: 60px; height: 30px"><div>a<img src="${image}" style="display: block; width: 10px">b<span style="position: absolute">c</span></div><section style="overflow: hidden; width: 100px"><h2 style="white-space: nowrap; font-size: 14px">A title that is cut off</h2></section>
<div style="position: absolute; right: 0; bottom: 0; width: 30px; height: 20%; background: blue; transform: rotate(3deg)"></div></div>`;
const page_ = (css) => `<!doctype html><html lang="en"><head><style>:where(*) { box-sizing: border-box } :where(body) { margin: 0 }</style><style>${css}</style></head><body style="background: transparent">
<div id="video-container"><div id="remotion-canvas" style="width: 320px; height: 180px; display: flex; background-color: transparent">${VIDEO}</div></div></body></html>`;

const browser = await launch();
const first = await browser.newPage();
const known = (pairs) => first.evaluate((pairs) => pairs.map(([name, value]) => CSS.supports(name, value)), pairs);
const samples = new Map();
for (const name of [...strings("declaration.blood", "UNSEEN"), ...strings("declaration.blood", "IN_LINES"), ...strings("outside.blood", "FREE")]) {
  const values = VALUES[name] ?? [];
  const answers = await known(values.map((value) => [name, value]));
  samples.set(name, values.filter((_, i) => answers[i]));
  if (samples.get(name).length === 0) throw new Error(`no value for ${name}`);
}
const rules = [];
for (const name of strings("declaration.blood", "UNSEEN")) for (const value of samples.get(name)) rules.push(["*", name, value]);
for (const name of strings("declaration.blood", "IN_LINES")) for (const value of samples.get(name)) rules.push([":not(b, span[style^=color])", name, value]);
const pairs = strings("declaration.blood", "WITHOUT_EFFECT").reduce((out, word, i, all) => (i % 2 ? [...out, [all[i - 1], word]] : out), []);
(await known(pairs)).forEach((is_known, i) => { if (!is_known) throw new Error(`the browser does not know ${pairs[i]}`); });
for (const [name, value] of pairs) rules.push(["*", name, value]);
for (const name of strings("outside.blood", "FREE")) {
  for (const value of samples.get(name)) {
    for (const selector of ["html", "body", "#video-container", "#remotion-canvas"]) rules.push([selector, name, value], [selector, name, `${value} !important`]);
  }
}
let next = 0;
let bad = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 } });
  const picture = async (css) => {
    await page.setContent(page_(css));
    return (await page.screenshot({ omitBackground: true })).toString("base64");
  };
  const wanted = await picture("");
  if (next === 0 && (await picture("b { vertical-align: 9px }")) === wanted) throw new Error("the pictures show no difference");
  while (next < rules.length) {
    const [selector, name, value] = rules[next++];
    if ((await picture(`${selector} { ${name}: ${value} }`)) === wanted) continue;
    bad += 1;
    console.log(`${selector} { ${name}: ${value} } changes the picture`);
  }
}));
await browser.close();
console.log(`${rules.length} rules, ${bad} wrong`);
process.exitCode = bad === 0 ? 0 : 1;

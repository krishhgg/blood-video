// Records the computed styles of whole random pages with style sheets in Chromium, for cascade_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_cascade.mjs [count] [seed] > pkg/scene/testdata/cascade.jsonl
//   node pkg/scene/testdata/record_cascade.mjs [count] [seed] variables > pkg/scene/testdata/variables.jsonl
//   node pkg/scene/testdata/record_cascade.mjs [count] [seed] conditions > pkg/scene/testdata/conditions.jsonl
//   node pkg/scene/testdata/record_cascade.mjs [count] [seed] embedded > pkg/scene/testdata/embedded.jsonl
//   node pkg/scene/testdata/record_cascade.mjs [count] [seed] parts > pkg/scene/testdata/parts.jsonl
//
// The second one has custom properties, `var()` and `@property` nearly everywhere, and the third one several style
// sheets with `@layer`, `@media` and `@supports`. In the last one some of these are in `<style>` elements among the
// others, whose text is in the line. "parts" has rules for `::before` and `::after`, and for each such box its element,
// its text and its values. The window has the size 0 there, because it is not displayed.
//
// Each line has the style sheets, the elements of the video (the place of the parent or null, the tag, class, id and
// inline style), and for each element all computed values that a plain element with the same tag does not have, and
// always `display` and the margins, which can count from the font size. A `?` stands for a `display` that the box
// around it changes. The page has the elements of the page of a Remotion project around the video, as in
// docs/style-sheets.md, and its `border-box`.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const [count, first] = [Number(process.argv[2] ?? 100), Number(process.argv[3] ?? 1)];
let state = first;
const pick = (n) => (state = (state * 48271) % 2147483647) % n;
const one = (list) => list[pick(list.length)];
const chance = (percent) => pick(100) < percent;

const LENGTHS = ["0", "3px", "7px", "11px", "2em", "1rem", "calc(1px + 1em)"];
const OFFSETS = [...LENGTHS, "10%", "-4px", "auto"];
const EXTENTS = [...LENGTHS, "10%", "20%"];
const COLORS = ["red", "rgb(1, 2, 3)", "#0f06", "currentcolor", "transparent"];
const SPREADS = ["center", "flex-end", "space-between", "normal"];
const LINES = ["1px solid red", "solid", "2px solid", "none", "4px hidden #123"];
/** Few properties that touch each other, so that the order nearly always matters. */
const PROPERTIES = {
  color: COLORS, "font-size": ["20px", "2em", "50%", "1.5rem", "larger-than", "10px"], "font-weight": ["bold", "300", "bolder", "lighter"], "line-height": ["2", "30px", "150%", "normal"],
  "letter-spacing": ["1px", "0.1em", "normal"], "text-align": ["center", "right", "end"], "white-space": ["nowrap", "normal"], "font-kerning": ["none", "normal"],
  font: ["12px A", "bold 1.5em/2 A", "lighter 50%/1em serif", "300 1rem/20px A, B"],
  display: ["block", "inline", "flex", "none"], position: ["relative", "absolute", "static"], "z-index": ["1", "-2", "auto"], "box-sizing": ["content-box", "border-box"],
  width: EXTENTS, height: EXTENTS, "min-width": EXTENTS, "max-height": EXTENTS, "inline-size": EXTENTS, "block-size": EXTENTS, "-webkit-logical-width": EXTENTS,
  margin: OFFSETS, "margin-left": OFFSETS, "margin-top": OFFSETS, "margin-inline": OFFSETS, "margin-inline-start": OFFSETS, "margin-block": OFFSETS, "-webkit-margin-start": OFFSETS,
  padding: EXTENTS, "padding-top": EXTENTS, "padding-block": EXTENTS, "padding-inline-end": EXTENTS, "padding-right": EXTENTS,
  inset: OFFSETS, top: OFFSETS, "inset-block": OFFSETS, left: OFFSETS, "inset-inline-start": OFFSETS,
  border: LINES, "border-left": LINES, "border-width": ["5px", "1px 2px", "thin"], "border-style": ["solid", "none", "solid none"], "border-color": COLORS, "border-top-color": COLORS, "border-left-width": ["6px", "medium"],
  "border-radius": ["4px", "10%", "1px 2px / 3px"], "border-top-left-radius": ["9px", "1px 5%"],
  flex: ["1", "none", "2 3 10px"], "flex-grow": ["4", "0"], "flex-basis": ["5px", "auto"], "flex-flow": ["column", "wrap", "row-reverse wrap"], "flex-direction": ["column", "row-reverse"],
  gap: ["1px", "2px 3px"], "row-gap": ["6px"], "grid-gap": ["8px"], "place-content": SPREADS.slice(0, 3), "justify-content": SPREADS, "align-items": ["center", "flex-end"],
  overflow: ["hidden", "visible"], opacity: ["0.5", "20%", "1"], background: ["red", "none", "linear-gradient(red, blue)"], "background-color": COLORS, "background-image": ["none", "linear-gradient(90deg, #111, #222 30%)"],
  "box-shadow": ["1px 2px 3px red", "none", "0 0 4px"], "-webkit-box-shadow": ["5px 5px blue"], transform: ["scale(2)", "translate(10%, 2px)", "none"], "transform-origin": ["0 0", "left"], "-webkit-transform": ["rotate(30deg)"],
};
const parts = process.argv[4] === "parts";
// These need `computedStyleMap()`, which a part does not have.
if (parts) for (const name of Object.keys(PROPERTIES)) if (name.includes("transform")) delete PROPERTIES[name];
const CONTENTS = ['""', '""', '"a b"', "'c'", '"\\201C"', '"d" "e"', '"\\66 g\\"" /* h */', "none", "normal", "initial", "var(--t)", 'var(--u, "i")', "revert-layer", "unset"];
const TEXTS = ['--t: "j"', "--t: none", '--u: "k"', "--t: initial", '--u: ""'];
/** Lengths in `--a`, `--b` and `--c`, colours in `--d`, and lists in `--e`, so that most values can be read in the end. */
const variables = process.argv[4] === "variables";
const LENGTH_NAMES = ["--a", "--b", "--c"];
const deep = (what, depth = 0) => {
  const name = what === "color" ? "--d" : what === "list" ? "--e" : one(LENGTH_NAMES);
  const fallback = chance(45) ? "" : `, ${depth < 3 && chance(40) ? deep(what, depth + 1) : one({ color: COLORS, list: ["1px 2px", "3px 4px 5px"], length: ["1px", "2em", "10%", "0"] }[what])}`;
  return `${one(["var", "var", "var", "VAR"])}(${one(["", "", " ", "/**/"])}${name}${fallback})`;
};
const value = (what) => {
  if (chance(8)) return one(["inherit", "initial", "unset", "revert", "revert-layer", "Initial"]);
  if (chance(55)) return deep(what);
  if (what === "length") return one(["3px", "1em", "10%", "0", `calc(${deep(what)} + 1px)`, `calc(2*${deep(what)})`]);
  if (what === "list") return one([`${deep("length")} ${deep("length")}`, `${deep("length")}${deep("length")} 3px`, `1px ${deep("length")}`, "4px"]);
  return one(COLORS);
};
const custom = () => {
  const what = one(["length", "length", "length", "color", "list"]);
  return `${what === "color" ? "--d" : what === "list" ? "--e" : one(LENGTH_NAMES)}: ${chance(3) ? "" : value(what)}`;
};
const used = () => one([
  () => `${one(["margin-left", "margin-top", "padding-left", "width", "top", "left", "font-size", "row-gap", "border-top-left-radius", "margin-inline-start"])}: ${value("length")}`,
  () => `${one(["color", "background-color", "border-top-color", "background"])}: ${value("color")}`,
  () => `${one(["margin", "padding", "inset", "gap"])}: ${value(one(["list", "length"]))}`,
])();
const registered = () => `@property ${one(LENGTH_NAMES)} { ${one([
  'syntax: "*"; inherits: false', 'syntax: "*"; inherits: false; initial-value: 6px', 'syntax: "<length>"; inherits: false; initial-value: 5px',
  'syntax: "<length-percentage>"; inherits: true; initial-value: 7px', 'syntax: "<length>"; inherits: true', 'syntax: "*"; initial-value: 8px', "syntax: '<length> | <percentage>'; inherits: false; initial-value: 9%",
])} }`;
/** Shows every custom property on every element. */
const SHOWN = ":where(*) { top: var(--a, 71px); right: var(--b, 72px); bottom: var(--c, 73px); color: var(--d, blue); padding: var(--e, 74px) }";
const NAMES = Object.keys(PROPERTIES);
const WORDS = ["inherit", "initial", "unset", "revert", "revert-layer", "INHERIT", "Revert"];
const property = (some) => (chance(70) ? one(some) : one(NAMES));
const declaration = (some, inline) => {
  if (variables && chance(90)) return `${one([custom, used])()}${!inline && chance(15) ? " !important" : ""}`;
  if (parts && !inline && chance(12)) return `content: ${one(CONTENTS)}${chance(15) ? " !important" : ""}`;
  if (parts && chance(8)) return one(TEXTS);
  if (chance(2)) return `all: ${one(WORDS)}`;
  const name = property(some);
  const value = chance(14) ? one(WORDS) : one(PROPERTIES[name]);
  return `${name}: ${value}${!inline && chance(15) ? " !important" : ""}`;
};
const list = (some, most, inline) => Array.from({ length: 1 + pick(most) }, () => declaration(some, inline)).join("; ");
const simple = () => one([".a", ".a", ".b", ".b", ".c", "#x", "#y", "div", "p", "span", "h1", "strong", "*", ".a.b", "p.a", "[id]", ":where(.a)", ":is(.b, #y)", ":not(.c)", "body", "html", ":root"]);
const PARTS = ["::before", "::before", "::after", ":before", ":AFTER", "::first-letter"];
const with_part = (text) => (parts && chance(65) && !/^(body|html|:root)$/.test(text) ? `${text === "*" && chance(50) ? "" : text}${one(chance(97) ? PARTS.slice(0, 5) : PARTS)}` : text);
const last = () => with_part(simple());
const selector = () => one([last, last, last, () => `${simple()} ${last()}`, () => `${simple()} > ${last()}`, () => `${last()}, ${last()}`])();
const rule = (some) => {
  const inner = chance(15) ? `; ${one(["&", "& &", "&.a", ".b", "> *"])} { ${list(some, 2)} }${chance(50) ? ` ${list(some, 2)}` : ""}` : "";
  return `${selector()} { ${list(some, 4)}${inner} }`;
};
const embedded = process.argv[4] === "embedded";
const conditions = process.argv[4] === "conditions" || embedded;
const layer = () => one(["l", "m", "n", "l.m", "l.n", "m.l"]);
const condition = () => `${one([
  "@media screen", "@media print", "@media (min-width: 640px)", "@media (width < 640px)", "@media (max-width: 40rem) and (orientation: portrait)", "@media not all and (prefers-color-scheme: dark)",
  "@media (prefers-reduced-motion: reduce), (height: 0)", "@supports (display: grid)", "@supports not (zed: 1)", "@supports (color: color-mix(in lab, red, red)) and (margin-trim: block)", "@media screen", "@media (hover: hover)",
])}`;
/** A rule, or some in layers and conditions. */
const nested = (some, depth = 0) => {
  if (depth === 3 || chance(35)) return rule(some);
  const inside = () => Array.from({ length: 1 + pick(3) }, () => nested(some, depth + 1)).join(" ");
  if (chance(12)) return `@layer ${layer()}, ${layer()};`;
  if (chance(15)) return `${one([".a", ".b", "div", "*"])} { ${list(some, 2)}; ${chance(50) ? condition() : `@layer ${layer()}`} { ${list(some, 3)} } ${chance(50) ? list(some, 2) : ""} }`;
  return `${chance(65) ? `@layer${chance(10) ? "" : ` ${layer()}`}` : condition()} { ${inside()} }`;
};
const cases = Array.from({ length: count }, () => {
  const some = Array.from({ length: 6 }, () => one(NAMES));
  const sheet = () => Array.from({ length: 1 + pick(5) }, () => nested(some)).join("\n");
  const holders = [];
  const nodes = Array.from({ length: 3 + pick(6) }, (_, i) => {
    if (embedded && (i === 1 || chance(25))) return { parent: holders.length === 0 || chance(50) ? null : one(holders), tag: "style", text: chance(5) ? "" : sheet(), ...(chance(20) ? { class: "a" } : {}) };
    const up = i === 0 || chance(25) ? null : embedded ? one(holders) : pick(i);
    holders.push(i);
    const node = { parent: up, tag: one(["div", "div", "div", "p", "span", "h1", "strong", "mark"]) };
    if (chance(75)) node.class = Array.from({ length: 1 + pick(2) }, () => one(["a", "b", "c"])).join(" ");
    if (chance(25)) node.id = one(["x", "y"]);
    if (chance(35)) node.style = list(some, 3, true);
    return node;
  });
  const css = Array.from({ length: 2 + pick(7) }, () => rule(some));
  if (variables) css.push(...(chance(40) ? [registered()] : []), ...(chance(70) ? [SHOWN] : []));
  if (parts) css.push(...Array.from({ length: 1 + pick(3) }, () => `${one([".a", ".b", "div", "p", ""])}${one(["::before", "::after"])} { content: ${one(CONTENTS)}; ${list(some, 3)} }`));
  if (conditions) return { css: Array.from({ length: 1 + pick(3) }, sheet), nodes };
  return { css: [css.join("\n")], nodes };
});

const browser = await launch();
const page = await browser.newPage();
// In a frame that is not displayed nothing is laid out, so that a `%` stays as it is.
const around = ('<!doctype html><html lang="en"><style>* { box-sizing: border-box } :where(body) { margin: 0 }</style><body style="background: transparent"><div id="video-container"><div id="remotion-canvas" style="width: 640px; height: 360px; display: flex; background-color: transparent"><div style="position: absolute; inset: 0px; width: 100%; height: 100%; display: flex; flex-direction: column"></div></div></div></body></html>');
const lines = await page.evaluate(({ cases, around, withParts }) => {
  const frame = document.body.appendChild(document.createElement("iframe"));
  frame.style.display = "none";
  const document_ = frame.contentDocument;
  document_.write(around);
  document_.close();
  const getComputedStyle = (e, part) => frame.contentWindow.getComputedStyle(e, part);
  const sides = ["top", "right", "bottom", "left"];
  const all = [
    "color", "font-size", "font-weight", "font-kerning", "line-height", "letter-spacing", "text-align", "white-space", "display", "position", "z-index", "box-sizing", "width", "height",
    "min-width", "min-height", "max-width", "max-height", ...sides.flatMap((s) => [s, `margin-${s}`, `padding-${s}`, `border-${s}-width`, `border-${s}-style`, `border-${s}-color`]),
    "border-top-left-radius", "border-top-right-radius", "border-bottom-right-radius", "border-bottom-left-radius", "flex-grow", "flex-shrink", "flex-basis", "flex-direction", "flex-wrap",
    "row-gap", "column-gap", "justify-content", "align-content", "align-items", "align-self", "justify-items", "justify-self", "overflow", "opacity", "background-color", "background-image", "box-shadow", "transform", "transform-origin",
  ];
  const host = document_.querySelector("body > div > div > div");
  const values = (e, part) => {
    const style = getComputedStyle(e, part);
    return all.map((name) => (name.startsWith("transform") && !part ? e.computedStyleMap().get(name).toString() : style.getPropertyValue(name).replace(/^flow-(start|end)$/, "flex-$1")));
  };
  return cases.map((one) => {
    const plain = one.nodes.map(({ tag }) => {
      const e = host.appendChild(document_.createElement(tag));
      const out = values(e);
      e.remove();
      return out;
    });
    const sheets = one.css.map((text) => {
      const s = document_.head.appendChild(document_.createElement("style"));
      s.textContent = text;
      return s;
    });
    const made = [];
    for (const { parent, tag, class: name, id, style, text } of one.nodes) {
      const e = document_.createElement(tag);
      if (name) e.className = name;
      if (id) e.id = id;
      if (style) e.style.cssText = style;
      if (text) e.textContent = text;
      made.push((parent == null ? host : made[parent]).appendChild(e));
    }
    const out = made.map((e, i) => {
      const [style, up] = [getComputedStyle(e), getComputedStyle(e.parentElement)];
      const changes = style.position === "absolute" || (up.display === "flex");
      return values(e).map((v, k) => (all[k] === "display" ? (changes && v !== "none" ? "display: ?" : `display: ${v}`) : v === plain[i][k] && !/^margin-/.test(all[k]) ? "" : `${all[k]}: ${v}`)).filter(Boolean).join("; ");
    });
    // What a part has without rules is what a `span` has.
    const span = host.appendChild(document_.createElement("span"));
    for (const s of sheets) s.disabled = true;
    const usual = values(span);
    for (const s of sheets) s.disabled = false;
    span.remove();
    const found = !withParts ? {} : { parts: made.flatMap((e, of) => ["::before", "::after"].flatMap((part) => {
      const style = getComputedStyle(e, part);
      if (style.content === "none" || style.content === "normal") return [];
      const changes = style.position === "absolute" || getComputedStyle(e).display === "flex";
      const seen = values(e, part).map((v, k) => (all[k] === "display" ? (changes && v !== "none" ? "display: ?" : `display: ${v}`) : all[k].startsWith("transform") || (v === usual[k] && !/^margin-/.test(all[k])) ? "" : `${all[k]}: ${v}`)).filter(Boolean).join("; ");
      return [{ of, part, content: style.content, values: seen }];
    })) };
    host.replaceChildren();
    for (const s of sheets) s.remove();
    return JSON.stringify({ ...one, values: out, ...found });
  });
}, { cases, around, withParts: parts });
await browser.close();
console.log(lines.join("\n"));

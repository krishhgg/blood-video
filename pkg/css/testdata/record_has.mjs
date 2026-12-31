// Records what `:has()` matches in Chromium, for has_tests.blood, and compares it with what was expected before.
//
//   npm --prefix tools/reference ci
//   node pkg/css/testdata/record_has.mjs > pkg/css/testdata/has.jsonl
//
// The expected elements and weights in CASES and CHANGES come from Selectors Level 4 (section 4.5 for what matches, section 17 for the weight,
// section 3.4 for a wrong selector) and were written down before the first run. A difference ends the script with an error.
import { launch } from "../../../tools/reference/lib/browser.mjs";

/** [name, name of the parent, tag, attributes]. A name is only for this file and is not in the page. */
const PAGE = [
  ["html", null, "html"], ["body", "html", "body"],
  ["b1", "body", "button", { class: "btn" }], ["s1", "b1", "svg", { class: "icon" }],
  ["b2", "body", "button", { class: "btn" }], ["w2", "b2", "span"], ["s2", "w2", "svg"],
  ["b3", "body", "button", { class: "btn" }],
  ["d", "body", "div", { class: "wrap" }], ["b4", "d", "button", { disabled: "" }],
  ["c1", "body", "div", { class: "card" }], ["h1", "c1", "div", { "data-slot": "head" }], ["a1", "c1", "div", { "data-slot": "card-action" }], ["p1", "c1", "p", { id: "x" }],
  ["c2", "body", "div", { class: "card" }], ["h2", "c2", "div", { "data-slot": "head" }],
];

/** [selector, names of the elements that match, weight], or [selector, null] if there is no such rule. */
const CASES = [
  // The forms that Tailwind and shadcn write.
  [":has(> svg)", "b1 w2", "0,0,1"],
  [":has(>svg)", "b1 w2", "0,0,1"],
  [".btn:has(> svg)", "b1", "0,1,1"],
  [":has(svg)", "html body b1 b2 w2", "0,0,1"],
  [".btn:has(svg)", "b1 b2", "0,1,1"],
  [":has(.icon)", "html body b1", "0,1,0"],
  [":has([data-slot])", "html body c1 c2", "0,1,0"],
  [":has([data-slot=card-action])", "html body c1", "0,1,0"],
  [".card:has([data-slot=\"card-action\"])", "c1", "0,2,0"],
  [".card:has(> [data-slot=head])", "c1 c2", "0,2,0"],
  [".btn:not(:has(svg))", "b3", "0,1,1"],
  [".btn:not(:has(> svg))", "b2 b3", "0,1,1"],
  [":has(> :not(svg))", "html body b2 d c1 c2", "0,0,1"],
  [":has(:not(svg))", "html body b2 d c1 c2", "0,0,1"],
  [":has(:not(.icon))", "html body b2 w2 d c1 c2", "0,1,0"],
  // Lists. The weight is that of the heaviest one, also if another one matches.
  [":has(> svg, > p)", "b1 w2 c1", "0,0,1"],
  [":has(> svg, p)", "html body b1 w2 c1", "0,0,1"],
  [":has(> svg, #none)", "b1 w2", "1,0,0"],
  [":has(#x)", "html body c1", "1,0,0"],
  [":has(p, .none, button)", "html body d c1", "0,1,0"],
  [":is(:has(> svg), #none)", "b1 w2", "1,0,0"],
  [":where(:has(> svg))", "b1 w2", "0,0,0"],
  // Other parts beside it and around it.
  [".btn:has(svg) span", "w2", "0,1,2"],
  [".btn:has(svg) > *", "s1 w2", "0,1,1"],
  [":is(.card:has(p) *)", "h1 a1 p1", "0,1,1"],
  [".card:has(p) + .card", "c2", "0,2,1"],
  [".btn:has(svg):has(> span)", "b2", "0,1,2"],
  // States, with none of them in a page that nobody touches.
  [":has(:focus)", "", "0,1,0"],
  [":has(:focus-visible)", "", "0,1,0"],
  [":has(:hover)", "", "0,1,0"],
  [":has(:active)", "", "0,1,0"],
  [":has(> button:not(:hover))", "body d", "0,1,1"],
  [":has(:disabled)", "html body d", "0,1,0"],
  [":has(> button:enabled)", "body", "0,1,1"],
  // Other simple selectors inside.
  [":has(*)", "html body b1 b2 w2 d c1 c2", "0,0,0"],
  [":has(> *)", "html body b1 b2 w2 d c1 c2", "0,0,0"],
  [":has(> .icon:first-child)", "b1", "0,2,0"],
  [":has(> div:only-child)", "c2", "0,1,1"],
  [":has(> :nth-child(3))", "body c1", "0,1,0"],
  [":has(button:empty)", "html body d", "0,1,1"],
  [":has(:is(svg, p))", "html body b1 b2 w2 c1", "0,0,1"],
  [":has(:where(svg, #x))", "html body b1 b2 w2 c1", "0,0,0"],
  [":has(:root)", "", "0,1,0"],
  // Ways to write it.
  [":HAS(> SVG)", "b1 w2", "0,0,1"],
  [":has( /* a */ > /**/ svg )", "b1 w2", "0,0,1"],
  [":h\\61s(> svg)", "b1 w2", "0,0,1"],
  // Not decided by us: other elements than children and what is inside, and more than one compound.
  [".btn:has(+ .wrap)", "b3", "0,2,0"],
  [".btn:has(~ .wrap)", "b1 b2 b3", "0,2,0"],
  [":has(> span > svg)", "b2", "0,0,2"],
  [":has(span svg)", "html body b2", "0,0,2"],
  [":has(> svg, + .wrap)", "b1 w2 b3", "0,1,0"],
  // Beside it and deeper too, but with a state that nothing is in: that can be decided. The first two are from kinetic text.
  [":has(+ span:hover)", "", "0,1,1"],
  [":has(+ span + span:hover)", "", "0,1,2"],
  [":has(+ :hover)", "", "0,1,0"],
  [":has(~ .wrap:focus-within)", "", "0,2,0"],
  [":has(> span:hover > svg)", "", "0,1,2"],
  [":has(+ :is(:hover, .none:focus))", "", "0,2,0"],
  [":has(> svg, + .wrap:hover)", "b1 w2", "0,2,0"],
  [".btn:not(:has(+ .wrap:hover))", "b1 b2 b3", "0,3,0"],
  [".btn:has(+ .wrap:not(:hover))", "b3", "0,3,0"],
  [".btn:has(+ .none:hover, + .wrap)", "b3", "0,3,0"],
  [".btn:has(+ :is(:hover, .wrap))", "b3", "0,2,0"],
  // Wrong: the list is not a forgiving one, and neither another `:has()` nor a pseudo-element can be in it.
  [":has()", null],
  [":has(> )", null],
  [":has(svg,)", null],
  [":has(svg, > )", null],
  [":has(> > svg)", null],
  [":has(svg >)", null],
  [":has(:has(svg))", null],
  [":has(::before)", null],
  [":has(svg::before)", null],
  [":has", null],
  [":has (svg)", null],
  // Inside of `:is()` a wrong one is only left out.
  [":is(:has(), .wrap)", "d", "0,1,0"],
];

/** Changes of the page one after the other. What a selector matches afterwards. */
const WATCHED = [":has(> svg)", ".btn:has(.icon) *", ".card:has([data-slot=card-action])", ".card:not(:has(p)) div", ":has(:disabled)"];
const CHANGES = [
  ["nothing", [], ["b1 w2", "s1", "c1", "h2", "html body d"]],
  ["a child goes", [["remove", "s1"]], ["w2", "", "c1", "h2", "html body d"]],
  ["it comes to another element", [["append", "b3", "s1"]], ["w2 b3", "s1", "c1", "h2", "html body d"]],
  ["a class goes", [["set", "s1", "class", null]], ["w2 b3", "", "c1", "h2", "html body d"]],
  ["a class comes further down", [["set", "s2", "class", "a icon"]], ["w2 b3", "w2 s2", "c1", "h2", "html body d"]],
  ["an attribute changes its value", [["set", "a1", "data-slot", "head"]], ["w2 b3", "w2 s2", "", "h2", "html body d"]],
  ["an attribute gets the value in another card", [["set", "h2", "data-slot", "card-action"]], ["w2 b3", "w2 s2", "c2", "h2", "html body d"]],
  ["an attribute goes", [["set", "b4", "disabled", null]], ["w2 b3", "w2 s2", "c2", "h2", ""]],
  ["an element moves with what is in it", [["append", "c2", "b2"]], ["w2 b3", "w2 s2", "c2", "h2", ""]],
  ["the one that a `:not()` looks for goes", [["remove", "p1"]], ["w2 b3", "w2 s2", "c2", "h1 a1 h2", ""]],
  ["all of it back", [["append", "c1", "p1"], ["set", "a1", "data-slot", "card-action"], ["set", "b4", "disabled", ""]], ["w2 b3", "w2 s2", "c1 c2", "h2", "html body d"]],
];

/** Runs in the browser. */
function look([list, cases, watched, changes]) {
  CSS.registerProperty({ name: "--v", syntax: "*", inherits: false });
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [sheet];
  const made = new Map();
  for (const [name, parent, tag, attributes] of list) {
    const element = document.createElementNS(tag === "svg" ? "http://www.w3.org/2000/svg" : "http://www.w3.org/1999/xhtml", tag);
    for (const [key, value] of Object.entries(attributes ?? {})) element.setAttribute(key, value);
    made.set(name, element);
    if (parent !== null) made.get(parent).append(element);
  }
  document.documentElement.remove();
  document.append(made.get("html"));
  const value = (element) => getComputedStyle(element).getPropertyValue("--v");
  const matched = () => list.map(([name]) => name).filter((name) => made.get(name).isConnected && value(made.get(name)) === "1");
  const out = cases.map(([text]) => {
    sheet.replaceSync(`${text} { --v: 1 }`);
    if (sheet.cssRules.length === 0) return { text, on: null, weight: null };
    const on = matched();
    // The weight is the one with which another rule for all elements loses if it comes first and wins if it comes last.
    const found = [];
    if (on.length > 0) {
      for (let ids = 0; ids < 3; ids++) for (let classes = 0; classes < 4; classes++) for (let tags = 0; tags < 4; tags++) {
        const other = `:is(*, ${"#z".repeat(ids)}${".z".repeat(classes)}${ids + classes === 0 ? "*" : ""}${" z".repeat(tags)})`;
        const wins = [`${other} { --v: 2 } ${text} { --v: 1 }`, `${text} { --v: 1 } ${other} { --v: 2 }`].map((css) => (sheet.replaceSync(css), value(made.get(on[0]))));
        if (wins.join() === "1,2") found.push([ids, classes, tags].join());
      }
    }
    return { text, on: on.join(" "), weight: found.join(" ") };
  });
  sheet.replaceSync(watched.map((text, i) => `${text} { --w${i}: 1 }`).join(" "));
  for (const i of watched.keys()) CSS.registerProperty({ name: `--w${i}`, syntax: "*", inherits: false });
  for (const [what, steps] of changes) {
    for (const [kind, name, ...rest] of steps) {
      if (kind === "remove") made.get(name).remove();
      if (kind === "append") made.get(name).append(made.get(rest[0]));
      if (kind === "set") rest[1] === null ? made.get(name).removeAttribute(rest[0]) : made.get(name).setAttribute(rest[0], rest[1]);
    }
    const there = list.map(([name]) => name).filter((name) => made.get(name).isConnected);
    out.push({ what, steps, on: watched.map((_, i) => there.filter((name) => getComputedStyle(made.get(name)).getPropertyValue(`--w${i}`) === "1").join(" ")) });
  }
  return out;
}

const browser = await launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><p>");
const lines = await page.evaluate(look, [PAGE, CASES, WATCHED, CHANGES]);
console.log(JSON.stringify({ page: PAGE.map(([name, parent, tag, attributes]) => ({ name, parent, tag, attributes: Object.entries(attributes ?? {}).map(([name, value]) => ({ name, value })) })), watched: WATCHED }));
for (const line of lines) console.log(JSON.stringify(line));
const faults = [];
CASES.forEach(([text, on, weight], i) => {
  const line = lines[i];
  if (line.on !== on) faults.push(`${text}: ${line.on} instead of ${on}`);
  if (line.on && line.weight !== weight) faults.push(`${text}: weight ${line.weight} instead of ${weight}`);
});
CHANGES.forEach(([what, , on], i) => {
  const line = lines[CASES.length + i];
  if (line.on.join("|") !== on.join("|")) faults.push(`${what}: ${line.on.join(" | ")} instead of ${on.join(" | ")}`);
});
console.error(`Chromium ${browser.version()}: ${lines.length} lines, ${faults.length} not as expected`);
for (const fault of faults) console.error(fault);
await browser.close();
if (faults.length > 0) process.exitCode = 1;

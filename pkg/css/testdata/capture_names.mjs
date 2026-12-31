// Asks Chromium which names of CSS it knows, and writes src/names.blood.
//   cd <a folder with playwright> && node <this file>
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

const { chromium } = createRequire(process.cwd() + "/")("playwright");
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent("<!doctype html><p>");

// Names to ask for. The properties need none, because the browser lists them. From the CSS specifications, the HTML
// standard and the lists on MDN, with old names, and with names of tools and of other browsers.
const PSEUDO_CLASSES = `active active-view-transition active-view-transition-type any any-link autofill blank buffering checked closed corner-present
  current decrement default defined dir disabled double-button empty enabled end first first-child first-of-type focus focus-visible focus-within
  fullscreen future global has has-slotted heading horizontal host host-context hover in-range increment indeterminate interest-source interest-target invalid is
  lang last-child last-of-type left link local local-link matches modal muted no-button not nth-child nth-col nth-last-child nth-last-col
  nth-last-of-type nth-of-type only-child only-of-type open optional out-of-range past paused picture-in-picture placeholder-shown playing
  popover-open read-only read-write required right root scope seeking single-button snapped start stalled state target target-after target-before
  target-current target-within user-invalid user-valid valid vertical visited volume-locked where window-inactive xr-overlay
  -moz-any -moz-any-link -moz-broken -moz-drag-over -moz-first-node -moz-focus-inner -moz-focusring -moz-full-screen -moz-last-node -moz-loading
  -moz-only-whitespace -moz-placeholder -moz-read-only -moz-read-write -moz-submit-invalid -moz-ui-invalid -moz-ui-valid -moz-user-disabled
  -moz-window-inactive -ms-fullscreen -ms-input-placeholder -webkit-any -webkit-any-link -webkit-autofill -webkit-autofill-strong-password
  -webkit-drag -webkit-full-page-media -webkit-full-screen -webkit-full-screen-ancestor`.split(/\s+/);
const PSEUDO_ELEMENTS = `-moz-color-swatch -moz-focus-inner -moz-focus-outer -moz-list-bullet -moz-list-number -moz-meter-bar -moz-placeholder
  -moz-progress-bar -moz-range-progress -moz-range-thumb -moz-range-track -moz-selection -ms-backdrop -ms-browse -ms-check -ms-clear -ms-expand
  -ms-fill -ms-fill-lower -ms-fill-upper -ms-input-placeholder -ms-reveal -ms-thumb -ms-ticks-after -ms-ticks-before -ms-tooltip -ms-track -ms-value
  -webkit-any-name-at-all after backdrop before checkmark clear-icon column cue cue-region details-content file-selector-button first-letter first-line
  grammar-error highlight marker part picker picker-icon placeholder reveal-icon scroll-button scroll-marker scroll-marker-group search-text
  selection slider-fill slider-thumb slider-track slotted spelling-error target-text v-deep view-transition view-transition-group
  view-transition-group-children view-transition-image-pair view-transition-new view-transition-old`.split(/\s+/);
// To see whether an old name reads values as the new one does: `-webkit-border-radius: 1px 2px` is `1px / 2px`.
const VALUES = [
  "1px", "1px 2px", "1px 2px 3px 4px", "1px / 2px", "1px 2px / 3px", "0", "5", "1", "-1", "50%", "1em 2px 30%", "auto", "none",
  "normal", "red", "1px solid red", "solid red", "dotted", "1", "1 2", "1 1 0", "1 0 auto", "5 5px", "row wrap", "column", "wrap",
  "center", "flex-start", "space-between", "stretch", "baseline", "start", "content-box", "border-box", "0 1px 2px red",
  "inset 0 0 red", "translate(1px, 2px)", "scale(2) rotate(3deg)", "rotate(3)", "matrix(1,0,0,1,2,3)", "translate3d(1px,2px,3px)",
  "left top", "10px 20px", "top", "right 5px bottom 2px", "1px 1px 1px", "break-word", "anywhere", "uppercase", "all 1s",
  "opacity .2s ease", "0s", "1s", "blur(2px)", "calc(1px + 2%)", "min-content", "thin", "hidden", "always", "avoid", "page", "inherit",
  "unset",
];
/** Each with something that fits behind it. */
const AT_RULES = {
  "@charset": '"utf-8";', "@import": 'url("data:text/css,");', "@namespace": "a url(b);", "@media": "print { a { top: 0 } }", "@supports": "(top: 0) { a { top: 0 } }",
  "@layer": "a { a { top: 0 } }", "@container": "a (width > 1px) { a { top: 0 } }", "@scope": "(a) { a { top: 0 } }", "@starting-style": "{ a { top: 0 } }",
  "@keyframes": "a { to { top: 0 } }", "@-webkit-keyframes": "a { to { top: 0 } }", "@-moz-keyframes": "a { to { top: 0 } }", "@-o-keyframes": "a { to { top: 0 } }", "@-ms-keyframes": "a { to { top: 0 } }",
  "@font-face": "{ font-family: a; src: url(b) }", "@font-feature-values": "a { @swash { b: 1 } }", "@font-palette-values": "--a { font-family: b }", "@property": '--a { syntax: "*"; inherits: false }',
  "@counter-style": 'a { system: cyclic; symbols: "x" }', "@page": "{ margin: 0 }", "@view-transition": "{ navigation: auto }", "@position-try": "--a { top: 0 }", "@color-profile": "--a { src: url(b) }",
  "@function": "--a() { result: 1 }", "@mixin": "--a { top: 0 }", "@viewport": "{ width: 1px }", "@-ms-viewport": "{ width: 1px }", "@-o-viewport": "{ width: 1px }", "@document": "url(a) { a { top: 0 } }", "@-moz-document": "url-prefix() { a { top: 0 } }",
  "@custom-media": "--a (width > 1px);", "@custom-selector": ":--a b;", "@when": "media(print) { a { top: 0 } }", "@else": "{ a { top: 0 } }", "@nest": "a & { top: 0 }", "@route": "--a { pattern: b }", "@env": "--a { b: c }",
  "@tailwind": "base;", "@apply": "a;", "@theme": "{ --a: b }", "@source": '"a";', "@utility": "a { top: 0 }", "@variant": "a { top: 0 }", "@custom-variant": "a (b);", "@plugin": '"a";', "@config": '"a";', "@reference": '"a";',
  "@include": "a;", "@extend": "a;", "@use": '"a";', "@forward": '"a";', "@if": "a { a { top: 0 } }", "@each": "a { a { top: 0 } }", "@for": "a { a { top: 0 } }", "@while": "a { a { top: 0 } }", "@return": "a;", "@screen": "a { a { top: 0 } }", "@responsive": "{ a { top: 0 } }", "@value": "a: b;", "@define-mixin": "a { top: 0 }",
};

const found = await page.evaluate(
  ({ classes, elements, atRules, tried }) => {
    const style = document.head.appendChild(document.createElement("style"));
    const takes = (css) => { style.textContent = css; return style.sheet.cssRules.length > 0; };
    const forms = (name) => [name, `${name}(a)`, `${name}(*)`, `${name}(2)`, `${name}(ltr)`, `${name}(--a)`];
    const properties = new Set();
    for (let o = document.body.style; o; o = Object.getPrototypeOf(o)) {
      for (const key of Object.getOwnPropertyNames(o)) {
        const name = key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
        for (const one of [name, `-${name}`]) if (CSS.supports(one, "inherit")) properties.add(one);
      }
    }
    // What a name stands for, in a page from left to right: with a word that every property takes, the browser lists the longhands.
    const parts = {};
    const written = {};
    for (const name of properties) {
      const { style } = document.createElement("i");
      style.setProperty(name, "inherit");
      parts[name] = [...style];
      const now = style.cssText.split(":")[0];
      const text = (one, value) => {
        const { style } = document.createElement("i");
        style.setProperty(one, value);
        return style.cssText;
      };
      if (tried.every((value) => text(name, value) === text(now, value))) written[name] = now;
    }
    // `margin-inline-start` changes the computed value of `margin-left`.
    const longhands = [...properties].filter((name) => parts[name].length === 1 && parts[name][0] === name && name !== "all");
    const values = ["7px", "rgb(1, 2, 3)", "dotted", "hidden", "contain", "bevel"];
    const physical = {};
    for (const name of longhands.filter((name) => /block|inline|(start|end)-(start|end)/.test(name))) {
      const value = values.find((value) => CSS.supports(name, value));
      if (!value) continue;
      const e = document.body.appendChild(document.createElement("i"));
      e.style.cssText = "display: none; border: 1px solid; overflow: auto";
      const read = () => longhands.map((one) => getComputedStyle(e).getPropertyValue(one));
      const before = read();
      e.style.setProperty(name, value);
      const now = read();
      const changed = longhands.filter((one, i) => before[i] !== now[i] && now[i] === getComputedStyle(e).getPropertyValue(name) && !/block|inline|logical|(start|end)-(start|end)/.test(one));
      if (changed.length === 1) physical[name] = changed[0];
      else if (changed.length > 1) throw new Error(`${name}: ${changed}`);
      e.remove();
    }
    for (const name of properties) parts[name] = parts[name].map((one) => physical[one] ?? one);
    return {
      properties: [...properties],
      parts,
      written,
      classes: classes.map((name) => [name, forms(`:${name}`).some((s) => takes(`${s}{}`))]),
      elements: elements.map((name) => [name, forms(`::${name}`).some((s) => takes(`${s}{}`))]),
      atRules: Object.entries(atRules).map(([name, rest]) => [name.slice(1), takes(`${name} ${rest}`)]),
    };
  },
  { classes: PSEUDO_CLASSES, elements: PSEUDO_ELEMENTS, atRules: AT_RULES, tried: VALUES },
);
const version = browser.version();
await browser.close();

const sorted = (names) => [...new Set(names)].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
const list = (about, name, names) => {
  const lines = [""];
  for (const one of sorted(names)) {
    if (lines.at(-1).length + one.length > 150) lines.push("");
    lines[lines.length - 1] += `"${one}", `;
  }
  return `/// ${about}\npriv const ${name}: [str; ${sorted(names).length}] = [\n${lines.map((l) => `    ${l.trimEnd()}`).join("\n")}\n]\n`;
};
const pairs = (about, name, all) => `/// ${about}\npriv const ${name}: [(str, str); ${all.length}] = [\n${all.map(([a, b]) => `    ("${a}", "${b}"),`).join("\n")}\n]\n`;
const names = sorted(found.properties);
const split = (pairs, known) => pairs.filter(([, k]) => k === known).map(([name]) => name);
writeFileSync(
  join(import.meta.dirname, "../src/names.blood"),
  `/// The names that Chromium ${version} knows. Made by testdata/capture_names.mjs, so do not edit it.
namespace bvideo.css

${list("Every property, with old names.", "PROPERTIES", found.properties)}
${pairs("The properties that stand for others, or for one with another name, and those others. A side such as `inline-start` has the name that it has in text from left to right.", "PARTS", names.filter((name) => found.parts[name].join(" ") !== name).map((name) => [name, found.parts[name].join(" ")]))}
${pairs("Old names that mean the same as another one with every value that we tried, and that name.", "OLD_NAMES", names.filter((name) => found.written[name] && found.written[name] !== name && found.parts[name].join(" ") === found.parts[found.written[name]]?.join(" ")).map((name) => [name, found.written[name]]))}
${list("At-rules that Chromium knows.", "AT_RULES", split(found.atRules, true))}
${list("At-rules that it drops. A name in neither list was not tried.", "DROPPED_AT_RULES", [...split(found.atRules, false)])}
${list("Pseudo-classes that Chromium knows, without the colon.", "PSEUDO_CLASSES", split(found.classes, true))}
${list("Pseudo-classes that it drops with their rule.", "DROPPED_PSEUDO_CLASSES", split(found.classes, false))}
${list("Pseudo-elements that Chromium knows, without the colons. It also takes every name that begins with `-webkit-`.", "PSEUDO_ELEMENTS", split(found.elements, true))}
${list("Pseudo-elements that it drops with their rule.", "DROPPED_PSEUDO_ELEMENTS", split(found.elements, false))}
/// Whether a sorted list has the name.
priv fn knows(list: [str], name: str) -> bool {
    let low = 0u64
    let high = list.len()
    while low < high {
        let middle = (low + high) / 2
        if list[middle] < name { low = middle + 1 } else { high = middle }
    }
    low < list.len() && list[low] == name
}
`,
);
console.log(version, found.properties.length, "properties");

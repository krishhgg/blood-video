// Records the computed `visibility` of an element and its child in Chromium, for visibility_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_visibility.mjs > pkg/scene/testdata/visibility.jsonl
//
// 400 random cases from a fixed seed. Each line has a style sheet, the styles of both, times in ms after the start, and for each of these
// times two letters: `v` or `h` for the element, and for its child. The lines at the end have two styles for the same element, one after the
// other, and whether that starts a transition of `visibility`.
import { launch } from "../../../tools/reference/lib/browser.mjs";

const TIMES = [0, 1, 100, 250, 499, 500, 501, 750, 900, 999, 1000, 1001, 1500, 2000, 2600];
let state = 20270101;
const pick = (list) => list[(state = (Math.imul(state, 48271) >>> 0) % 2147483647) % list.length];
const word = () => pick(["visible", "hidden", "hidden", "inherit", "initial", "unset", "revert", "HIDDEN"]);
const easing = () => pick(["linear", "ease", "ease-in-out", "steps(2)", "steps(2, start)", "steps(3, jump-both)", "cubic-bezier(0.5, -1, 0.5, 2)", "cubic-bezier(0.2, 1.8, 0.8, -0.6)", "step-end"]);
const keyframes = () => pick([
  () => `from { visibility: ${word()} } to { visibility: ${word()} }`, () => `to { visibility: ${word()} }`, () => `from { visibility: ${word()} }`,
  () => `from { visibility: ${word()} } 50% { visibility: ${word()} } to { visibility: ${word()} }`, () => `from { visibility: ${word()}; animation-timing-function: ${easing()} } 25% { visibility: ${word()} }`,
])();
const own = () => pick([() => "", () => `visibility: ${word()}`, () => `visibility: ${word()}`])();
const moves = () => `animation: a ${pick(["1s", "2s", "0.5s"])} ${easing()} ${pick(["0s", "0s", "0.5s", "-0.25s"])} ${pick(["1", "1", "2", "1.5", "infinite"])} ${pick(["normal", "reverse", "alternate"])} ${pick(["none", "both", "forwards", "backwards"])}`;
const cases = [];
for (let i = 0; i < 400; i++) {
  const css = `@keyframes a { ${keyframes()} }${pick(["", "", " .p { visibility: hidden }", " .p { visibility: hidden !important }", " .c { visibility: visible }", " div { visibility: inherit }"])}`;
  const where = pick([0, 0, 1, 2, 3]);
  cases.push({ css, parent: [own(), where < 2 ? moves() : ""].filter(Boolean).join("; "), child: [own(), where === 1 || where === 2 ? moves() : ""].filter(Boolean).join("; "), times: TIMES });
}
const starts = [];
for (const list of ["all 1s", "visibility 1s", "opacity 1s", "all 0s", "all 0s 1s"]) for (const [from, to] of [["visible", "hidden"], ["hidden", "visible"], ["hidden", "hidden"], ["visible", "inherit"]]) starts.push({ transition: list, from, to });

const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate(({ cases, starts }) => {
  const letter = (e) => ({ visible: "v", hidden: "h" })[getComputedStyle(e).visibility];
  const moved = cases.map((one) => {
    const css = document.createElement("style");
    css.textContent = one.css;
    document.head.append(css);
    const [p, c] = ["p", "c"].map((name) => Object.assign(document.createElement("div"), { className: name }));
    p.style.cssText = one.parent;
    c.style.cssText = one.child;
    p.append(c);
    document.body.append(p);
    const all = [...p.getAnimations(), ...c.getAnimations()];
    const values = one.times.map((time) => {
      for (const a of all) a.currentTime = time;
      return letter(p) + letter(c);
    });
    p.remove();
    css.remove();
    return { ...one, values };
  });
  const started = starts.map((one) => {
    const e = document.createElement("div");
    e.style.cssText = `transition: ${one.transition}; visibility: ${one.from}`;
    document.body.append(e);
    getComputedStyle(e).visibility;
    e.style.visibility = one.to;
    const does = e.getAnimations().some((a) => a.transitionProperty === "visibility");
    e.remove();
    return { ...one, starts: does };
  });
  return [...moved, ...started];
}, { cases, starts });
await browser.close();
console.log(lines.map((line) => JSON.stringify(line)).join("\n"));

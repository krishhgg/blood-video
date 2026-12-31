// Records the `opacity` of animations with several keyframes at the same place in Chromium, for animation_tests.blood.
//
//   npm --prefix tools/reference ci
//   node pkg/scene/testdata/record_doubles.mjs [seed count] > pkg/scene/testdata/doubles.jsonl
//
// Two to five keyframes in a random order, at few places, some with an easing of their own, and some with a second property.
import { launch } from "../../../tools/reference/lib/browser.mjs";

let state = Number(process.argv[2] ?? 7);
const below = (n) => ((state = (Math.imul(state, 1664525) + 1013904223) >>> 0) >>> 8) % n;
const pick = (list) => list[below(list.length)];
const easings = ["", "", "linear", "step-end", "cubic-bezier(0.4, 0, 0.2, 1)", "ease"];
const cases = Array.from({ length: Number(process.argv[3] ?? 600) }, () => {
  const frames = Array.from({ length: 2 + below(4) }, () => {
    const easing = pick(easings);
    return `${pick(["0%", "50%", "50%", "50%", "100%", "0%, 50%"])} { ${below(5) > 0 ? `opacity: 0.${10 + below(90)}; ` : ""}${below(4) === 0 ? "top: 3px; " : ""}${easing && `animation-timing-function: ${easing}`} }`;
  });
  return { keyframes: frames.join(" "), animation: `a 1s ${pick(["linear", "ease", "step-end"])} both` };
});
const browser = await launch();
const page = await browser.newPage();
const lines = await page.evaluate((cases) => cases.map((one) => {
  const css = document.createElement("style");
  css.textContent = `@keyframes a { ${one.keyframes} }`;
  document.head.append(css);
  const e = document.createElement("div");
  e.style.cssText = `opacity: 0.05; animation: ${one.animation}`;
  document.body.append(e);
  const [a] = e.getAnimations();
  const values = [0, 200, 499, 500, 501, 800, 1000].map((time) => {
    a.currentTime = time;
    return Number(getComputedStyle(e).opacity);
  });
  e.remove();
  css.remove();
  return { ...one, values };
}), cases);
await browser.close();
console.log(lines.map((line) => JSON.stringify(line)).join("\n"));
